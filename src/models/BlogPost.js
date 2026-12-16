const mongoose = require("mongoose");

const BLOG_TOPIC_IDS = [
  "plant-care",
  "landscape-ideas",
  "irrigation",
  "seasonal",
  "maintenance",
  "builders",
];

const BLOG_STATUSES = ["published", "draft"];

const blogPostSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      lowercase: true,
      maxlength: 160,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      default: "Landscape Ideas",
    },
    topicId: {
      type: String,
      enum: BLOG_TOPIC_IDS,
      default: "landscape-ideas",
      index: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    body: {
      type: [String],
      default: [],
    },
    image: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
      default: "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356191/malibaba/images/services/garden-installation/hero-garden.jpg",
    },
    alt: {
      type: String,
      trim: true,
      maxlength: 250,
      default: "",
    },
    readTime: {
      type: String,
      trim: true,
      maxlength: 40,
      default: "5 min read",
    },
    publishedAtLabel: {
      type: String,
      trim: true,
      maxlength: 40,
      default: "",
    },
    featured: {
      type: Boolean,
      default: false,
      index: true,
    },
    isPopular: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: BLOG_STATUSES,
      default: "published",
      index: true,
    },
    readCount: {
      type: Number,
      default: 0,
      min: 0,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

blogPostSchema.index({ status: 1, featured: -1, createdAt: -1 });
blogPostSchema.index({ status: 1, readCount: -1 });

const BlogPost =
  mongoose.models.BlogPost || mongoose.model("BlogPost", blogPostSchema);

module.exports = {
  BlogPost,
  BLOG_TOPIC_IDS,
  BLOG_STATUSES,
};
