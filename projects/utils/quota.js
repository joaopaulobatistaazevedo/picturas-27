const axios = require("axios");
const { Agent } = require("node:https");
const { getCallerId } = require("./caller");

const users = axios.create({
  baseURL: "https://users:10001/",
  httpsAgent: new Agent({ rejectUnauthorized: false }),
  timeout: 5000,
});

// Verify the original bearer even when the service is contacted directly.
// The quota credential authenticates projects, never a browser request.
async function requireAccount(req, res, next) {
  const caller = getCallerId(req);
  if (!caller || !/^[a-f0-9]{24}$/i.test(caller) || !req.headers.authorization?.startsWith("Bearer ")) {
    return res.sendStatus(401);
  }
  if (caller !== req.params.user && req.sharedPermission !== "edit") return res.sendStatus(403);
  try {
    const { data } = await users.get("validate/" + caller, {
      headers: { Authorization: req.headers.authorization },
    });
    if (String(data.user?._id) !== caller) return res.sendStatus(401);
    req.account = data.user;
    return next();
  } catch (error) {
    return res.sendStatus(error.response?.status === 401 ? 401 : 503);
  }
}

function quotaHeaders() {
  const token = process.env.INTERNAL_QUOTA_TOKEN;
  if (!token) throw Object.assign(new Error("Quota service is not configured"), { status: 503 });
  return { "X-Internal-Quota-Token": token };
}

async function updateSilenceQuota(analysis, action) {
  if (!analysis.quotaDay) return;
  const url = ["internal/silence-quota", analysis.caller, analysis.quotaDay, analysis.id].join("/");
  await users.put(url, { action, deadline: analysis.deadline }, { headers: quotaHeaders() });
}

async function updateRunQuota(run, action, changes = {}) {
  const url = ["internal/run-quota", run.caller, run.day, run.id].join("/");
  return (await users.put(url, { action, ...changes }, { headers: quotaHeaders() })).data;
}

module.exports = { requireAccount, quotaHeaders, updateSilenceQuota, updateRunQuota };
