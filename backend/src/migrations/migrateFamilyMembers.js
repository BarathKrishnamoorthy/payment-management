/**
 * Idempotent migration script to backfill FamilyMember records from existing
 * Workspace (type: 'family') documents and tag existing untagged financial records
 * with familyId where appropriate.
 *
 * Usage: node src/migrations/migrateFamilyMembers.js
 */
const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.join(__dirname, '../../.env') });

const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const Workspace = require('../models/Workspace');
const FamilyMember = require('../models/FamilyMember');
const Transaction = require('../models/Transaction');
const RecurringPayment = require('../models/RecurringPayment');
const Budget = require('../models/Budget');
const { syncWorkspaceToFamilyMembers } = require('../utils/familyAuth');

async function migrate() {
  const connected = await connectDB();
  if (!connected) {
    console.error('[Migration] Failed to connect to MongoDB.');
    process.exit(1);
  }

  console.log('[Migration] Starting Family Member & Financial Ownership migration...');
  const familyWorkspaces = await Workspace.find({ type: 'family', status: 'active' });
  console.log(`[Migration] Found ${familyWorkspaces.length} active family workspaces.`);

  let syncedMembersTotal = 0;
  let updatedRecordsTotal = 0;

  for (const ws of familyWorkspaces) {
    const members = await syncWorkspaceToFamilyMembers(ws);
    syncedMembersTotal += members.length;

    // Backfill familyId on records that explicitly belong to this workspaceId
    const txRes = await Transaction.updateMany(
      { workspaceId: String(ws._id), familyId: null },
      { $set: { familyId: ws._id } }
    );
    const bgtRes = await Budget.updateMany(
      { workspaceId: String(ws._id), familyId: null },
      { $set: { familyId: ws._id } }
    );
    const recRes = await RecurringPayment.updateMany(
      { workspaceId: String(ws._id), familyId: null },
      { $set: { familyId: ws._id } }
    );

    updatedRecordsTotal += (txRes.modifiedCount || 0) + (bgtRes.modifiedCount || 0) + (recRes.modifiedCount || 0);
  }

  console.log(`[Migration] Completed. Synced ${syncedMembersTotal} members, tagged ${updatedRecordsTotal} records.`);
  await disconnectDB();
}

if (require.main === module) {
  migrate().catch((err) => {
    console.error('[Migration] Error:', err);
    process.exit(1);
  });
}

module.exports = { migrate };

