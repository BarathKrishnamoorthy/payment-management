const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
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
      trim: true,
      default: '',
    },
    paymentMethod: {
      type: String,
      trim: true,
      default: 'UPI',
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Account',
      default: null,
      index: true,
    },
    toAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Account',
      default: null,
    },
    type: {
      type: String,
      enum: ['credit', 'debit', 'transfer'],
      required: true,
    },
    transferGroupId: {
      type: String,
      default: null,
      index: true,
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
    clientTxnId: {
      type: String,
      default: null,
    },
    date: {
      type: Date,
      required: true,
      default: Date.now,
    },
    category: {
      type: String,
      default: 'General',
      trim: true,
    },
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: '',
    },
    attachmentUrl: {
      type: String,
      default: '',
    },
    attachmentName: {
      type: String,
      default: '',
    },
    attachmentSize: {
      type: Number,
      default: 0,
    },
    source: {
      type: String,
      enum: ['manual', 'bank_import', 'recurring_payment', 'transfer'],
      default: 'manual',
    },
    recurringPaymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RecurringPayment',
      default: null,
    },
    // Family workspace shared expense support
    familyMemberId: {
      type: String,
      default: null,
    },
    familyPayerId: {
      type: String,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

transactionSchema.index({ user: 1, date: -1 });
transactionSchema.index({ user: 1, type: 1, date: -1 });
transactionSchema.index({ user: 1, category: 1, date: -1 });
transactionSchema.index({ user: 1, accountId: 1, date: -1 });
transactionSchema.index({ user: 1, createdAt: -1 });
transactionSchema.index({ workspaceId: 1, date: -1 });
transactionSchema.index({ familyId: 1, date: -1 });
transactionSchema.index({ familyId: 1, user: 1, date: -1 });
transactionSchema.index(
  { user: 1, clientTxnId: 1 },
  { unique: true, partialFilterExpression: { clientTxnId: { $type: 'string' } } }
);

transactionSchema.pre('validate', function (next) {
  if (this.amount !== undefined && !Number.isNaN(Number(this.amount))) {
    const rounded = Math.round(Number(this.amount) * 100);
    this.amountPaise = rounded;
    this.amount = Number((rounded / 100).toFixed(2));
  }
  next();
});

module.exports = mongoose.model('Transaction', transactionSchema);
