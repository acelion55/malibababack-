const { Admin } = require("../models/Admin");
const { config } = require("../config/env");
const { hashPassword, isBcryptHash } = require("./auth");

async function seedInitialAdminIfMissing() {
  try {
    const existing = await Admin.estimatedDocumentCount();
    if (existing > 0) return false;

    if (!config.adminEmail) {
      console.warn("[auth] ADMIN_EMAIL is not set; skipping initial admin seed.");
      return false;
    }

    let passwordHash = "";
    if (isBcryptHash(config.adminPasswordHash)) {
      passwordHash = config.adminPasswordHash;
    } else if (config.adminPassword) {
      passwordHash = await hashPassword(config.adminPassword);
    } else {
      console.warn(
        "[auth] No admin account exists and ADMIN_PASSWORD is empty; skipping initial admin seed."
      );
      return false;
    }

    await Admin.create({
      email: config.adminEmail,
      name: "Malibaba Admin",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    console.log(`[auth] Seeded initial admin account: ${config.adminEmail}`);
    return true;
  } catch (err) {
    console.error("[auth] Failed to seed initial admin account:", err.message);
    return false;
  }
}

module.exports = { seedInitialAdminIfMissing };
