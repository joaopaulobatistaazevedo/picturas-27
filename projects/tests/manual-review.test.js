const { test } = require("node:test");
const assert = require("node:assert/strict");
const { reviewMasks } = require("../utils/manualReview");

test("review regions must be bounded and timed, empty list removes manual masks", () => {
  assert.deepEqual(reviewMasks([], 2), []);
  assert.deepEqual(reviewMasks([[0, 0, 1, 1, 0, 2]], 2), [[0, 0, 1, 1, 0, 2]]);
  for (const masks of [
    null,
    [[0, 0, 1, 1, 0, 3]],
    [[0.1, 0, 1, 1, 0, 1]],
    [[0, 0, 1, 1, 1, 1]],
    [[0, 0, 1, 1, 0, "1"]],
    Array(101).fill([0, 0, 1, 1, 0, 1]),
  ])
    assert.throws(() => reviewMasks(masks, 2), { status: 422 });
});
