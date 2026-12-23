const mongoose = require("mongoose");

const anonymizationRunSchema = new mongoose.Schema({
  runId: { type: String, required: true },
  caller: { type: mongoose.Schema.Types.ObjectId, required: true },
  owner: { type: mongoose.Schema.Types.ObjectId },
  mode: { type: String, enum: ["preview", "render"], default: "render" },
  batchId: { type: String, index: true },
  baselineToken: Number,
  video: Boolean,
  tools: Array,
  cost: Number,
  step: { type: Number, default: 0 },
  startedAt: Date,
  stageFinishedAt: Date,
  messageId: { type: String, index: true },
  artifacts: Array,
  finalCost: Number,
  terminalStatus: String,
  quotaSettled: { type: Boolean, default: false },
  project: { type: mongoose.Schema.Types.ObjectId, required: true },
  sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
  sourceKey: { type: String, required: true },
  sourceHash: { type: String, required: true },
  prefixFingerprint: { type: String, required: true },
  optionsFingerprint: { type: String, required: true },
  projectVersion: { type: Number, min: 0, required: true },
  quotaReservation: { type: String, default: null },
  status: { type: String, enum: ["validated", "reserved", "queued", "processing", "uploading", "review", "settling", "succeeded", "no-targets", "failed", "cancelled", "expired"], required: true, default: "validated" },
  deadline: { type: Date, required: true },
  progress: { type: mongoose.Schema.Types.Mixed, default: 0 },
  warningSentAt: { type: Date, default: null },
  outputReference: { type: String, default: null },
  metadata: { type: mongoose.Schema.Types.Mixed, default: null },
  error: { type: String, default: null },
  cleanupState: { type: String, enum: ["pending", "complete", "not_required"], default: "pending" },
}, { timestamps: true });

anonymizationRunSchema.index({ caller: 1, runId: 1 }, { unique: true });
anonymizationRunSchema.index({ runId: 1, mode: 1, status: 1 });
anonymizationRunSchema.index({ mode: 1, cleanupState: 1, deadline: 1 });
module.exports = mongoose.model("anonymization_run", anonymizationRunSchema);
