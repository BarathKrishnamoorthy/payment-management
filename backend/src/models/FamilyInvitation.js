const mongoose = require('mongoose');

const familyInvitationSchema = new mongoose.Schema(
  {
    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    invitedUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    recipientName: {
      type: String,
      trim: true,
      default: '',
    },
    recipientEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      index: true,
    },
    recipientMobile: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    relationship: {
      type: String,
      trim: true,
      default: 'Other',
    },
    message: {
      type: String,
      trim: true,
      default: '',
    },
    invitationToken: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'expired', 'cancelled'],
      default: 'pending',
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    resendCount: {
      type: Number,
      default: 0,
    },
    lastSentAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: 'family_invitations',
  }
);

familyInvitationSchema.index({ familyId: 1, status: 1, createdAt: -1 });
familyInvitationSchema.index({ familyId: 1, recipientMobile: 1, status: 1 });
familyInvitationSchema.index({ familyId: 1, recipientEmail: 1, status: 1 });

module.exports = mongoose.model('FamilyInvitation', familyInvitationSchema);

