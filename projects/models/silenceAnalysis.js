const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  _id: String,
  owner: { type: String, required: true },
  project: { type: String, required: true },
  video: { type: String, required: true },
  caller: { type: String, required: true },
  sourceKey: { type: String, required: true },
  sourceHash: String,
  options: mongoose.Schema.Types.Mixed,
  requestVersion: Number,
  quotaSettled: Boolean,
  cleaned: Boolean,
  metrics: { queueTime: Number, processingTime: Number },
  prefix: { type: String, required: true },
  directory: { type: String, required: true },
  status: { type: String, required: true },
  deadline: { type: Date, required: true },
  quotaDay: String,
  result: mongoose.Schema.Types.Mixed,
  error: String,
}, { timestamps: true });

schema.index({ status: 1, deadline: 1 });

module.exports = mongoose.model("silenceAnalysis", schema);
