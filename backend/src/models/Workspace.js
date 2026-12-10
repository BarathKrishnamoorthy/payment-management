const mongoose = require('mongoose');

const memberSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    phoneNumber: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      default: '',
      trim: true,
    },
    relationship: {
      type: String,
      default: 'Family Member',
      trim: true,
    },
    email: {
      type: String,
      default: '',
      trim: true,
    },
    monthlyBudget: {
      type: Number,
      default: 0,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    profileImage: {
      type: String,
      default: '',
    },
    role: {
      type: String,
      enum: ['head_of_family', 'family_member', 'owner', 'admin', 'member', 'viewer'],
      default: 'family_member',
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'invited', 'pending', 'removed'],
      default: 'active',
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    deactivatedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: true, timestamps: true }
);

const workspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ['personal', 'family'],
      default: 'personal',
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
    members: [memberSchema],
  },
  {
    timestamps: true,
  }
);

workspaceSchema.index({ owner: 1, type: 1 });

module.exports = mongoose.model('Workspace', workspaceSchema);

