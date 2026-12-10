/**
 * Unified SMS Service (OTP + Automated Transactional Notifications)
 * Supports:
 * 1. Twilio Programmable SMS (TWILIO_MESSAGING_SERVICE_SID / TWILIO_SENDER_ID / TWILIO_PHONE_NUMBER) & Twilio Verify
 * 2. Fast2SMS (DLT / Quick Transactional SMS for India)
 * 3. 2Factor.in (OTP)
 * 4. Generic Configurable HTTP SMS Gateway (SMS_WEBHOOK_URL + SMS_API_KEY + SMS_SENDER_ID)
 *
 * All credentials are loaded from environment variables. Never hardcode secrets.
 */

let twilioSDK = null;
try {
  twilioSDK = require('twilio');
} catch (e) {
  // Graceful fallback to REST API
}

let customDispatcher = null;

/**
 * Allows injecting a custom SMS transport in automated tests or custom gateways.
 */
const setSmsDispatcher = (fn) => {
  customDispatcher = typeof fn === 'function' ? fn : null;
};

const resetSmsDispatcher = () => {
  customDispatcher = null;
};

/**
 * Validates and normalizes mobile number into 10-digit + E.164 (+91...) format.
 */
const normalizePhoneForSms = (phoneNumber) => {
  const raw = String(phoneNumber || '').trim();
  if (!raw) {
    return { valid: false, error: 'Mobile number is missing.' };
  }

  const digits = raw.replace(/[^0-9]/g, '');

  // Explicit international E.164 (10-15 digits)
  if (raw.startsWith('+') && /^\d{10,15}$/.test(digits)) {
    return {
      valid: true,
      tenDigit: digits.slice(-10),
      e164: `+${digits}`,
      masked: `+${digits.slice(0, digits.length - 4).replace(/\d/g, '*')}${digits.slice(-4)}`,
    };
  }

  // Indian 10-digit or 91 + 10-digit
  if (digits.length === 10) {
    return {
      valid: true,
      tenDigit: digits,
      e164: `+91${digits}`,
      masked: `+91******${digits.slice(-4)}`,
    };
  }

  if (digits.length === 12 && digits.startsWith('91')) {
    const tenDigit = digits.slice(2);
    return {
      valid: true,
      tenDigit,
      e164: `+${digits}`,
      masked: `+91******${tenDigit.slice(-4)}`,
    };
  }

  return { valid: false, error: 'Invalid mobile number format. Expected 10-digit or E.164 mobile number.' };
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Returns an initialized Twilio Client if credentials exist
 */
const getTwilioClient = () => {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();

  if (sid && token && twilioSDK) {
    try {
      return twilioSDK(sid, token);
    } catch (err) {
      console.warn('[SMS-Service] Twilio client initialization failed:', err.message);
    }
  }
  return null;
};

/**
 * Single attempt transactional SMS dispatch across configured providers.
 * Throws `{ retryable: boolean, message: string }` on provider failure so caller can retry safely.
 */
const dispatchOnce = async ({ normalized, message, notificationType = 'transactional' }) => {
  if (customDispatcher) {
    const result = await customDispatcher({
      to: normalized.e164,
      tenDigit: normalized.tenDigit,
      message,
      notificationType,
    });
    if (result && result.success) {
      return {
        success: true,
        provider: result.provider || 'CustomDispatcher',
        providerMessageId: result.providerMessageId || result.sid || `msg_${Date.now()}`,
      };
    }
    const err = new Error(result?.errorMessage || result?.message || 'SMS provider rejected request');
    err.retryable = result?.retryable !== false;
    throw err;
  }

  // 1. TWILIO PROGRAMMABLE SMS
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioSender = (
    process.env.TWILIO_SENDER_ID ||
    process.env.TWILIO_PHONE_NUMBER ||
    process.env.SMS_SENDER_ID ||
    ''
  ).trim();
  const twilioMsgServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();

  if (twilioSid && twilioToken && (twilioSender || twilioMsgServiceSid)) {
    const client = getTwilioClient();
    const payload = {
      body: message,
      to: normalized.e164,
    };
    if (twilioMsgServiceSid) {
      payload.messagingServiceSid = twilioMsgServiceSid;
    } else {
      payload.from = twilioSender;
    }

    if (client) {
      try {
        const res = await client.messages.create(payload);
        return {
          success: true,
          provider: 'Twilio',
          providerMessageId: res.sid || '',
        };
      } catch (err) {
        const status = Number(err.status || 0);
        const retryable = !status || status >= 500 || status === 429;
        const wrapped = new Error(`Twilio error: ${err.message}`);
        wrapped.retryable = retryable;
        throw wrapped;
      }
    }

    // Native REST fallback
    const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
    const params = new URLSearchParams();
    params.append('To', normalized.e164);
    if (twilioMsgServiceSid) {
      params.append('MessagingServiceSid', twilioMsgServiceSid);
    } else {
      params.append('From', twilioSender);
    }
    params.append('Body', message);

    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.sid) {
      return {
        success: true,
        provider: 'Twilio REST',
        providerMessageId: data.sid,
      };
    }
    const err = new Error(data.message || `Twilio HTTP ${response.status}`);
    err.retryable = response.status >= 500 || response.status === 429;
    throw err;
  }

  // 2. FAST2SMS (Transactional / DLT / Quick route)
  const fast2SmsKey = process.env.FAST2SMS_API_KEY?.trim();
  if (fast2SmsKey) {
    const dltSenderId = (process.env.FAST2SMS_SENDER_ID || process.env.SMS_SENDER_ID || '').trim();
    const route = dltSenderId && process.env.FAST2SMS_DLT_ROUTE === 'true' ? 'dlt' : 'q';
    const body =
      route === 'dlt'
        ? { route: 'dlt', sender_id: dltSenderId, message, numbers: normalized.tenDigit }
        : { route: 'q', message, numbers: normalized.tenDigit };

    const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: fast2SmsKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (data.return === true || response.ok) {
      return {
        success: true,
        provider: 'Fast2SMS',
        providerMessageId: String(data.request_id || `f2s_${Date.now()}`),
      };
    }
    const err = new Error(data.message || `Fast2SMS HTTP ${response.status}`);
    err.retryable = response.status >= 500 || response.status === 429;
    throw err;
  }

  // 3. GENERIC CONFIGURABLE SMS GATEWAY WEBHOOK
  const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    const apiKey = process.env.SMS_API_KEY?.trim();
    const senderId = (process.env.SMS_SENDER_ID || 'ERMAPP').trim();
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        to: normalized.e164,
        from: senderId,
        message,
        notificationType,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      return {
        success: true,
        provider: process.env.SMS_PROVIDER_NAME?.trim() || 'HttpGateway',
        providerMessageId: String(data.messageId || data.id || `gw_${Date.now()}`),
      };
    }
    const err = new Error(data.message || `SMS Gateway HTTP ${response.status}`);
    err.retryable = response.status >= 500 || response.status === 429;
    throw err;
  }

  // No real SMS provider configured
  const unconfigured = new Error(
    'No SMS provider configured. Set TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_PHONE_NUMBER, FAST2SMS_API_KEY, or SMS_WEBHOOK_URL.'
  );
  unconfigured.retryable = false;
  throw unconfigured;
};

/**
 * Dispatches a transactional SMS alert with mobile validation, credential-safe logging,
 * delivery tracking metadata, and automatic exponential backoff retries for transient failures.
 */
const sendTransactionalSms = async ({
  phoneNumber,
  message,
  notificationType = 'transactional',
  maxRetries = 2,
  retryDelayMs = 250,
}) => {
  const normalized = normalizePhoneForSms(phoneNumber);
  if (!normalized.valid) {
    return {
      success: false,
      attempts: 0,
      provider: 'Validation',
      providerMessageId: '',
      errorMessage: normalized.error,
    };
  }

  if (!message || !String(message).trim()) {
    return {
      success: false,
      attempts: 0,
      provider: 'Validation',
      providerMessageId: '',
      errorMessage: 'SMS message body is empty.',
    };
  }

  let attempts = 0;
  let lastError = null;
  const totalAllowed = Math.max(1, Number(maxRetries) + 1);

  for (let i = 0; i < totalAllowed; i++) {
    attempts = i + 1;
    try {
      const res = await dispatchOnce({
        normalized,
        message: String(message).trim(),
        notificationType,
      });
      console.log(
        `[SMS-Service] ✓ Sent ${notificationType} SMS via ${res.provider} to ${normalized.masked} (ID: ${res.providerMessageId})`
      );
      return {
        success: true,
        attempts,
        phoneNumber: normalized.e164,
        provider: res.provider,
        providerMessageId: res.providerMessageId || '',
        errorMessage: '',
      };
    } catch (err) {
      lastError = err;
      const isRetryable = err.retryable !== false;
      console.warn(
        `[SMS-Service] Attempt ${attempts}/${totalAllowed} failed for ${normalized.masked} (${notificationType}): ${err.message}`
      );
      if (!isRetryable || i === totalAllowed - 1) {
        break;
      }
      if (retryDelayMs > 0) {
        await sleep(retryDelayMs * (i + 1));
      }
    }
  }

  return {
    success: false,
    attempts,
    phoneNumber: normalized.e164,
    provider: customDispatcher ? 'CustomDispatcher' : 'ConfiguredProvider',
    providerMessageId: '',
    errorMessage: lastError?.message || 'Failed to send SMS.',
  };
};

/**
 * Sends real OTP via Twilio, Fast2SMS, or 2Factor
 */
const sendRealOtp = async (phoneNumber, otp) => {
  const normalized = normalizePhoneForSms(phoneNumber);
  const tenDigitPhone = normalized.valid ? normalized.tenDigit : String(phoneNumber || '').replace(/[^0-9]/g, '').slice(-10);
  const internationalPhone = normalized.valid ? normalized.e164 : `+91${tenDigitPhone}`;

  const messageText = `Your Every Rupee Matters (ERM) verification code is: ${otp}. Valid for 10 minutes. Do not share this OTP with anyone.`;

  // 1. TWILIO (Official SDK & REST)
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioPhone = process.env.TWILIO_PHONE_NUMBER?.trim();
  const twilioVerifySid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();

  if (twilioSid && twilioToken) {
    if (twilioVerifySid) {
      try {
        console.log(`[SMS-Service] Sending OTP via Twilio Verify Service to ${normalized.masked || internationalPhone}...`);
        const client = getTwilioClient();
        if (client) {
          const verification = await client.verify.v2
            .services(twilioVerifySid)
            .verifications.create({ to: internationalPhone, channel: 'sms' });
          return { success: true, provider: 'Twilio Verify', sid: verification.sid };
        }
      } catch (err) {
        console.error('[SMS-Service] Twilio Verify error:', err.message);
      }
    }

    if (twilioPhone) {
      const res = await sendTransactionalSms({
        phoneNumber: internationalPhone,
        message: messageText,
        notificationType: 'otp',
        maxRetries: 1,
      });
      if (res.success) {
        return { success: true, provider: res.provider, sid: res.providerMessageId };
      }
    }
  }

  // 2. FAST2SMS (OTP route)
  if (process.env.FAST2SMS_API_KEY?.trim()) {
    try {
      const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: process.env.FAST2SMS_API_KEY.trim(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'otp',
          variables_values: otp,
          numbers: tenDigitPhone,
        }),
      });
      const data = await response.json();
      if (data.return === true || data.status_code === 200) {
        return { success: true, provider: 'Fast2SMS', data };
      }
    } catch (err) {
      console.error('[SMS-Service] Fast2SMS error:', err.message);
    }
  }

  // 3. 2FACTOR.IN
  if (process.env.TWO_FACTOR_API_KEY?.trim()) {
    try {
      const apiKey = process.env.TWO_FACTOR_API_KEY.trim();
      const response = await fetch(`https://2factor.in/API/V1/${apiKey}/SMS/${tenDigitPhone}/${otp}/OTP1`);
      const data = await response.json();
      if (data.Status === 'Success') {
        return { success: true, provider: '2Factor', session: data.Details };
      }
    } catch (err) {
      console.error('[SMS-Service] 2Factor error:', err.message);
    }
  }

  // 4. DEV CONSOLE FALLBACK (OTP dev UX only)
  if (process.env.NODE_ENV !== 'production') {
    console.log(`[SMS-Service] SIMULATED OTP TO ${normalized.masked || internationalPhone}: ${otp}`);
  }

  return {
    success: false,
    simulated: true,
    message: 'Simulated SMS. Configure TWILIO_ACCOUNT_SID or FAST2SMS_API_KEY in .env for real phone delivery.',
  };
};

/**
 * Helper to verify OTP via Twilio Verify Service if active
 */
const verifyTwilioVerifyOtp = async (phoneNumber, code) => {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const verifySid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();

  if (sid && token && verifySid) {
    try {
      const cleanDigits = phoneNumber.replace(/[^0-9]/g, '');
      const tenDigit = cleanDigits.slice(-10);
      const internationalPhone = '+91' + tenDigit;

      const client = getTwilioClient();
      if (client) {
        const check = await client.verify.v2
          .services(verifySid)
          .verificationChecks.create({ to: internationalPhone, code: code.trim() });
        return check.status === 'approved';
      }
    } catch (err) {
      console.warn('[SMS-Service] Twilio Verify check error:', err.message);
    }
  }
  return false;
};

module.exports = {
  sendRealOtp,
  verifyTwilioVerifyOtp,
  sendTransactionalSms,
  normalizePhoneForSms,
  setSmsDispatcher,
  resetSmsDispatcher,
};
