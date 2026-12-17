const express = require("express");
const mongoose = require("mongoose");
const rateLimit = require("express-rate-limit");
const { Review, REVIEW_STATUSES } = require("../models/Review");
const { requireAdmin } = require("../middleware/auth");
const { requireDbConnected } = require("../middleware/requireDb");

const reviewCopyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many copy requests. Please wait a moment." },
});

function cleanStr(val, max = 500) {
  if (typeof val !== "string") return "";
  return val.replace(/\s+/g, " ").trim().slice(0, max);
}

function normalizeReviewKey(text) {
  return cleanStr(String(text || ""), 2000).toLowerCase();
}

function validateBulkReviewsPayload(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.reviews)) {
    return { error: "Please provide a reviews array to upload." };
  }

  if (body.reviews.length === 0) {
    return { error: "No review rows found in the uploaded file." };
  }

  if (body.reviews.length > 1000) {
    return { error: "Maximum 1,000 reviews allowed per Excel upload." };
  }

  const batchName = cleanStr(String(body.batchName || ""), 160);
  const seen = new Set();
  const data = [];
  let skippedEmpty = 0;
  let skippedDuplicatesInFile = 0;

  for (const raw of body.reviews) {
    const item =
      typeof raw === "string"
        ? { text: raw }
        : raw && typeof raw === "object"
        ? raw
        : null;

    const text = item ? cleanStr(String(item.text || ""), 2000) : "";
    if (text.length < 5) {
      skippedEmpty += 1;
      continue;
    }

    const dedupeKey = normalizeReviewKey(text);
    if (seen.has(dedupeKey)) {
      skippedDuplicatesInFile += 1;
      continue;
    }
    seen.add(dedupeKey);

    data.push({
      text,
      normalizedText: dedupeKey,
      category: cleanStr(String(item.category || ""), 80) || "General",
      tag: cleanStr(String(item.tag || ""), 80),
      batchName,
      status: "pending",
      copiedAt: null,
    });
  }

  if (data.length === 0) {
    return {
      error:
        "No valid reviews found (each review needs at least 5 characters).",
    };
  }

  return {
    data,
    skippedEmpty,
    skippedDuplicatesInFile,
  };
}

// --- PUBLIC ROUTES ---
const publicReviewsRouter = express.Router();

// GET /api/reviews/next — fetch a random pending review, excluding seen/current IDs when shuffling
publicReviewsRouter.get("/next", requireDbConnected, async (req, res, next) => {
  try {
    const rawExclude = cleanStr(String(req.query.exclude || ""), 1500);
    const excludeIds = rawExclude
      .split(",")
      .map((s) => s.trim())
      .filter((s) => mongoose.isValidObjectId(s))
      .slice(-50)
      .map((s) => new mongoose.Types.ObjectId(s));

    const projection = {
      _id: 1,
      text: 1,
      category: 1,
      tag: 1,
      status: 1,
      createdAt: 1,
    };

    const matchWithExclusions =
      excludeIds.length > 0
        ? { status: "pending", _id: { $nin: excludeIds } }
        : { status: "pending" };

    let [review] = await Review.aggregate([
      { $match: matchWithExclusions },
      { $sample: { size: 1 } },
      { $project: projection },
    ]);

    // If all pending reviews were cycled through in excludeIds, allow any except the most recent one
    if (!review && excludeIds.length > 1) {
      const latestExcluded = excludeIds[excludeIds.length - 1];
      [review] = await Review.aggregate([
        { $match: { status: "pending", _id: { $ne: latestExcluded } } },
        { $sample: { size: 1 } },
        { $project: projection },
      ]);
    }

    // Final fallback if only 1 pending review remains
    if (!review && excludeIds.length > 0) {
      [review] = await Review.aggregate([
        { $match: { status: "pending" } },
        { $sample: { size: 1 } },
        { $project: projection },
      ]);
    }

    const remainingCount = await Review.countDocuments({ status: "pending" });

    return res.json({ review: review || null, remainingCount });
  } catch (err) {
    return next(err);
  }
});

// POST /api/reviews/:id/copy — atomically marks review as uploaded once user copies it
publicReviewsRouter.post(
  "/:id/copy",
  reviewCopyLimiter,
  requireDbConnected,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ error: "Invalid review ID." });
      }

      const claimed = await Review.findOneAndUpdate(
        { _id: id, status: "pending" },
        { $set: { status: "uploaded", copiedAt: new Date() } },
        { new: true }
      ).lean();

      if (claimed) {
        return res.json({ review: claimed, alreadyUploaded: false });
      }

      const existing = await Review.findById(id).lean();
      if (!existing) {
        return res.status(404).json({ error: "Review not found." });
      }

      return res.json({ review: existing, alreadyUploaded: true });
    } catch (err) {
      return next(err);
    }
  }
);

// --- ADMIN ROUTES ---
const adminReviewsRouter = express.Router();
adminReviewsRouter.use(requireAdmin, requireDbConnected);

// GET /api/admin/reviews?status=&search=&page=&limit=
adminReviewsRouter.get("/", async (req, res, next) => {
  try {
    const status = cleanStr(String(req.query.status || ""), 20);
    const search = cleanStr(String(req.query.search || ""), 120);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);

    const filter = {};
    if (status && REVIEW_STATUSES.includes(status)) {
      filter.status = status;
    }
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { text: { $regex: escaped, $options: "i" } },
        { category: { $regex: escaped, $options: "i" } },
        { tag: { $regex: escaped, $options: "i" } },
        { batchName: { $regex: escaped, $options: "i" } },
      ];
    }

    const [reviews, filteredTotal, totalAll, pendingCount, uploadedCount] =
      await Promise.all([
        Review.find(filter)
          .sort({ status: 1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Review.countDocuments(filter),
        Review.countDocuments({}),
        Review.countDocuments({ status: "pending" }),
        Review.countDocuments({ status: "uploaded" }),
      ]);

    return res.json({
      reviews,
      total: filteredTotal,
      page,
      totalPages: Math.max(Math.ceil(filteredTotal / limit), 1),
      stats: {
        totalAll,
        pendingCount,
        uploadedCount,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/reviews/bulk — save parsed Excel reviews to MongoDB (never inserts duplicates)
adminReviewsRouter.post("/bulk", async (req, res, next) => {
  try {
    const parsed = validateBulkReviewsPayload(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const existingDocs = await Review.find({}, { text: 1, normalizedText: 1 }).lean();
    const existingSet = new Set(
      existingDocs.map((d) => normalizeReviewKey(d.normalizedText || d.text))
    );

    let skippedExistingCount = 0;
    const itemsToInsert = parsed.data.filter((item) => {
      if (existingSet.has(item.normalizedText)) {
        skippedExistingCount += 1;
        return false;
      }
      existingSet.add(item.normalizedText);
      return true;
    });

    if (itemsToInsert.length === 0) {
      return res.status(200).json({
        insertedCount: 0,
        skippedDuplicatesCount:
          parsed.skippedDuplicatesInFile + skippedExistingCount,
        skippedEmpty: parsed.skippedEmpty,
        message: "All uploaded reviews already exist in the database.",
      });
    }

    let insertedCount = 0;
    let raceDupes = 0;
    try {
      const inserted = await Review.insertMany(itemsToInsert, { ordered: false });
      insertedCount = inserted.length;
    } catch (insertErr) {
      // Handle Mongo bulk write partial E11000 duplicates cleanly if concurrent uploads ran
      if (insertErr && (insertErr.code === 11000 || Array.isArray(insertErr.writeErrors))) {
        insertedCount = insertErr.insertedDocs ? insertErr.insertedDocs.length : 0;
        raceDupes = itemsToInsert.length - insertedCount;
      } else {
        throw insertErr;
      }
    }

    return res.status(201).json({
      insertedCount,
      skippedDuplicatesCount:
        parsed.skippedDuplicatesInFile + skippedExistingCount + raceDupes,
      skippedEmpty: parsed.skippedEmpty,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/reviews/bulk-action
adminReviewsRouter.post("/bulk-action", async (req, res, next) => {
  try {
    const action = cleanStr(String(req.body?.action || ""), 40);
    if (action === "delete_uploaded") {
      const result = await Review.deleteMany({ status: "uploaded" });
      return res.json({ deletedCount: result.deletedCount || 0 });
    }
    if (action === "reset_all_pending") {
      const result = await Review.updateMany(
        { status: "uploaded" },
        { $set: { status: "pending", copiedAt: null } }
      );
      return res.json({ modifiedCount: result.modifiedCount || 0 });
    }
    return res.status(400).json({ error: "Unsupported bulk action." });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/admin/reviews/:id — edit review text or status
adminReviewsRouter.patch("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid review ID." });
    }

    const update = {};
    if (req.body?.text !== undefined) {
      const text = cleanStr(String(req.body.text), 2000);
      if (text.length < 5) {
        return res
          .status(400)
          .json({ error: "Review text must be at least 5 characters." });
      }
      const normalized = normalizeReviewKey(text);
      const duplicate = await Review.findOne({
        _id: { $ne: id },
        $or: [{ normalizedText: normalized }, { text }],
      }).lean();
      if (duplicate) {
        return res.status(409).json({ error: "This review already exists." });
      }
      update.text = text;
      update.normalizedText = normalized;
    }
    if (req.body?.category !== undefined) {
      update.category = cleanStr(String(req.body.category), 80) || "General";
    }
    if (req.body?.tag !== undefined) {
      update.tag = cleanStr(String(req.body.tag), 80);
    }
    if (req.body?.status !== undefined) {
      const nextStatus = cleanStr(String(req.body.status), 20);
      if (!REVIEW_STATUSES.includes(nextStatus)) {
        return res.status(400).json({ error: "Invalid review status." });
      }
      update.status = nextStatus;
      update.copiedAt = nextStatus === "uploaded" ? new Date() : null;
    }

    const updated = await Review.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ error: "Review not found." });
    }

    return res.json({ review: updated });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/admin/reviews/:id
adminReviewsRouter.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid review ID." });
    }

    const deleted = await Review.findByIdAndDelete(id).lean();
    if (!deleted) {
      return res.status(404).json({ error: "Review not found." });
    }

    return res.json({ deletedId: id });
  } catch (err) {
    return next(err);
  }
});

module.exports = {
  publicReviewsRouter,
  adminReviewsRouter,
  validateBulkReviewsPayload,
};
