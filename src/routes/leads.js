const express = require("express");
const mongoose = require("mongoose");
const rateLimit = require("express-rate-limit");
const { Lead, FORM_TYPES, LEAD_STATUSES } = require("../models/Lead");
const { validateAndNormalizeLead } = require("../utils/validateLead");
const { hashIp } = require("../utils/auth");
const { requireAdmin } = require("../middleware/auth");
const { requireDbConnected } = require("../middleware/requireDb");

const publicLeadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many submissions from this IP. Please try again later." },
});

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const publicRouter = express.Router();

// Public Lead Submission Endpoint (used by all 7 frontend forms)
publicRouter.post("/", publicLeadLimiter, requireDbConnected, async (req, res, next) => {
  try {
    const result = validateAndNormalizeLead(req.body);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }

    const doc = new Lead({
      ...result.data,
      ipHash: hashIp(req.ip),
      userAgent: typeof req.headers["user-agent"] === "string"
        ? req.headers["user-agent"].slice(0, 300)
        : "",
    });

    await doc.save();

    return res.status(201).json({
      success: true,
      lead: {
        id: doc._id,
        referenceCode: doc.referenceCode,
        formType: doc.formType,
        sourcePage: doc.sourcePage,
        status: doc.status,
        createdAt: doc.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
});

const adminLeadsRouter = express.Router();
adminLeadsRouter.use(requireAdmin, requireDbConnected);

// GET /api/admin/leads?formType=&status=&search=&page=1&limit=25
adminLeadsRouter.get("/", async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(String(req.query.limit || "25"), 10) || 25)
    );
    const skip = (page - 1) * limit;

    const filter = {};
    const formType = String(req.query.formType || "").trim();
    const status = String(req.query.status || "").trim();
    const sourcePage = String(req.query.sourcePage || "").trim().slice(0, 200);
    const search = String(req.query.search || "").trim().slice(0, 100);

    if (formType && formType !== "all" && FORM_TYPES.includes(formType)) {
      filter.formType = formType;
    }

    if (status && status !== "all" && LEAD_STATUSES.includes(status)) {
      filter.status = status;
    }

    if (sourcePage && sourcePage !== "all") {
      filter.sourcePage = sourcePage;
    }

    if (search) {
      const safePattern = new RegExp(escapeRegex(search), "i");
      filter.$or = [
        { name: safePattern },
        { phone: safePattern },
        { email: safePattern },
        { referenceCode: safePattern },
        { sourcePage: safePattern },
        { serviceType: safePattern },
        { message: safePattern },
        { "nurseryDetails.nurseryName": safePattern },
        { "nurseryDetails.locality": safePattern },
        { "nurseryDetails.city": safePattern },
        { "studentDetails.college": safePattern },
        { "studentDetails.course": safePattern },
        { "studentDetails.city": safePattern },
      ];
    }

    const [leads, total, facetResult] = await Promise.all([
      Lead.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Lead.countDocuments(filter),
      Lead.aggregate([
        {
          $facet: {
            byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
            byFormType: [{ $group: { _id: "$formType", count: { $sum: 1 } } }],
            bySourcePage: [
              { $group: { _id: "$sourcePage", count: { $sum: 1 } } },
              { $sort: { count: -1, _id: 1 } },
            ],
            totalAll: [{ $count: "count" }],
          },
        },
      ]),
    ]);

    const facets = facetResult[0] || {
      byStatus: [],
      byFormType: [],
      bySourcePage: [],
      totalAll: [],
    };
    const statusCounts = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0]));
    for (const row of facets.byStatus) {
      if (row._id) statusCounts[row._id] = row.count;
    }

    const formTypeCounts = Object.fromEntries(FORM_TYPES.map((f) => [f, 0]));
    for (const row of facets.byFormType) {
      if (row._id) formTypeCounts[row._id] = row.count;
    }

    const bySourcePage = (facets.bySourcePage || [])
      .filter((row) => row._id)
      .map((row) => ({ sourcePage: row._id, count: row.count }));

    const totalAll = facets.totalAll[0]?.count || 0;

    return res.json({
      leads,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      stats: {
        totalAll,
        byStatus: statusCounts,
        byFormType: formTypeCounts,
        bySourcePage,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/leads/bulk-delete
adminLeadsRouter.post("/bulk-delete", async (req, res, next) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = [...new Set(rawIds.map((id) => String(id).trim()))];

    if (ids.length === 0) {
      return res.status(400).json({ error: "Select at least one lead to delete." });
    }
    if (ids.length > 100) {
      return res.status(400).json({ error: "Too many leads selected in one request." });
    }
    if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ error: "One or more lead IDs are invalid." });
    }

    const result = await Lead.deleteMany({ _id: { $in: ids } });
    return res.json({
      success: true,
      deletedCount: result.deletedCount || 0,
      ids,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/admin/leads/:id
adminLeadsRouter.patch("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid lead ID." });
    }

    const updates = {};
    if (req.body.status !== undefined) {
      const nextStatus = String(req.body.status).trim();
      if (!LEAD_STATUSES.includes(nextStatus)) {
        return res.status(400).json({ error: "Invalid lead status." });
      }
      updates.status = nextStatus;
      updates.statusUpdatedAt = new Date();
    }

    if (req.body.adminNotes !== undefined) {
      updates.adminNotes = String(req.body.adminNotes).trim().slice(0, 3000);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "No valid update fields supplied." });
    }

    const updated = await Lead.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ error: "Lead not found." });
    }

    return res.json({ lead: updated });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/admin/leads/:id
adminLeadsRouter.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid lead ID." });
    }

    const deleted = await Lead.findByIdAndDelete(id).lean();
    if (!deleted) {
      return res.status(404).json({ error: "Lead not found." });
    }

    return res.json({ success: true, id });
  } catch (err) {
    return next(err);
  }
});

module.exports = {
  publicLeadsRouter: publicRouter,
  adminLeadsRouter,
};
