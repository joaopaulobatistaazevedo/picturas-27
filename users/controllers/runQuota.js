const User = require("../models/user");
const { updateQuota } = require("../utils/runQuota");

async function changeQuota(user, request, limit) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const account = await User.findById(user).select("type operations +runReservations +quotaRevision").lean();
    if (!account) throw Object.assign(new Error("Account not found"), { status: 404 });
    const updated = updateQuota(account, request, new Date(), limit);
    if (!updated.operations) return updated.result;
    const revision = account.quotaRevision === undefined ? { $exists: false } : account.quotaRevision;
    const result = await User.updateOne({ _id: account._id, type: account.type, quotaRevision: revision }, {
      $set: { operations: updated.operations, runReservations: updated.reservations },
      $inc: { quotaRevision: 1 },
    });
    if (result.modifiedCount) return updated.result;
  }
  throw Object.assign(new Error("Could not update quota"), { status: 503 });
}

module.exports = { changeQuota };
