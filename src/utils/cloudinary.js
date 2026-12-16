const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { config } = require("../config/env");

function getCloudinaryConfig() {
  return {
    cloudName: config.cloudinary?.cloudName || "",
    apiKey: config.cloudinary?.apiKey || "",
    apiSecret: config.cloudinary?.apiSecret || "",
  };
}

function assertCloudinaryConfigured() {
  const cfg = getCloudinaryConfig();
  if (!cfg.cloudName || !cfg.apiKey || !cfg.apiSecret) {
    throw new Error(
      "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in backend/.env."
    );
  }
  return cfg;
}

/**
 * Generates an official Cloudinary SHA-1 signature for signed Upload / Destroy API calls.
 */
function generateCloudinarySignature(params, apiSecret) {
  const signable = Object.keys(params)
    .filter((key) => {
      const val = params[key];
      return (
        val !== undefined &&
        val !== null &&
        val !== "" &&
        key !== "file" &&
        key !== "cloud_name" &&
        key !== "resource_type" &&
        key !== "api_key"
      );
    })
    .sort()
    .map((key) => `${key}=${Array.isArray(params[key]) ? params[key].join(",") : params[key]}`)
    .join("&");

  return crypto.createHash("sha1").update(`${signable}${apiSecret}`).digest("hex");
}

function sanitizePublicIdSegment(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9/_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-/]+|[-/]+$/g, "");
}

function normalizeFolder(folder) {
  const cleaned = String(folder || "malibaba/uploads")
    .trim()
    .replace(/\\/g, "/")
    .replace(/[^a-zA-Z0-9/_-]+/g, "-")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
  return cleaned || "malibaba/uploads";
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}

async function uploadBufferOrDataUrl({ fileData, fileName, folder, publicId, overwrite = true }) {
  const { cloudName, apiKey, apiSecret } = assertCloudinaryConfigured();
  const timestamp = Math.floor(Date.now() / 1000);
  const safeFolder = normalizeFolder(folder);
  const basePublicId =
    sanitizePublicIdSegment(publicId || fileName || `image-${timestamp}`) ||
    `image-${timestamp}`;

  const signParams = {
    folder: safeFolder,
    overwrite: overwrite ? "true" : "false",
    public_id: basePublicId,
    timestamp,
    unique_filename: "false",
  };
  const signature = generateCloudinarySignature(signParams, apiSecret);

  const form = new FormData();
  if (Buffer.isBuffer(fileData)) {
    const mime = getMimeType(fileName || "upload.jpg");
    form.append("file", new Blob([fileData], { type: mime }), fileName || "upload.jpg");
  } else if (typeof fileData === "string" && fileData.startsWith("data:image/")) {
    form.append("file", fileData);
  } else {
    throw new Error("Provide a valid image file buffer or base64 data:image/* payload.");
  }

  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", safeFolder);
  form.append("public_id", basePublicId);
  form.append("overwrite", signParams.overwrite);
  form.append("unique_filename", signParams.unique_filename);
  form.append("signature", signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;
  const res = await fetch(endpoint, { method: "POST", body: form });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error?.message || `Cloudinary upload failed (${res.status})`);
  }

  return {
    publicId: json.public_id,
    url: json.secure_url,
    width: json.width,
    height: json.height,
    format: json.format,
    bytes: json.bytes,
    createdAt: json.created_at,
  };
}

async function uploadLocalFile(localFilePath, { folder, publicId, overwrite = true } = {}) {
  const buf = await fs.readFile(localFilePath);
  const fileName = path.basename(localFilePath);
  return uploadBufferOrDataUrl({
    fileData: buf,
    fileName,
    folder: folder || "malibaba",
    publicId: publicId || fileName,
    overwrite,
  });
}

async function listCloudinaryResources({ prefix = "malibaba", maxResults = 250 } = {}) {
  const { cloudName, apiKey, apiSecret } = assertCloudinaryConfigured();
  const authHeader = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`;

  const resources = [];
  let nextCursor = "";

  do {
    const qs = new URLSearchParams({
      type: "upload",
      prefix,
      max_results: String(Math.min(maxResults, 500)),
    });
    if (nextCursor) qs.set("next_cursor", nextCursor);

    const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/resources/image?${qs.toString()}`;
    const res = await fetch(endpoint, {
      headers: { Authorization: authHeader },
      cache: "no-store",
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error?.message || `Cloudinary list failed (${res.status})`);
    }

    for (const item of json.resources || []) {
      resources.push({
        publicId: item.public_id,
        url: item.secure_url,
        width: item.width,
        height: item.height,
        format: item.format,
        bytes: item.bytes,
        createdAt: item.created_at,
      });
    }
    nextCursor = json.next_cursor || "";
  } while (nextCursor && resources.length < maxResults);

  return resources;
}

async function deleteCloudinaryResource(publicId) {
  const { cloudName, apiKey, apiSecret } = assertCloudinaryConfigured();
  const cleanId = String(publicId || "").trim();
  if (!cleanId) {
    throw new Error("publicId is required to delete an image.");
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signParams = {
    invalidate: "true",
    public_id: cleanId,
    timestamp,
  };
  const signature = generateCloudinarySignature(signParams, apiSecret);

  const form = new FormData();
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("public_id", cleanId);
  form.append("invalidate", "true");
  form.append("signature", signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`;
  const res = await fetch(endpoint, { method: "POST", body: form });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error?.message || `Cloudinary delete failed (${res.status})`);
  }
  return json;
}

module.exports = {
  getCloudinaryConfig,
  assertCloudinaryConfigured,
  generateCloudinarySignature,
  sanitizePublicIdSegment,
  uploadBufferOrDataUrl,
  uploadLocalFile,
  listCloudinaryResources,
  deleteCloudinaryResource,
};
