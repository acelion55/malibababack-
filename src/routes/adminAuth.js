const express = require("express");
const rateLimit = require("express-rate-limit");
const { Admin } = require("../models/Admin");
const { createAdminToken, verifyPassword } = require("../utils/auth");
const { requireAdmin } = require("../middleware/auth");

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please wait before trying again." },
});

const router = express.Router();

function isDatabaseUnavailableError(err) {
  if (!err) return false;
  const name = err.name || "";
  const message = err.message || "";
  return (
    name === "MongooseServerSelectionError" ||
    name === "MongoNetworkError" ||
    name === "MongoNotConnectedError" ||
    /buffering timed out|not connected|connection.*closed|topology.*destroyed|ECONNREFUSED/i.test(
      message
    )
  );
}

router.post("/login", loginLimiter, async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  try {
    const admin = await Admin.findOne({ email }).select("+passwordHash");
    const passwordMatches = admin
      ? await verifyPassword(password, admin.passwordHash)
      : false;

    if (!admin || !passwordMatches || !admin.isActive) {
      return res.status(401).json({ error: "Invalid admin email or password." });
    }

    const token = createAdminToken({
      id: admin._id,
      email: admin.email,
      role: admin.role,
    });

    await Admin.updateOne(
      { _id: admin._id },
      { $set: { lastLoginAt: new Date() } }
    ).catch(() => {});

    return res.json({
      token,
      admin: {
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return res.status(503).json({
        error: "Admin sign-in is temporarily unavailable. Please try again shortly.",
      });
    }
    console.error("[admin-auth] Login failed:", err);
    return res.status(500).json({ error: "Unable to sign in right now." });
  }
});

router.get("/me", requireAdmin, (req, res) => {
  return res.json({
    admin: req.admin,
  });
});

router.post("/logout", (_req, res) => {
  return res.json({ success: true });
});

module.exports = router;
