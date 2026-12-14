const { config, warnInsecureDefaults } = require("./config/env");
const { connectDatabase, disconnectDatabase } = require("./config/db");
const { seedInitialBlogsIfEmpty } = require("./utils/seedBlogs");
const { createApp } = require("./app");

async function startServer() {
  warnInsecureDefaults();

  const app = createApp();
  const server = app.listen(config.port, config.host, () => {
    console.log(`[server] Malibaba API listening on http://${config.host}:${config.port}`);
  });

  server.on("error", (err) => {
    console.error(`[server] Failed to bind ${config.host}:${config.port} (${err.code || err.message})`);
    process.exit(1);
  });

  // Connect MongoDB without blocking HTTP server readiness
  connectDatabase().then((connected) => {
    if (connected) {
      seedInitialBlogsIfEmpty();
    }
  });

  const shutdown = async (signal) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDatabase().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

startServer();
