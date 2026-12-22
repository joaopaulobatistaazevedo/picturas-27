const { timingSafeEqual } = require("node:crypto");

function requireInternalToken(req, res, next) {
  const expected = process.env.INTERNAL_QUOTA_TOKEN;
  const supplied = req.get("X-Internal-Quota-Token");
  if (!expected) return res.sendStatus(503);
  if (!supplied) return res.sendStatus(401);
  const actualBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) {
    return res.sendStatus(403);
  }
  return next();
}

module.exports = { requireInternalToken };
