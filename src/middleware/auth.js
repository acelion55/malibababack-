const { verifyAdminToken } = require("../utils/auth");

function extractToken(req) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function requireAdmin(req, res, next) {
  const token = extractToken(req);

  if (!token) {
    return res.status(401).json({
      error: "Authentication required. Please sign in as admin.",
    });
  }

  const payload = verifyAdminToken(token);

  if (!payload) {
    return res.status(401).json({
      error: "Session is invalid or has expired. Please sign in again.",
    });
  }

  req.admin = {
    id: payload.sub,
    email: payload.email || payload.sub,
    role: payload.role,
  };
  return next();
}

module.exports = { requireAdmin };
