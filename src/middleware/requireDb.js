const { isDatabaseReady } = require("../config/db");

function requireDbConnected(req, res, next) {
  if (!isDatabaseReady()) {
    return res.status(503).json({
      error:
        "MongoDB is not connected yet. Configure MONGODB_URI in backend/.env and restart the backend server.",
    });
  }
  return next();
}

module.exports = { requireDbConnected };
