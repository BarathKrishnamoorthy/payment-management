const mongoose = require('mongoose');

const smsNotificationLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
      index: true,
    },
    notificationType: {
      type: String,
      enum: [
        'recurring_payment_3_days_before',
        'recurring_payment_due_today',
        'recurring_payment_overdue',
        'budget_50_alert',
        'budget_80_alert',
        'budget_reached',
        'budget_exceeded',
        'goal_completed',
      ],
      required: true,
      index: true,
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    // Calendar due date ('YYYY-MM-DD') for recurring payments,
    // or period key ('daily:YYYY-MM-DD', 'weekly:YYYY-Www', 'monthly:YYYY-MM', 'yearly:YYYY') for budgets.
    occurrenceDate: {
      type: String,
      required: true,
      trim: true,
    },
    phoneNumber: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'sent', 'failed', 'skipped'],
      default: 'pending',
      index: true,
    },
    provider: {
      type: String,
      default: '',
    },
    providerMessageId: {
      type: String,
      default: '',
    },
    attempts: {
      type: Number,
      default: 0,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    failedAt: {
      type: Date,
      default: null,
    },
    errorMessage: {
      type: String,
      default: '',
    },
  },
  {
    collection: 'sms_notification_logs',
    timestamps: true,
  }
);

// Guarantees at most one SMS alert per user, event type, source entity, and occurrence/period.
smsNotificationLogSchema.index(
  { userId: 1, notificationType: 1, referenceId: 1, occurrenceDate: 1 },
  { unique: true, name: 'unique_sms_idempotency_key' }
);
smsNotificationLogSchema.index({ status: 1, attempts: 1, updatedAt: 1 });

module.exports = mongoose.model('SmsNotificationLog', smsNotificationLogSchema);

