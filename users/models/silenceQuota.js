const mongoose = require("mongoose");

const request = new mongoose.Schema({
  id: String,
  expiresAt: Date,
  completed: Boolean,
}, { _id: false });

module.exports = mongoose.model("silenceQuota", new mongoose.Schema({
  _id: String,
  requests: { type: [request], default: [] },
}));
