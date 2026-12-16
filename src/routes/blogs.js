const express = require("express");
const mongoose = require("mongoose");
const rateLimit = require("express-rate-limit");
const { BlogPost, BLOG_TOPIC_IDS, BLOG_STATUSES } = require("../models/BlogPost");
const { requireAdmin } = require("../middleware/auth");
const { requireDbConnected } = require("../middleware/requireDb");

const readPingLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many read requests." },
});

function cleanStr(val, max = 500) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, max);
}

function slugifyTitle(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 120);
}

function parseBodyParagraphs(raw) {
  if (Array.isArray(raw)) {
    return raw.map((p) => cleanStr(String(p || ""), 3000)).filter(Boolean).slice(0, 40);
  }
  if (typeof raw === "string") {
    return raw
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.trim().slice(0, 3000))
      .filter(Boolean)
      .slice(0, 40);
  }
  return [];
}

function formatTodayLabel() {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    }).format(new Date());
  } catch {
    return "Dec 2026";
  }
}

function validateBlogPayload(body, isUpdate = false) {
  if (!body || typeof body !== "object") {
    return { error: "Invalid blog payload." };
  }

  const out = {};

  if (!isUpdate || body.title !== undefined) {
    const title = cleanStr(body.title, 200);
    if (!title) return { error: "Blog title is required." };
    out.title = title;
  }

  if (!isUpdate || body.slug !== undefined) {
    const rawSlug = cleanStr(body.slug, 160) || slugifyTitle(out.title || body.title || "");
    const normalizedSlug = slugifyTitle(rawSlug);
    if (!normalizedSlug) return { error: "A valid URL slug or title is required." };
    out.slug = normalizedSlug;
  }

  if (!isUpdate || body.category !== undefined) {
    const category = cleanStr(body.category, 80) || "Landscape Ideas";
    out.category = category;
  }

  if (!isUpdate || body.topicId !== undefined) {
    const topicId = cleanStr(body.topicId, 40) || "landscape-ideas";
    if (!BLOG_TOPIC_IDS.includes(topicId)) {
      return { error: "Unsupported blog topic selected." };
    }
    out.topicId = topicId;
  }

  if (!isUpdate || body.summary !== undefined) {
    const summary = cleanStr(body.summary, 600);
    if (!summary) return { error: "Blog summary is required." };
    out.summary = summary;
  }

  if (!isUpdate || body.body !== undefined) {
    const paragraphs = parseBodyParagraphs(body.body);
    if (!isUpdate && paragraphs.length === 0) {
      return { error: "Article body needs at least one paragraph." };
    }
    if (body.body !== undefined) {
      if (paragraphs.length === 0) {
        return { error: "Article body needs at least one paragraph." };
      }
      out.body = paragraphs;
    }
  }

  if (!isUpdate || body.image !== undefined) {
    const img =
      cleanStr(body.image, 500) ||
      "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356191/malibaba/images/services/garden-installation/hero-garden.jpg";
    if (!img.startsWith("/") && !/^https?:\/\//i.test(img)) {
      return { error: "Image path must start with / or https://." };
    }
    out.image = img;
  }

  if (body.alt !== undefined) {
    out.alt = cleanStr(body.alt, 250);
  } else if (!isUpdate && out.title) {
    out.alt = out.title;
  }

  if (!isUpdate || body.readTime !== undefined) {
    out.readTime = cleanStr(body.readTime, 40) || "5 min read";
  }

  if (body.publishedAtLabel !== undefined) {
    out.publishedAtLabel = cleanStr(body.publishedAtLabel, 40) || formatTodayLabel();
  } else if (!isUpdate) {
    out.publishedAtLabel = formatTodayLabel();
  }

  if (body.featured !== undefined) {
    out.featured = Boolean(body.featured);
  }

  if (body.isPopular !== undefined) {
    out.isPopular = Boolean(body.isPopular);
  }

  if (!isUpdate || body.status !== undefined) {
    const status = cleanStr(body.status, 20) || "published";
    if (!BLOG_STATUSES.includes(status)) {
      return { error: "Status must be published or draft." };
    }
    out.status = status;
  }

  return { data: out };
}

// --- PUBLIC ROUTES ---
const publicBlogsRouter = express.Router();

// GET /api/blogs?topic=&search=
publicBlogsRouter.get("/", requireDbConnected, async (req, res, next) => {
  try {
    const filter = { status: "published" };
    const topic = cleanStr(String(req.query.topic || ""), 40);
    if (topic && topic !== "all" && BLOG_TOPIC_IDS.includes(topic)) {
      filter.topicId = topic;
    }

    const blogs = await BlogPost.find(filter)
      .sort({ featured: -1, createdAt: -1 })
      .lean();

    return res.json({ blogs });
  } catch (err) {
    return next(err);
  }
});

// POST /api/blogs/:slug/read — increments real read counter when user opens article
publicBlogsRouter.post("/:slug/read", readPingLimiter, requireDbConnected, async (req, res, next) => {
  try {
    const slug = slugifyTitle(req.params.slug);
    if (!slug) {
      return res.status(400).json({ error: "Invalid blog slug." });
    }

    const updated = await BlogPost.findOneAndUpdate(
      { slug, status: "published" },
      { $inc: { readCount: 1 } },
      { new: true, projection: { slug: 1, readCount: 1 } }
    ).lean();

    if (!updated) {
      return res.status(404).json({ error: "Published blog post not found." });
    }

    return res.json({ slug: updated.slug, readCount: updated.readCount });
  } catch (err) {
    return next(err);
  }
});

// --- ADMIN ROUTES ---
const adminBlogsRouter = express.Router();
adminBlogsRouter.use(requireAdmin, requireDbConnected);

// GET /api/admin/blogs
adminBlogsRouter.get("/", async (_req, res, next) => {
  try {
    const blogs = await BlogPost.find({})
      .sort({ featured: -1, createdAt: -1 })
      .lean();

    const totalReads = blogs.reduce((sum, item) => sum + (item.readCount || 0), 0);
    const publishedCount = blogs.filter((item) => item.status === "published").length;
    const draftCount = blogs.length - publishedCount;

    return res.json({
      blogs,
      stats: {
        totalBlogs: blogs.length,
        publishedCount,
        draftCount,
        totalReads,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/blogs
adminBlogsRouter.post("/", async (req, res, next) => {
  try {
    const parsed = validateBlogPayload(req.body, false);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    // Ensure unique slug if duplicate title created
    const existingSlug = await BlogPost.findOne({ slug: parsed.data.slug }).lean();
    if (existingSlug) {
      parsed.data.slug = `${parsed.data.slug}-${Date.now().toString().slice(-4)}`;
    }

    if (parsed.data.featured) {
      await BlogPost.updateMany({ featured: true }, { $set: { featured: false } });
    }

    const created = await BlogPost.create(parsed.data);
    return res.status(201).json({ blog: created });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/admin/blogs/:id
adminBlogsRouter.patch("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid blog ID." });
    }

    const parsed = validateBlogPayload(req.body, true);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    if (parsed.data.slug) {
      const conflict = await BlogPost.findOne({
        slug: parsed.data.slug,
        _id: { $ne: id },
      }).lean();
      if (conflict) {
        return res.status(400).json({ error: "Another blog already uses that slug." });
      }
    }

    if (parsed.data.featured) {
      await BlogPost.updateMany(
        { _id: { $ne: id }, featured: true },
        { $set: { featured: false } }
      );
    }

    const updated = await BlogPost.findByIdAndUpdate(
      id,
      { $set: parsed.data },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ error: "Blog post not found." });
    }

    return res.json({ blog: updated });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/admin/blogs/:id
adminBlogsRouter.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid blog ID." });
    }

    const deleted = await BlogPost.findByIdAndDelete(id).lean();
    if (!deleted) {
      return res.status(404).json({ error: "Blog post not found." });
    }

    return res.json({ success: true, id });
  } catch (err) {
    return next(err);
  }
});

module.exports = {
  publicBlogsRouter,
  adminBlogsRouter,
  validateBlogPayload,
};
