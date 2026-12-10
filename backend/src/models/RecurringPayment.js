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
      enum: ['EMI', 'Bank Loan', 'Personal Loan', 'Subscription', 'Gold Loan', 'Home Loan', 'Car Loan', 'Insurance', 'Rent', 'Electricity', 'Other'],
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
      enum: ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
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
recurringPaymentSchema.index({ user: 1, status: 1 });
recurringPaymentSchema.index({ familyId: 1, status: 1, nextDueDate: 1 });

module.exports = mongoose.model('RecurringPayment', recurringPaymentSchema);

