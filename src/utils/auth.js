const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { config } = require("../config/env");

const PASSWORD_SALT_ROUNDS = 12;
const TOKEN_ALGORITHM = "HS256";
const TOKEN_ISSUER = "malibaba-api";
const TOKEN_AUDIENCE = "malibaba-admin";

function hashPassword(password) {
  return bcrypt.hash(String(password), PASSWORD_SALT_ROUNDS);
}

function verifyPassword(password, passwordHash) {
  if (!passwordHash) return Promise.resolve(false);
  return bcrypt
    .compare(String(password || ""), String(passwordHash))
    .catch(() => false);
}

function isBcryptHash(value) {
  return typeof value === "string" && /^\$2[aby]\$\d{2}\$/.test(value);
}

function createAdminToken(admin) {
  const source =
    typeof admin === "string" ? { email: admin } : admin || {};
  const email = String(source.email || "").trim().toLowerCase();
  const role = String(source.role || "admin").trim() || "admin";

  if (!email) {
    throw new Error("Admin email is required to sign a token");
  }

  const subject = source.id ? String(source.id) : email;

  return jwt.sign({ email, role }, config.jwt.secret, {
    algorithm: TOKEN_ALGORITHM,
    expiresIn: config.jwt.expiresIn,
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
    subject,
  });
}

function verifyAdminToken(token) {
  if (!token || typeof token !== "string") return null;

  try {
    const payload = jwt.verify(token, config.jwt.secret, {
      algorithms: [TOKEN_ALGORITHM],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });

    if (!payload || typeof payload !== "object") return null;
    if (payload.role !== "admin") return null;
    if (!payload.sub) return null;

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
  hashPassword,
  verifyPassword,
  isBcryptHash,
  createAdminToken,
  verifyAdminToken,
  hashIp,
};
