const crypto = require("crypto");
const { config } = require("../config/env");

const TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str) {
  const padLength = (4 - (str.length % 4)) % 4;
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLength);
  return Buffer.from(padded, "base64").toString("utf8");
}

function constantTimeCompareStrings(a, b) {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyPasswordHash(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const keyBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

function verifyAdminCredentials(email, password) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const rawPassword = String(password || "");

  if (!normalizedEmail || !rawPassword) {
    return false;
  }

  const emailMatches = constantTimeCompareStrings(normalizedEmail, config.adminEmail);

  let passwordMatches = false;
  if (config.adminPasswordHash) {
    passwordMatches = verifyPasswordHash(rawPassword, config.adminPasswordHash);
  } else if (config.adminPassword) {
    passwordMatches = constantTimeCompareStrings(rawPassword, config.adminPassword);
  }

  return emailMatches && passwordMatches;
}

function createAdminToken(email) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: String(email).toLowerCase(),
    role: "admin",
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const data = `${encodedHeader}.${encodedPayload}`;

  const signature = crypto
    .createHmac("sha256", config.authSecret)
    .update(data)
    .digest();

  return `${data}.${base64UrlEncode(signature)}`;
}

function verifyAdminToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerPart, payloadPart, sigPart] = parts;
  const data = `${headerPart}.${payloadPart}`;

  const expectedSig = base64UrlEncode(
    crypto.createHmac("sha256", config.authSecret).update(data).digest()
  );

  if (!constantTimeCompareStrings(sigPart, expectedSig)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadPart));
    if (!payload || payload.role !== "admin") return null;
    if (typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function hashIp(ip) {
  if (!ip) return "";
  return crypto
    .createHash("sha256")
    .update(`${config.ipSalt}:${String(ip)}`)
    .digest("hex")
    .slice(0, 24);
}

module.exports = {
  verifyAdminCredentials,
  createAdminToken,
  verifyAdminToken,
  hashIp,
};
