const mongoose = require("mongoose");

const REVIEW_STATUSES = ["pending", "uploaded"];

const reviewSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    normalizedText: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 2000,
      unique: true,
      sparse: true,
    },
    category: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "General",
    },
    tag: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    batchName: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
    },
    status: {
      type: String,
      enum: REVIEW_STATUSES,
      default: "pending",
      index: true,
    },
    copiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

reviewSchema.index({ status: 1, createdAt: 1 });

const Review =
  mongoose.models.Review || mongoose.model("Review", reviewSchema);

module.exports = {
  Review,
  REVIEW_STATUSES,
};
