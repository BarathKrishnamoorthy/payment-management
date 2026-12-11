const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    phoneNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      trim: true,
      default: '',
    },
    accountNumber: {
      type: String,
      trim: true,
      default: '',
    },
    bankName: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      default: '',
    },
    avatar: {
      type: String,
      default: '',
    },
    isOnboarded: {
      type: Boolean,
      default: false,
    },
    otp: {
      type: String,
    },
    otpExpiry: {
      type: Date,
    },
    otpAttempts: {
      type: Number,
      default: 0,
    },
    otpLockedUntil: {
      type: Date,
      default: null,
    },
    otpLastSentAt: {
      type: Date,
      default: null,
    },
    otpSendCount: {
      type: Number,
      default: 0,
    },
    otpSendWindowStart: {
      type: Date,
      default: null,
    },
    language: {
      type: String,
      enum: ['en', 'ta', 'hi', 'te', 'kn', 'ml'],
      default: 'en',
    },
    themePreference: {
      type: String,
      enum: ['light', 'dark', 'system'],
      default: 'light',
    },
    customCategories: {
      income: { type: [String], default: [] },
      expense: { type: [String], default: [] },
    },
    notificationPreferences: {
      inAppEnabled: { type: Boolean, default: true },
      pushEnabled: { type: Boolean, default: true },
      budget50Alert: { type: Boolean, default: true },
      budget80Alert: { type: Boolean, default: true },
      budget100Alert: { type: Boolean, default: true },
      overdueReminders: { type: Boolean, default: true },
    },
    privacySettings: {
      shareIncomeWithFamily: { type: Boolean, default: true },
      shareExpensesWithFamily: { type: Boolean, default: true },
      shareTransactionsWithFamily: { type: Boolean, default: true },
      shareBudgetsWithFamily: { type: Boolean, default: true },
      shareRecurringWithFamily: { type: Boolean, default: true },
      shareSavingsWithFamily: { type: Boolean, default: false },
    },
    isPhoneVerified: {
      type: Boolean,
      default: true,
    },
    phoneVerifiedAt: {
      type: Date,
      default: Date.now,
    },
    smsPreferences: {
      enabled: { type: Boolean, default: true },
      recurringEnabled: { type: Boolean, default: true },
      recurring3DaysBefore: { type: Boolean, default: true },
      recurringDueToday: { type: Boolean, default: true },
      budgetReached: { type: Boolean, default: true },
      budgetExceeded: { type: Boolean, default: true },
      consentAccepted: { type: Boolean, default: true },
      dndAcknowledged: { type: Boolean, default: false },
      consentUpdatedAt: { type: Date, default: Date.now },
      timezone: { type: String, default: 'Asia/Kolkata' },
    },
    // Track completed walkthrough tutorials per module
    tutorialStatus: {
      dashboard: { type: Boolean, default: false },
      transactions: { type: Boolean, default: false },
      recurring: { type: Boolean, default: false },
      reports: { type: Boolean, default: false },
      accounts: { type: Boolean, default: false },
      family: { type: Boolean, default: false },
      planning: { type: Boolean, default: false },
      loans: { type: Boolean, default: false },
    },
    pushToken: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', 'Blocked'],
      default: 'Active',
      index: true,
    },
    isBlocked: {
      type: Boolean,
      default: false,
      index: true,
    },
    blockReason: {
      type: String,
      default: '',
    },
    lastLoginAt: {
      type: Date,
      default: Date.now,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    platform: {
      type: String,
      enum: ['website', 'android', 'ios'],
      default: 'website',
    },
    appVersion: {
      type: String,
      default: '1.0.0',
    },
    loginCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('User', userSchema);

