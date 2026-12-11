import React, { useState } from 'react';
import {
  User,
  Phone,
  Landmark,
  CreditCard,
  Edit3,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  RotateCcw,
  LogOut,
  Mail,
  AlertCircle,
  Save,
  Lock,
  MessageSquare,
  BellRing,
  Clock,
  Globe,
  Sun,
  Moon,
  Smartphone,
  Trash2,
  ExternalLink
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';

export const ProfilePage = () => {
  const { user, updateProfile, resetAllTutorials, logout } = useAuth();
  const { language, setLanguage, languages, t } = useLanguage();
  const { theme, setTheme } = useTheme();

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [bankName, setBankName] = useState(user?.bankName || '');
  const [accountNumber, setAccountNumber] = useState(user?.accountNumber || '');
  const [email, setEmail] = useState(user?.email || '');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  // Automated SMS Notification Preferences
  const [smsVerified, setSmsVerified] = useState(true);
  const [smsPrefs, setSmsPrefs] = useState({
    enabled: true,
    recurringEnabled: true,
    recurring3DaysBefore: true,
    recurringDueToday: true,
    budgetReached: true,
    budgetExceeded: true,
    consentAccepted: true,
    dndAcknowledged: false,
    timezone: 'Asia/Kolkata',
  });
  const [savingSms, setSavingSms] = useState(false);
  const [smsLogs, setSmsLogs] = useState([]);
  const [showSmsLogs, setShowSmsLogs] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState({
    inAppEnabled: user?.notificationPreferences?.inAppEnabled !== false,
    pushEnabled: user?.notificationPreferences?.pushEnabled !== false,
    budget50Alert: user?.notificationPreferences?.budget50Alert !== false,
    budget80Alert: user?.notificationPreferences?.budget80Alert !== false,
    budget100Alert: user?.notificationPreferences?.budget100Alert !== false,
    overdueReminders: user?.notificationPreferences?.overdueReminders !== false,
  });
  const [sessions, setSessions] = useState([]);

  React.useEffect(() => {
    api.getSmsPreferences()
      .then((res) => {
        if (res && res.success) {
          setSmsVerified(res.isPhoneVerified !== false);
          if (res.smsPreferences) {
            setSmsPrefs((prev) => ({ ...prev, ...res.smsPreferences }));
          }
        }
      })
      .catch(() => {});
    api.getSessions()
      .then((res) => {
        if (res && res.success) setSessions(res.sessions || []);
      })
      .catch(() => {});
  }, []);

  const handleToggleNotifPref = async (key) => {
    const next = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(next);
    try {
      await api.updatePreferences({ notificationPreferences: next });
      setMsg('Notification preferences updated.');
    } catch (err) {
      setError(err.message || 'Failed to update notification preferences.');
    }
  };

  const handleRevokeSession = async (sessionId) => {
    try {
      await api.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => String(s._id) !== String(sessionId)));
      setMsg('Device session revoked.');
    } catch (err) {
      setError(err.message || 'Failed to revoke session.');
    }
  };

  const handleLogoutAll = async () => {
    try {
      await api.logoutAll();
      logout();
    } catch (err) {
      setError(err.message || 'Failed to log out of all devices.');
    }
  };

  const handleToggleSmsPref = async (patch) => {
    const nextPrefs = { ...smsPrefs, ...patch };
    setSmsPrefs(nextPrefs);
    setSavingSms(true);
    setError('');
    setMsg('');
    try {
      const res = await api.updateSmsPreferences(nextPrefs);
      if (res && res.success) {
        if (res.smsPreferences) setSmsPrefs((prev) => ({ ...prev, ...res.smsPreferences }));
        setMsg('SMS notification preferences saved.');
      }
    } catch (err) {
      setError(err.message || 'Failed to update SMS preferences.');
    } finally {
      setSavingSms(false);
    }
  };

  const handleToggleSmsLogs = async () => {
    if (!showSmsLogs) {
      try {
        const res = await api.getSmsNotificationLogs(10);
        if (res && res.success) setSmsLogs(res.logs || []);
      } catch (e) { /* ignore */ }
    }
    setShowSmsLogs((prev) => !prev);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMsg('');
    setError('');

    if (!name.trim()) {
      setError('Name is required.');
      return;
    }

    setLoading(true);
    try {
      await updateProfile({
        name: name.trim(),
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        email: email.trim(),
      });
      setMsg('Profile updated successfully!');
      setIsEditing(false);
    } catch (err) {
      setError(err.message || 'Failed to update profile.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetWalkthroughs = async () => {
    if (window.confirm('Reset all interactive module tours? They will appear automatically when you visit each module.')) {
      await resetAllTutorials();
      alert('Walkthrough tours have been reset! Navigate to any module to experience the interactive tutorials again.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Title */}
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Customer Profile & Settings
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Manage your customer identity, registered banking accounts, and interactive tutorial preferences.
        </p>
      </div>

      {msg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Profile Details Card */}
      <div className="bg-white rounded-3xl border border-brand-100 shadow-purple-sm p-5 sm:p-8 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-100 gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-3xl bg-gradient-to-tr from-brand-700 via-brand-600 to-brand-400 text-white font-extrabold text-2xl flex items-center justify-center shadow-purple-md shrink-0">
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate max-w-full">
                  {user?.name || 'Customer'}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 flex items-center gap-1 shrink-0">
                  <ShieldCheck className="w-3 h-3" /> Verified
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5 truncate">
                Primary Account Holder
              </p>
            </div>
          </div>

          {!isEditing ? (
            <button
              onClick={() => {
                setName(user?.name || '');
                setBankName(user?.bankName || '');
                setAccountNumber(user?.accountNumber || '');
                setEmail(user?.email || '');
                setIsEditing(true);
              }}
              className="px-4 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold border border-brand-200 transition-colors flex items-center gap-1.5 self-start sm:self-auto"
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit Profile</span>
            </button>
          ) : (
            <button
              onClick={() => setIsEditing(false)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold"
            >
              Cancel Editing
            </button>
          )}
        </div>

        {/* Form or Display View */}
        {!isEditing ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 pt-6">
            {/* Field 1: Customer Name */}
            <div className="p-4 rounded-2xl bg-brand-50/40 border border-brand-100 flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Customer Name
                </span>
                <p className="text-sm font-bold text-slate-800 mt-0.5 break-words">
                  {user?.name || 'Not provided'}
                </p>
              </div>
            </div>

            {/* Field 2: Phone Number */}
            <div className="p-4 rounded-2xl bg-brand-50/40 border border-brand-100 flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Mobile Number (Auth ID)
                </span>
                <p className="text-sm font-bold text-slate-800 mt-0.5 break-all">
                  +91 {user?.phoneNumber}
                </p>
              </div>
            </div>

            {/* Field 3: Bank Name */}
            <div className="p-4 rounded-2xl bg-brand-50/40 border border-brand-100 flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Primary Bank Name
                </span>
                <p className="text-sm font-bold text-slate-800 mt-0.5 break-words">
                  {user?.bankName || 'Not configured'}
                </p>
              </div>
            </div>

            {/* Field 4: Bank Account Number */}
            <div className="p-4 rounded-2xl bg-brand-50/40 border border-brand-100 flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Bank Account Number
                </span>
                <p className="text-sm font-bold font-mono text-slate-800 mt-0.5 break-all">
                  {user?.accountNumber || 'Not configured'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="pt-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500 text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Primary Bank Name
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. HDFC Bank, SBI, ICICI"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500 text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Account Number
                </label>
                <input
                  type="text"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="e.g. 50100492817291"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500 text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@domain.com"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500 text-slate-900"
                />
              </div>
            </div>

            <div className="pt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-purple-sm transition-all flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{loading ? 'Saving...' : 'Save Profile Changes'}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Automated SMS Notification Preferences & Consent */}
      <div className="bg-white rounded-3xl border border-brand-100 shadow-purple-sm p-5 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-purple-100 text-brand-700 flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">Automated SMS Notifications</h3>
              <p className="text-xs text-slate-500">
                Receive automatic SMS alerts for due payments and budget limits even when offline.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-xs font-mono font-bold text-slate-700 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200">
              +91 {user?.phoneNumber || 'Not set'}
            </span>
            <span
              className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase flex items-center gap-1 ${
                smsVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              {smsVerified ? 'Verified Number' : 'Unverified (SMS Blocked)'}
            </span>
          </div>
        </div>

        {!smsVerified && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Your mobile number is currently unverified. Please sign in via OTP verification to enable automated SMS delivery.
            </span>
          </div>
        )}

        <div className="space-y-3">
          {[
            {
              key: 'enabled',
              title: 'Enable All Automated SMS Alerts',
              desc: 'Master switch controlling all transactional ERM SMS alerts to your verified mobile.',
              bold: true,
            },
            {
              key: 'recurringEnabled',
              title: 'Recurring Payment SMS Reminders',
              desc: 'Receive reminders for your personal active loans, EMIs, subscriptions, and bills.',
              disabled: !smsPrefs.enabled,
            },
            {
              key: 'recurring3DaysBefore',
              title: '3 Days Before Due Date Reminder',
              desc: 'Sent automatically 3 calendar days prior to each scheduled payment date.',
              disabled: !smsPrefs.enabled || !smsPrefs.recurringEnabled,
            },
            {
              key: 'recurringDueToday',
              title: 'Payment Due Today Reminder',
              desc: 'Sent automatically on the actual recurring payment date.',
              disabled: !smsPrefs.enabled || !smsPrefs.recurringEnabled,
            },
            {
              key: 'budgetReached',
              title: 'Budget Limit Reached (100%) Alert',
              desc: 'Sent once per budget period when your spending reaches 100% of your limit.',
              disabled: !smsPrefs.enabled,
            },
            {
              key: 'budgetExceeded',
              title: 'Budget Limit Exceeded (>100%) Alert',
              desc: 'Sent once per budget period when your spending exceeds your configured limit.',
              disabled: !smsPrefs.enabled,
            },
          ].map((item) => (
            <label
              key={item.key}
              className={`flex items-center justify-between gap-4 p-3.5 rounded-2xl border transition-colors ${
                item.disabled
                  ? 'bg-slate-50/70 border-slate-100 opacity-60 cursor-not-allowed'
                  : 'bg-brand-50/30 border-brand-100 hover:bg-brand-50/60 cursor-pointer'
              }`}
            >
              <div className="min-w-0">
                <p className={`text-xs ${item.bold ? 'font-extrabold text-brand-900' : 'font-bold text-slate-800'}`}>
                  {item.title}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(smsPrefs[item.key])}
                disabled={Boolean(item.disabled) || savingSms}
                onChange={(e) => handleToggleSmsPref({ [item.key]: e.target.checked })}
                className="w-4 h-4 accent-brand-600 rounded shrink-0 cursor-pointer"
              />
            </label>
          ))}
        </div>

        {/* SMS Consent & DND Notice */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(smsPrefs.consentAccepted)}
              disabled={savingSms}
              onChange={(e) => handleToggleSmsPref({ consentAccepted: e.target.checked })}
              className="w-4 h-4 accent-brand-600 rounded mt-0.5 shrink-0"
            />
            <span className="text-[11px] text-slate-600 leading-relaxed">
              <strong className="text-slate-800">Transactional SMS Consent:</strong> I authorize Every Rupee Matters (ERM) to send automated transactional reminders for my own recurring payments and budget thresholds to my verified mobile number. I understand standard carrier/DND regulations apply to transactional alerts.
            </span>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[10px] text-slate-400">
              Timezone: <strong className="text-slate-600">{smsPrefs.timezone || 'Asia/Kolkata'}</strong> • Private to your own account only
            </span>
            <button
              type="button"
              onClick={handleToggleSmsLogs}
              className="text-xs font-bold text-brand-700 hover:underline flex items-center gap-1"
            >
              <Clock className="w-3.5 h-3.5" />
              {showSmsLogs ? 'Hide SMS History' : 'View Recent SMS Logs'}
            </button>
          </div>
        </div>

        {showSmsLogs && (
          <div className="space-y-2 pt-1">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Recent Automated SMS Deliveries
            </h4>
            {smsLogs.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">No automated SMS alerts recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {smsLogs.map((log) => (
                  <div
                    key={log._id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs flex flex-col gap-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 capitalize">
                        {String(log.notificationType || '').replace(/_/g, ' ')} ({log.occurrenceDate})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          log.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-700'
                            : log.status === 'failed'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">{log.message}</p>
                    <span className="text-[10px] text-slate-400">
                      To: {log.phoneNumber} • {new Date(log.sentAt || log.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preferences & Reset Walkthroughs Card */}
      <div className="bg-white rounded-3xl border border-brand-100 shadow-purple-sm p-6 sm:p-8 space-y-4">
        <h3 className="text-base font-bold text-slate-900">
          User Guidance & Tutorial Preferences
        </h3>
        <p className="text-xs text-slate-500 leading-relaxed">
          Payment Management features interactive visual walkthroughs with directional arrows and spotlight tooltips for each module.
        </p>

        <div className="p-4 rounded-2xl bg-brand-50/60 border border-brand-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center font-bold shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-800">Reset All Module Walkthroughs</h4>
              <p className="text-[11px] text-slate-500">
                Re-enable the automatic step-by-step tutorial tour across Dashboard, Income & Expenses, Recurring Payments, and Reports.
              </p>
            </div>
          </div>

          <button
            onClick={handleResetWalkthroughs}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm whitespace-nowrap transition-all"
          >
            Reset All Tours
          </button>
        </div>
      </div>

      {/* App Language & Theme Card */}
      <div className="bg-white rounded-3xl border border-brand-100 shadow-purple-sm p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
          <div className="w-10 h-10 rounded-2xl bg-purple-100 text-brand-700 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {t('profile.appearanceAndLang', 'App Language & Theme')}
            </h3>
            <p className="text-xs text-slate-500">
              Choose your preferred regional Indian language and display theme
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              {t('common.language', 'Language')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {languages.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    setLanguage(lang.code);
                    setMsg(`Language updated to ${lang.name}`);
                  }}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold text-left transition-all ${
                    language === lang.code
                      ? 'bg-brand-600 text-white border-brand-600 shadow-purple-sm'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-brand-300'
                  }`}
                >
                  <div>{lang.nativeName}</div>
                  <div className={`text-[10px] font-medium ${language === lang.code ? 'text-purple-100' : 'text-slate-400'}`}>
                    {lang.name}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              Display Theme
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'light', label: 'Light', Icon: Sun },
                { id: 'dark', label: 'Dark', Icon: Moon },
                { id: 'system', label: 'Auto', Icon: Smartphone },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  className={`px-3 py-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all ${
                    theme === id
                      ? 'bg-brand-600 text-white border-brand-600 shadow-purple-sm'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-brand-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
              <p className="text-[11px] font-bold text-slate-700">Budget & Due Notification Rules</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: 'budget50Alert', label: '50% Budget Alert' },
                  { key: 'budget80Alert', label: '80% Warning' },
                  { key: 'budget100Alert', label: '100% Limit Alert' },
                  { key: 'overdueReminders', label: 'Overdue Dues' },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={notifPrefs[item.key]}
                      onChange={() => handleToggleNotifPref(item.key)}
                      className="rounded text-brand-600"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Active Devices & Sessions Card */}
      {sessions.length > 0 && (
        <div className="bg-white rounded-3xl border border-brand-100 shadow-purple-sm p-6 sm:p-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-purple-100 text-brand-700 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {t('profile.activeDevices', 'Active Devices & Sessions')}
                </h3>
                <p className="text-xs text-slate-500">Manage logged-in browsers and Android sessions</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogoutAll}
              className="text-xs font-bold text-rose-600 hover:underline self-start sm:self-auto"
            >
              Sign out all devices
            </button>
          </div>
          <div className="space-y-2">
            {sessions.map((s) => (
              <div
                key={s._id}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-800 flex items-center gap-2">
                    <span>{s.deviceName || 'Device'}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] uppercase bg-purple-100 text-brand-700">
                      {s.platform}
                    </span>
                    {s.isCurrent && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] uppercase bg-emerald-100 text-emerald-700">
                        Current
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                    Last active: {new Date(s.lastUsedAt).toLocaleString('en-IN')}
                  </p>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => handleRevokeSession(s._id)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-600 font-bold text-[11px] hover:bg-rose-50 shrink-0"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Security, Privacy Policy & Account Deletion Card */}
      <div className="bg-white rounded-3xl border border-brand-100 shadow-purple-sm p-5 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-slate-800">Session, Privacy & Account Control</h4>
            <div className="flex flex-wrap items-center gap-3 mt-1">
              <Link to="/privacy-policy" className="text-[11px] font-semibold text-brand-700 hover:underline inline-flex items-center gap-1">
                <span>{t('profile.privacyPolicy', 'Privacy Policy')}</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
              <Link to="/delete-account" className="text-[11px] font-semibold text-rose-600 hover:underline inline-flex items-center gap-1">
                <Trash2 className="w-3 h-3" />
                <span>{t('profile.deleteAccount', 'Delete Account')}</span>
              </Link>
            </div>
          </div>
        </div>

        <button
          onClick={logout}
          className="px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t('nav.logout', 'Log Out')}</span>
        </button>
      </div>
    </div>
  );
};

