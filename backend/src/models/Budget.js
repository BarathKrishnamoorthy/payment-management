const mongoose = require('mongoose');

const budgetSchema = new mongoose.Schema(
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
    category: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      trim: true,
      default: '',
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    amountPaise: {
      type: Number,
      default: 0,
    },
    period: {
      type: String,
      enum: ['daily', 'weekly', 'monthly', 'yearly'],
      default: 'monthly',
    },
    dateKey: {
      type: String, // YYYY-MM-DD for daily/weekly anchor if provided
      default: '',
    },
    month: {
      type: Number, // 1 - 12
      default: () => new Date().getMonth() + 1,
    },
    year: {
      type: Number,
      default: () => new Date().getFullYear(),
    },
    alertThresholds: {
      type: [Number],
      default: [50, 80, 100],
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

budgetSchema.index({ user: 1, workspaceId: 1, month: 1, year: 1 });
budgetSchema.index({ user: 1, workspaceId: 1, period: 1, dateKey: 1 });
budgetSchema.index({ familyId: 1, status: 1, month: 1, year: 1 });

budgetSchema.pre('validate', function (next) {
  if (this.amount !== undefined && !Number.isNaN(Number(this.amount))) {
    const p = Math.round(Number(this.amount) * 100);
    this.amountPaise = p;
    this.amount = Number((p / 100).toFixed(2));
  }
  next();
});

module.exports = mongoose.model('Budget', budgetSchema);

