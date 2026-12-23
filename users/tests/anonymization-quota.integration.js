const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const User = require("../models/user");
const { changeQuota } = require("../controllers/runQuota");

async function main() {
  await mongoose.connect("mongodb://users_mongoDB:27019/user");
  const user = new mongoose.Types.ObjectId();
  try {
    await User.collection.insertOne({ _id: user, type: "free", operations: [] });
    const day = new Date().toISOString().slice(0, 10);
    const deadline = new Date(Date.now() + 120_000);
    const make = id => ({ id, day, deadline, action: "reserve",
      units: [{ source: "video-a", cost: 3 }, { source: "video-b", cost: 2 }] });
    const outcomes = await Promise.allSettled(["a", "b"].map(id => changeQuota(user, make(id), 5)));
    const winner = outcomes.find(item => item.status === "fulfilled")?.value;
    assert.ok(winner);
    assert.deepEqual(outcomes.filter(item => item.status === "rejected").map(item => item.reason.status), [403]);
    await changeQuota(user, make(winner.id), 5);
    const release = { id: winner.id, day, action: "settle", source: "video-a", used: 0 };
    await Promise.all([changeQuota(user, release, 5), changeQuota(user, release, 5)]);
    await assert.rejects(() => changeQuota(user, { ...release, used: 3 }, 5), { status: 409 });

    await changeQuota(user, { day, action: "legacy", cost: 3 }, 5);
    await changeQuota(user, { day, action: "refund", cost: 5 }, 5);
    const current = await User.findById(user).lean();
    assert.equal(current.operations[0].processed, 2);
    console.log("Quota concurrency, replay, release and shared daily counter passed");
  } finally {
    await User.deleteOne({ _id: user });
    await mongoose.disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
