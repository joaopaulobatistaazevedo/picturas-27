const { test } = require("node:test");
const assert = require("node:assert/strict");
const { updateQuota } = require("../utils/runQuota");

const now = new Date("2026-04-04T12:00:00Z");
const reserve = { day: "2026-04-04", id: "run", action: "reserve",
  deadline: new Date(+now + 90_000), units: [{ source: "a", cost: 3 }, { source: "b", cost: 2 }] };

const account = { type: "free", operations: [], runReservations: [] };
const persist = (current, update) =>
  update.operations ? { ...current, operations: update.operations, runReservations: update.reservations } : current;

test("reserves the whole batch and charges settlement once per output", () => {
  let state = persist(account, updateQuota(account, reserve, now, 5));
  assert.equal(state.operations[0].processed, 5);
  assert.equal(updateQuota(state, reserve, now, 5).operations, undefined);
  assert.throws(() => updateQuota(state, { ...reserve, id: "another" }, now, 5), { status: 403 });
  const result = { ...reserve, action: "settle", source: "a", used: 2 };
  state = persist(state, updateQuota(state, result, now, 5));
  assert.equal(state.operations[0].processed, 4);
  assert.equal(updateQuota(state, result, now, 5).operations, undefined);
  assert.throws(() => updateQuota(state, { ...result, used: 0 }, now, 5), { status: 409 });
});

test("cancelled or expired results release quota once and reject late success", () => {
  const started = persist(account, updateQuota(account, reserve, now, 5));
  const later = new Date(+reserve.deadline + 1);
  const settle = { ...reserve, action: "settle", source: "a", used: 0 };
  assert.throws(() => updateQuota(started, { ...settle, used: 3 }, later, 5), { status: 409 });
  const state = persist(started, updateQuota(started, settle, later, 5));
  assert.equal(state.operations[0].processed, 2);
  assert.equal(updateQuota(state, settle, later, 5).operations, undefined);
  assert.throws(() => updateQuota(state, { ...settle, used: 3 }, later, 5), { status: 409 });
});

test("video quota shares the daily counter and premium has no cap", () => {
  const legacy = { ...reserve, action: "legacy", cost: 1 };
  const existing = persist(account, updateQuota(account, legacy, now, 5));
  assert.throws(() => updateQuota(existing, reserve, now, 5), { status: 403 });
  assert.equal(updateQuota({ ...account, type: "premium" }, reserve, now, 5).operations.length, 0);
  assert.throws(() => updateQuota({ ...account, type: "anonymous" }, reserve, now, 5), { status: 403 });
});
