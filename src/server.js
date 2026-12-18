const { config, warnInsecureDefaults } = require("./config/env");
const { connectDatabase, disconnectDatabase } = require("./config/db");
const { seedInitialBlogsIfEmpty } = require("./utils/seedBlogs");
const { seedInitialAdminIfMissing } = require("./utils/seedAdmin");
const { startHealthKeepAlive } = require("./utils/keepAlive");
const { createApp } = require("./app");

async function startServer() {
  warnInsecureDefaults();

  const app = createApp();
  let keepAliveHandle = { stop: () => {} };

  const server = app.listen(config.port, config.host, () => {
    console.log(`[server] Malibaba API listening on http://${config.host}:${config.port}`);
    keepAliveHandle = startHealthKeepAlive({
      enabled: config.keepAlive.enabled,
      port: config.port,
      configuredUrl: config.keepAlive.url,
      intervalMinutes: config.keepAlive.intervalMinutes,
    });
  });

  server.on("error", (err) => {
    console.error(`[server] Failed to bind ${config.host}:${config.port} (${err.code || err.message})`);
    process.exit(1);
  });

  // Connect MongoDB without blocking HTTP server readiness
  connectDatabase().then(async (connected) => {
    if (connected) {
      await seedInitialAdminIfMissing();
      seedInitialBlogsIfEmpty();
    }
  });

  const shutdown = async (signal) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    keepAliveHandle.stop();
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
