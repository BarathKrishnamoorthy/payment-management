const mongoose = require('mongoose');

const paymentHistorySchema = new mongoose.Schema({
  paidDate: {
    type: Date,
    default: Date.now,
  },
  amount: {
    type: Number,
    required: true,
  },
  transactionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Transaction',
  },
  note: {
    type: String,
    default: '',
  },
});

const recurringPaymentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    workspaceId: {
      type: String,
      default: 'personal',
      index: true,
    },
    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    paymentType: {
      type: String,
      enum: [
        'EMI',
        'Bank Loan',
        'Personal Loan',
        'Education Loan',
        'Subscription',
        'OTT Subscriptions',
        'Gold Loan',
        'Home Loan',
        'Car Loan',
        'Insurance',
        'Rent',
        'Electricity',
        'Internet',
        'Mobile Recharge',
        'Other',
      ],
      required: true,
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    endDate: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      required: true,
    },
    recurrenceType: {
      type: String,
      enum: ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Half-Yearly', 'Yearly', 'Custom'],
      required: true,
    },
    customIntervalDays: {
      type: Number,
      default: 30,
      min: 1,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    amountPaise: {
      type: Number,
      default: 0,
    },
    reminderDaysBefore: {
      type: Number,
      default: 3,
      min: 0,
      max: 30,
    },
    overdueReminderEnabled: {
      type: Boolean,
      default: true,
    },
    occurrenceOverrides: [
      {
        originalDateKey: { type: String, required: true },
        amount: { type: Number },
        dueDate: { type: Date },
        title: { type: String },
        skip: { type: Boolean, default: false },
      },
    ],
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['Active', 'Paused', 'Completed', 'Cancelled'],
      default: 'Active',
    },
    nextDueDate: {
      type: Date,
      required: true,
    },
    lastPaidDate: {
      type: Date,
      default: null,
    },
    paymentHistory: [paymentHistorySchema],
    autoCreateDebit: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

recurringPaymentSchema.index({ user: 1, nextDueDate: 1 });
recurringPaymentSchema.index({ user: 1, status: 1, nextDueDate: 1 });
recurringPaymentSchema.index({ status: 1, nextDueDate: 1 });
recurringPaymentSchema.index({ familyId: 1, status: 1, nextDueDate: 1 });

recurringPaymentSchema.pre('validate', function (next) {
  if (this.amount !== undefined && !Number.isNaN(Number(this.amount))) {
    const p = Math.round(Number(this.amount) * 100);
    this.amountPaise = p;
    this.amount = Number((p / 100).toFixed(2));
  }
  next();
});

module.exports = mongoose.model('RecurringPayment', recurringPaymentSchema);

