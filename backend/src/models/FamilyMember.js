const mongoose = require('mongoose');

const familyMemberSchema = new mongoose.Schema(
  {
    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    mobileNumber: {
      type: String,
      required: true,
      trim: true,
    },
    relationship: {
      type: String,
      default: 'Family Member',
      trim: true,
    },
    profileImage: {
      type: String,
      default: '',
    },
    role: {
      type: String,
      enum: ['head_of_family', 'family_member'],
      default: 'family_member',
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'pending', 'removed'],
      default: 'active',
    },
    monthlyBudget: {
      type: Number,
      default: 0,
      min: 0,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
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
  {
    timestamps: true,
    collection: 'family_members',
  }
);

familyMemberSchema.index({ familyId: 1, mobileNumber: 1 });
familyMemberSchema.index({ familyId: 1, userId: 1 });
familyMemberSchema.index({ familyId: 1, role: 1, status: 1 });
familyMemberSchema.index({ userId: 1, status: 1 });
familyMemberSchema.index({ mobileNumber: 1, status: 1 });

// Enforce at most one active Head of Family per family at the database index level
familyMemberSchema.index(
  { familyId: 1, role: 1 },
  {
    unique: true,
    partialFilterExpression: { role: 'head_of_family', status: 'active' },
    name: 'unique_active_head_per_family',
  }
);

module.exports = mongoose.model('FamilyMember', familyMemberSchema);

