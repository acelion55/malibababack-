const dotenv = require("dotenv");

dotenv.config();

function parseOrigins(raw) {
  if (!raw || typeof raw !== "string") {
    return ["http://localhost:3000", "http://127.0.0.1:3000"];
  }
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const config = {
  port: Number(process.env.PORT) || 8080,
  host: process.env.HOST || "0.0.0.0",
  nodeEnv: process.env.NODE_ENV || "development",
  mongodbUri: process.env.MONGODB_URI || "",
  adminEmail: (process.env.ADMIN_EMAIL || "admin@malibaba.in").trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || "",
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || "",
  authSecret:
    process.env.AUTH_SECRET || "malibaba-local-dev-secret-replace-with-random-key",
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS),
  ipSalt: process.env.IP_HASH_SALT || "malibaba-ip-salt",
  cloudinary: {
    cloudName: (process.env.CLOUDINARY_CLOUD_NAME || "").trim(),
    apiKey: (process.env.CLOUDINARY_API_KEY || "").trim(),
    apiSecret: (process.env.CLOUDINARY_API_SECRET || "").trim(),
  },
  keepAlive: {
    enabled: process.env.KEEP_ALIVE_ENABLED !== "false",
    url: (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || "").trim(),
    intervalMinutes: Math.max(1, Number(process.env.KEEP_ALIVE_INTERVAL_MINUTES) || 15),
  },
};

function warnInsecureDefaults() {
  if (!config.mongodbUri) {
    console.warn("[config] MONGODB_URI is not set in backend/.env");
  }
  if (
    !config.cloudinary.cloudName ||
    !config.cloudinary.apiKey ||
    !config.cloudinary.apiSecret
  ) {
    console.warn("[config] Cloudinary credentials are not fully configured in backend/.env");
  }
  if (
    config.nodeEnv === "production" &&
    (!config.authSecret || config.authSecret.includes("replace-with-random"))
  ) {
    console.warn("[security] Replace AUTH_SECRET in production before exposing the API.");
  }
  if (
    config.nodeEnv === "production" &&
    !config.adminPasswordHash &&
    (!config.adminPassword || config.adminPassword.includes("change-this"))
  ) {
    console.warn("[security] Set strong ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env.");
  }
}

module.exports = { config, warnInsecureDefaults };
