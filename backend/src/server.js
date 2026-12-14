const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const path = require('path');
const dotenv = require('dotenv');
const cron = require('node-cron');
const rateLimit = require('express-rate-limit');
const { appCache } = require('./utils/cache');

// Load environment configuration
dotenv.config();

const { connectDB } = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const {
  checkAndSendRecurringNotifications,
  retryFailedSmsNotifications,
} = require('./services/notificationService');

// Import Routes
const authRoutes = require('./routes/authRoutes');
const onboardingRoutes = require('./routes/onboardingRoutes');
const profileRoutes = require('./routes/profileRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const recurringRoutes = require('./routes/recurringRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const reportRoutes = require('./routes/reportRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const accountRoutes = require('./routes/accountRoutes');
const workspaceRoutes = require('./routes/workspaceRoutes');
const planningRoutes = require('./routes/planningRoutes');
const loanRoutes = require('./routes/loanRoutes');
const adminRoutes = require('./routes/adminRoutes');
const assistantRoutes = require('./routes/assistantRoutes');
const { protect } = require('./middleware/authMiddleware');

const app = express();
app.set('trust proxy', 1);

// Configured CORS Middleware
const DEFAULT_ALLOWED_ORIGINS = [
  'https://frontend-phi-henna-0nw5qh5hd3.vercel.app',
  'http://localhost:3000',
  'http://localhost:4173',
  'http://localhost:4174',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];
const envAllowed = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const allowedOriginsSet = new Set([...DEFAULT_ALLOWED_ORIGINS, ...envAllowed]);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (!origin || allowedOriginsSet.has(origin) || origin.endsWith('.vercel.app') || process.env.ALLOW_ALL_CORS === 'true') {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-platform, x-device-name, x-cron-key');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  next();
});

// Security & Utility Middlewares
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(compression({ threshold: 512 }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(morgan('dev'));

// Rate Limiting (per real IP behind proxy)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 10000 : Number(process.env.API_RATE_LIMIT_MAX) || 1200,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', limiter);

// Protected static files (Receipts, Invoices, Attachments require valid auth token via header or ?token=)
app.use(
  '/uploads',
  (req, res, next) => {
    if (!req.headers.authorization && req.query?.token) {
      req.headers.authorization = `Bearer ${req.query.token}`;
    }
    return protect(req, res, next);
  },
  express.static(path.join(__dirname, '../uploads'))
);

// Public Play Store Compliance Pages (Privacy Policy & Account Deletion Instructions)
app.get('/privacy-policy', (req, res) => {
  res.status(200).send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Privacy Policy — My Money Notes</title><style>body{font-family:system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#1e293b}h1,h2{color:#5b21b6}</style></head><body><h1>Privacy Policy — My Money Notes</h1><p>Effective Date: December 2026</p><p>My Money Notes ("we", "our") respects your financial privacy. We collect only the information required to provide personal and family ledger management: your mobile number for OTP login, profile details you enter, financial entries you record, optional receipt attachments, and push notification tokens if enabled.</p><h2>How We Use Data</h2><ul><li>Authenticate your account securely and maintain session integrity across devices.</li><li>Compute personal budgets, recurring payment reminders, savings progress, and authorized Head-of-Family shared analytics.</li><li>Deliver payment due reminders and budget threshold alerts via in-app, push, or configured SMS alerts with your consent.</li></ul><h2>Data Sharing & Security</h2><p>We do not sell your financial records to third parties or advertisers. Data is transmitted exclusively over HTTPS and protected with strict user-level ownership checks.</p><h2>Account & Data Deletion</h2><p>You can permanently delete your account and associated personal financial records directly inside the app under <strong>Profile → Delete Account</strong> or by visiting <a href="/account-deletion">Account Deletion</a>.</p><p>Support Contact: support@rbnextwave.com</p></body></html>`);
});

app.get('/account-deletion', (req, res) => {
  res.status(200).send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Account Deletion — My Money Notes</title><style>body{font-family:system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#1e293b}h1,h2{color:#5b21b6}</style></head><body><h1>Account & Data Deletion — My Money Notes</h1><p>You may request permanent deletion of your My Money Notes account and personal financial records at any time:</p><h2>Option 1: In-App Self-Service (Instant)</h2><ol><li>Open My Money Notes (Web or Android App).</li><li>Sign in with your mobile number.</li><li>Navigate to <strong>Profile → Danger Zone → Delete My Account</strong>.</li><li>Type <code>DELETE</code> and confirm. All personal transactions, budgets, recurring schedules, loans, savings goals, accounts, notifications, and active device sessions are deleted immediately.</li></ol><h2>Option 2: Web Request</h2><p>Visit <a href="https://frontend-phi-henna-0nw5qh5hd3.vercel.app/delete-account">https://frontend-phi-henna-0nw5qh5hd3.vercel.app/delete-account</a> or email <strong>support@rbnextwave.com</strong> from your registered contact with subject "Delete My Money Notes Account".</p></body></html>`);
});

// Health Check API (No DB required)
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'My Money Notes Backend API',
    version: '2.0.0',
    dbConnected: require('mongoose').connection.readyState === 1,
    cache: appCache.stats(),
  });
});

// Database Connection Middleware (Ensures MongoDB is ready before handling requests)
app.use(async (req, res, next) => {
  if (require('mongoose').connection.readyState !== 1) {
    try {
      await connectDB();
    } catch (e) {
      console.warn('[Server] DB connect attempt failed:', e.message);
    }
  }

  req.isDbConnected = require('mongoose').connection.readyState === 1;
  res.setHeader('X-Database-Connected', req.isDbConnected ? 'true' : 'false');
  next();
});

// Mount Module Endpoints
app.use('/api/auth', authRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/recurring', recurringRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/accounts', accountRoutes);
app.use('/api/workspaces', workspaceRoutes);
app.use('/api/planning', planningRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/assistant', assistantRoutes);

// Daily Cron Job for Recurring Payment Due-Date Reminders & SMS Retries (Only on persistent server)
if (process.env.VERCEL !== '1') {
  const cronSchedule = process.env.SMS_CRON_SCHEDULE || '0 9 * * *';
  const cronTz = process.env.APP_TIMEZONE || 'Asia/Kolkata';
  cron.schedule(
    cronSchedule,
    async () => {
      console.log(`[Cron] Running scheduled recurring payment & SMS notification check (${cronTz})...`);
      await checkAndSendRecurringNotifications();
      await retryFailedSmsNotifications();
    },
    { timezone: cronTz }
  );

  setTimeout(() => {
    checkAndSendRecurringNotifications();
    retryFailedSmsNotifications();
  }, 5000);
}

// Error Middlewares
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

if (process.env.VERCEL !== '1') {
  // Connect to MongoDB immediately at boot
  connectDB().catch((err) => {
    console.warn('[Server] Initial MongoDB connection attempt:', err.message);
  });

  app.listen(PORT, () => {
    console.log(`\n=================================================`);
    console.log(` My Money Notes Backend API (Scalable Mode)`);
    console.log(` Server running on http://localhost:${PORT}`);
    console.log(` Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(` Health Check: http://localhost:${PORT}/api/health`);
    console.log(`=================================================\n`);
  });
}

module.exports = app;
