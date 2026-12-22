const test = require("node:test");
const assert = require("node:assert/strict");
const { requireInternalToken } = require("../auth/internal");

test("quota authentication rejects absent and invalid credentials", () => {
  const prior = process.env.INTERNAL_QUOTA_TOKEN;
  process.env.INTERNAL_QUOTA_TOKEN = "test-only-quota-token";
  try {
    for (const [credential, status] of [[undefined, 401], ["invalid", 403], ["test-only-quota-tokeN", 403]]) {
      requireInternalToken(
        { get: () => credential },
        { sendStatus: (actual) => assert.equal(actual, status) },
        () => assert.fail("Invalid credential was accepted"),
      );
    }
    let accepted = false;
    requireInternalToken(
      { get: () => process.env.INTERNAL_QUOTA_TOKEN },
      { sendStatus: () => assert.fail("Valid credential was rejected") },
      () => { accepted = true; },
    );
    assert.equal(accepted, true);
  } finally {
    if (prior === undefined) delete process.env.INTERNAL_QUOTA_TOKEN;
    else process.env.INTERNAL_QUOTA_TOKEN = prior;
  }
});
