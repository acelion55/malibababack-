/**
 * Resolves the target /api/health URL for periodic keep-alive checks.
 * Prefers KEEP_ALIVE_URL (or Render's RENDER_EXTERNAL_URL) so PaaS instances
 * receive external HTTP traffic through their edge router.
 */
function resolveHealthUrl(port, configuredUrl = "") {
  const raw = String(configuredUrl || "").trim().replace(/\/+$/, "");
  if (raw) {
    return raw.endsWith("/api/health") ? raw : `${raw}/api/health`;
  }
  return `http://127.0.0.1:${Number(port) || 8080}/api/health`;
}

async function pingHealth(url, { timeoutMs = 10000, logger = console } = {}) {
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "x-keep-alive": "1",
        "user-agent": "malibaba-health-keepalive/1.0",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });

    let database = "unknown";
    try {
      const payload = await res.json();
      if (payload && typeof payload.database === "string") {
        database = payload.database;
      }
    } catch {
      // Non-JSON response is still recorded via HTTP status
    }

    if (res.ok) {
      logger.log(`[keep-alive] OK ${res.status} (db: ${database}) -> ${url}`);
    } else {
      logger.warn(`[keep-alive] Health check returned HTTP ${res.status} -> ${url}`);
    }

    return { ok: res.ok, status: res.status, database, url, checkedAt };
  } catch (err) {
    logger.warn(`[keep-alive] Health check failed (${err.message}) -> ${url}`);
    return {
      ok: false,
      status: 0,
      database: "unreachable",
      url,
      checkedAt,
      error: err.message,
    };
  }
}

function startHealthKeepAlive({
  enabled = true,
  port = 8080,
  configuredUrl = "",
  intervalMinutes = 15,
  logger = console,
} = {}) {
  if (!enabled) {
    return { enabled: false, url: "", intervalMs: 0, stop: () => {} };
  }

  const mins = Math.max(1, Number(intervalMinutes) || 15);
  const intervalMs = Math.round(mins * 60 * 1000);
  const url = resolveHealthUrl(port, configuredUrl);

  const timer = setInterval(() => {
    void pingHealth(url, { logger });
  }, intervalMs);

  // Never keep the Node process alive solely for background keep-alive pings
  if (typeof timer.unref === "function") {
    timer.unref();
  }

  logger.log(
    `[keep-alive] Scheduled health check every ${mins} minute(s) -> ${url}`
  );

  return {
    enabled: true,
    url,
    intervalMs,
    stop: () => clearInterval(timer),
  };
}

module.exports = {
  resolveHealthUrl,
  pingHealth,
  startHealthKeepAlive,
};
