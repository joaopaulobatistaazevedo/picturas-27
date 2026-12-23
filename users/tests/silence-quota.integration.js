const assert = require("node:assert/strict");
const https = require("node:https");
const { randomUUID, randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const SilenceQuota = require("../models/silenceQuota");

async function main() {
  const token = process.env.INTERNAL_QUOTA_TOKEN;
  assert.ok(token, "Start users with INTERNAL_QUOTA_TOKEN configured");
  const user = randomBytes(12).toString("hex");
  const day = new Date().toISOString().slice(0, 10);
  const quotaKey = `${user}:${day}`;
  const requestId = () => `silence-analysis-${randomUUID()}`;

  await mongoose.connect("mongodb://users_mongoDB:27019/user");
  try {
    function update(id, action, credential = token, deadline) {
      return new Promise((resolve, reject) => {
        const body = JSON.stringify({ action, ...(deadline ? { deadline } : {}) });
        const request = https.request({
          hostname: "localhost",
          port: 10001,
          path: `/internal/silence-quota/${user}/${day}/${id}`,
          method: "PUT",
          // The integration environment runs with a self-signed certificate.
          rejectUnauthorized: false,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(body),
            ...(credential ? { "X-Internal-Quota-Token": credential } : {}),
          },
        }, (response) => {
          response.resume();
          response.on("end", () => resolve(response.statusCode));
        });
        request.setTimeout(5000, () => request.destroy(new Error("Quota request timed out")));
        request.on("error", reject);
        request.end(body);
      });
    }

    assert.equal(await update(requestId(), "reserve", ""), 401);
    assert.equal(await update(requestId(), "reserve", "invalid"), 403);
    assert.equal(await update(requestId(), "reserve", token,
      new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()), 422);
    const completed = [];
    for (let index = 0; index < 14; index += 1) {
      const id = requestId();
      assert.equal(await update(id, "reserve"), 204);
      assert.equal(await update(id, "complete"), 204);
      completed.push(id);
    }

    const contenders = [requestId(), requestId()];
    const statuses = await Promise.all(contenders.map((id) => update(id, "reserve")));
    assert.deepEqual([...statuses].sort(), [204, 403]);
    const winner = contenders[statuses.indexOf(204)];
    const rejected = contenders[statuses.indexOf(403)];
    assert.equal(await update(winner, "reserve"), 204);
    assert.equal(await update(winner, "release"), 204);
    assert.equal(await update(winner, "release"), 204);
    assert.equal(await update(rejected, "reserve"), 204);
    assert.equal(await update(rejected, "complete"), 204);
    assert.equal(await update(rejected, "complete"), 204);
    assert.equal(await update(completed[0], "release"), 204);
    assert.equal(await update(requestId(), "reserve"), 403);
    // Simulate a reservation whose lease elapsed without waiting 15 minutes.
    await SilenceQuota.updateOne({ _id: quotaKey, "requests.id": completed[0] }, { $set: {
      "requests.$.completed": false,
      "requests.$.expiresAt": new Date(Date.now() - 1000),
    } });
    assert.equal(await update(completed[0], "complete"), 409);
    const replacement = requestId();
    assert.equal(await update(replacement, "reserve"), 204);
    assert.equal(await update(replacement, "complete"), 204);
    assert.equal(await update(replacement, "complete"), 204);
    console.log("Quota auth, concurrency, retries, expiry and settlement passed");
  } finally {
    await SilenceQuota.deleteOne({ _id: quotaKey });
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
