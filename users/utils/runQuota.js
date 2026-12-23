const { isDeepStrictEqual } = require("node:util");

function error(status, message) {
  return Object.assign(new Error(message), { status });
}

function updateQuota(account, request, now, limit) {
  const { day, id, action } = request;
  const today = now.toISOString().slice(0, 10);
  const [year, month, date] = day.split("-").map(Number);
  const quotaDate = new Date(year, month - 1, date);
  const operations = (account.operations || []).filter(entry => +entry.day !== +quotaDate);
  const used = Math.max(0, (account.operations || []).find(entry => +entry.day === +quotaDate)?.processed ?? 0);
  const reservations = [...(account.runReservations || [])];
  const index = reservations.findIndex(entry => entry.id === id);
  const previous = reservations[index];
  let change = 0;
  let result = null;

  if (action === "legacy" || action === "refund") {
    if (action === "refund" && account.type === "premium") return { result: null };
    const held = reservations.filter(entry => entry.day === day && entry.charged)
      .reduce((sum, entry) => sum + entry.units.reduce((total, unit) => total + (unit.used ?? unit.cost), 0), 0);
    change = action === "refund" ? -Math.min(Math.max(0, used - held), request.cost) : request.cost;
    if (action === "legacy" && change > 0 && (account.type === "anonymous"
      || (account.type === "free" && used + change > limit))) throw error(403, "Daily limit reached");
  } else if (action === "reserve") {
    if (previous) {
      const expected = previous.units.map(({ source, cost }) => ({ source, cost }));
      if (previous.day !== day || +previous.deadline !== +request.deadline
        || !isDeepStrictEqual(expected, request.units)) throw error(409, "Reservation changed");
      return { result: previous };
    }
    if (!["free", "premium"].includes(account.type)) throw error(403, "Video editing requires an account");
    if (day !== today || request.deadline <= now) throw error(409, "Reservation expired");
    const charged = account.type === "free";
    const cost = request.units.reduce((sum, unit) => sum + unit.cost, 0);
    if (charged && used + cost > limit) throw error(403, "Daily limit reached");
    change = charged ? cost : 0;
    result = { id, day, charged, deadline: request.deadline,
      units: request.units.map(unit => ({ ...unit, used: null })) };
    reservations.push(result);
  } else {
    if (!previous || previous.day !== day) throw error(404, "Reservation not found");
    const unit = previous.units.find(item => item.source === request.source);
    if (!unit) throw error(404, "Result not found");
    if (unit.used != null) {
      if (unit.used !== request.used) throw error(409, "Result already settled");
      return { result: previous };
    }
    if (request.used > unit.cost) throw error(422, "Invalid final cost");
    if (now >= previous.deadline && request.used > 0) throw error(409, "Reservation expired");
    change = previous.charged ? request.used - unit.cost : 0;
    result = { ...previous, units: previous.units.map(item => item === unit ? { ...item, used: request.used } : item) };
    reservations[index] = result;
  }

  if (used + change > 0) operations.push({ day: quotaDate, processed: used + change });
  return { operations, reservations, result };
}

module.exports = { updateQuota };
