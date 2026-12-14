const express = require("express");
const rateLimit = require("express-rate-limit");
const { createAdminToken, verifyAdminCredentials } = require("../utils/auth");
const { requireAdmin } = require("../middleware/auth");

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please wait before trying again." },
});

const router = express.Router();

router.post("/login", loginLimiter, (req, res) => {
  const { email, password } = req.body || {};

  if (!verifyAdminCredentials(email, password)) {
    return res.status(401).json({
      error: "Invalid admin email or password.",
    });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const token = createAdminToken(normalizedEmail);

  return res.json({
    token,
    admin: {
      email: normalizedEmail,
      role: "admin",
    },
  });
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
