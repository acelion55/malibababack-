const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { config } = require("./config/env");
const { getDatabaseStateLabel } = require("./config/db");
const { publicLeadsRouter, adminLeadsRouter } = require("./routes/leads");
const { publicBlogsRouter, adminBlogsRouter } = require("./routes/blogs");
const {
  publicReviewsRouter,
  adminReviewsRouter,
} = require("./routes/reviews");
const { adminMediaRouter } = require("./routes/media");
const adminAuthRouter = require("./routes/adminAuth");

function createApp() {
  const app = express();
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server, curl, or same-origin requests with no Origin header
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        // In non-production dev, allow localhost ports for local preview verification
        if (
          config.nodeEnv !== "production" &&
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(new Error("Origin not allowed by CORS"));
      },
      credentials: false,
    })
  );

  app.use("/api/admin/media", express.json({ limit: "15mb" }), adminMediaRouter);
  app.use(
    "/api/admin/reviews",
    express.json({ limit: "2mb" }),
    adminReviewsRouter
  );
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "malibaba-backend",
      database: getDatabaseStateLabel(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/leads", publicLeadsRouter);
  app.use("/api/blogs", publicBlogsRouter);
  app.use("/api/reviews", publicReviewsRouter);
  app.use("/api/admin", adminAuthRouter);
  app.use("/api/admin/leads", adminLeadsRouter);
  app.use("/api/admin/blogs", adminBlogsRouter);

  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  app.use((err, _req, res, _next) => {
    if (err && err.message === "Origin not allowed by CORS") {
      return res.status(403).json({ error: "CORS policy denied this origin." });
    }
    console.error("[api] Unhandled error:", err);
    return res.status(500).json({ error: "Internal server error." });
  });

  return app;
}

module.exports = { createApp };
