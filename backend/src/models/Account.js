const mongoose = require('mongoose');

const accountSchema = new mongoose.Schema(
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
    accountName: {
      type: String,
      required: true,
      trim: true,
    },
    accountType: {
      type: String,
      enum: ['savings', 'current', 'cash', 'upi', 'wallet', 'other'],
      default: 'savings',
    },
    bankName: {
      type: String,
      trim: true,
      default: '',
    },
    accountNumber: {
      type: String,
      trim: true,
      default: '',
    },
    accountNumberLast4: {
      type: String,
      trim: true,
      default: '',
    },
    openingBalance: {
      type: Number,
      default: 0,
    },
    openingBalancePaise: {
      type: Number,
      default: 0,
    },
    currentBalance: {
      type: Number,
      default: 0,
    },
    currentBalancePaise: {
      type: Number,
      default: 0,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
  },
  {
    timestamps: true,
  }
);

accountSchema.index({ user: 1, status: 1 });

accountSchema.pre('validate', function (next) {
  if (this.openingBalance !== undefined && !Number.isNaN(Number(this.openingBalance))) {
    const ob = Math.round(Number(this.openingBalance) * 100);
    this.openingBalancePaise = ob;
    this.openingBalance = Number((ob / 100).toFixed(2));
  }
  if (this.currentBalance !== undefined && !Number.isNaN(Number(this.currentBalance))) {
    const cb = Math.round(Number(this.currentBalance) * 100);
    this.currentBalancePaise = cb;
    this.currentBalance = Number((cb / 100).toFixed(2));
  }
  next();
});

module.exports = mongoose.model('Account', accountSchema);

