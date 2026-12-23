const crypto = require("crypto");

const CLASSES = new Set(["faces", "plates"]);
const METHODS = new Set(["mosaic", "gaussian"]);
const INTENSITIES = new Set(["low", "medium", "high"]);

function invalid() {
  throw Object.assign(new Error("Invalid video anonymization options"), { status: 422 });
}

function normalizeAnonymizationParams(input) {
  if (!input || Array.isArray(input) || typeof input !== "object") invalid();
  const allowed = new Set(["classes", "method", "intensity"]);
  if (Object.keys(input).some((key) => !allowed.has(key))) invalid();
  if (!Array.isArray(input.classes) || input.classes.length < 1
      || input.classes.some((value) => typeof value !== "string" || !CLASSES.has(value))) invalid();
  const classes = [...new Set(input.classes)].sort();
  if (classes.length !== input.classes.length) invalid();
  if (!METHODS.has(input.method) || !INTENSITIES.has(input.intensity)) invalid();
  return { classes, method: input.method, intensity: input.intensity };
}

function normalizeAnonymizationTool(tool) {
  if (!tool || tool.procedure !== "anonymize_video") invalid();
  if (!Number.isSafeInteger(tool.position) || tool.position < 0) invalid();
  return { ...tool, params: normalizeAnonymizationParams(tool.params) };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function fingerprint(value) {
  return crypto.createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

function anonymizationFingerprints({ sourceKey, sourceHash, sourceId, tools, position, options }) {
  if (typeof sourceKey !== "string" || !sourceKey || typeof sourceHash !== "string" || !sourceHash) invalid();
  if (!Array.isArray(tools) || !Number.isSafeInteger(position)) invalid();
  const ordered = [...tools].sort((a, b) => a.position - b.position);
  const anonymize = ordered.find((tool) => tool.procedure === "anonymize_video" && tool.position === position);
  if (!anonymize) invalid();
  const { videoPipeline } = require("./video");
  const prefix = videoPipeline({ tools: ordered.filter((tool) => tool.position < position) }, sourceId);
  return {
    sourceKey,
    sourceHash,
    prefixFingerprint: fingerprint(prefix),
    optionsFingerprint: fingerprint(normalizeAnonymizationParams(options)),
  };
}

module.exports = { normalizeAnonymizationParams, normalizeAnonymizationTool, fingerprint, anonymizationFingerprints };
