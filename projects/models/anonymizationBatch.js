const mongoose = require("mongoose");

const batch = new mongoose.Schema({
  _id: String,
  owner: { type: mongoose.Schema.Types.ObjectId, required: true },
  caller: { type: mongoose.Schema.Types.ObjectId, required: true },
  project: { type: mongoose.Schema.Types.ObjectId, required: true },
  requestId: { type: String, required: true },
  confirmation: { type: String, required: true },
  day: { type: String, required: true },
  deadline: { type: Date, required: true },
  status: { type: String, enum: ["preparing", "reserving", "reserved", "failed", "cancelled"], default: "preparing" },
  units: { type: Array, required: true },
  finalizedAt: Date,
}, { timestamps: true });

batch.index({ caller: 1, project: 1, requestId: 1 }, { unique: true });
batch.index({ status: 1, deadline: 1 });
module.exports = mongoose.model("anonymization_batch", batch);
