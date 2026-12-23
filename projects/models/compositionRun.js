const mongoose = require("mongoose");
const { Schema } = mongoose;
const required = { type: String, required: true };
const terminal = ["succeeded", "failed", "cancelled", "expired"];
const output = new Schema(
  {
    outputId: required,
    kind: { type: String, enum: ["composition", "video", "image", "frames"], required: true },
    sourceIds: [String],
    sourceSnapshots: Array,
    suffixSteps: Array,
    cost: { type: Number, min: 0, required: true },
    state: { type: String, enum: ["pending", "running", ...terminal], default: "pending" },
    resultKey: { type: String, default: null },
    error: { type: Schema.Types.Mixed, default: null },
    quotaSettlement: { type: String, enum: ["pending", "consumed", "released"], default: "pending" },
    step: { type: Number, default: 0 },
    messageId: String,
    artifacts: Array,
    timing: Object,
    progress: { type: Number, default: 0 },
    settling: String,
    cleaned: Boolean,
  },
  { _id: false },
);
const schema = new Schema(
  {
    runId: { ...required, unique: true },
    projectId: required,
    ownerId: required,
    runnerId: required,
    projectVersion: { type: Number, min: 0, required: true },
    planFingerprint: required,
    state: { type: String, enum: ["validating", "reserved", "running", ...terminal], default: "validating" },
    quotaReservation: { type: Object, required: true },
    cancelToken: { type: Number, default: 0 },
    deadline: { type: Date, required: true },
    profile: String,
    discarded: Boolean,
    preview: Boolean,
    baselineToken: Number,
    outputs: {
      type: [output],
      validate(items) {
        return (
          items.length &&
          new Set(items.map((x) => x.outputId)).size === items.length &&
          items.every(
            (x) =>
              x.sourceIds.length &&
              x.sourceIds.length === x.sourceSnapshots.length &&
              (!terminal.includes(this.state) || terminal.includes(x.state)) &&
              (x.state === "succeeded"
                ? x.resultKey && x.quotaSettlement === "consumed"
                : x.quotaSettlement === (terminal.includes(x.state) ? "released" : "pending")),
          )
        );
      },
    },
  },
  { timestamps: true, optimisticConcurrency: true },
);
schema.index({ projectId: 1, runnerId: 1, createdAt: -1 });
schema.index({ "outputs.messageId": 1 });
module.exports = mongoose.model("composition_run", schema);
