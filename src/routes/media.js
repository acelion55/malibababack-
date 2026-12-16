const express = require("express");
const { requireAdmin } = require("../middleware/auth");
const {
  getCloudinaryConfig,
  uploadBufferOrDataUrl,
  listCloudinaryResources,
  deleteCloudinaryResource,
} = require("../utils/cloudinary");

const adminMediaRouter = express.Router();
adminMediaRouter.use(requireAdmin);

const ALLOWED_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

// GET /api/admin/media
adminMediaRouter.get("/", async (req, res) => {
  try {
    const cfg = getCloudinaryConfig();
    if (!cfg.cloudName || !cfg.apiKey || !cfg.apiSecret) {
      return res.status(503).json({
        error: "Cloudinary credentials are not configured on the backend.",
      });
    }

    const prefix =
      typeof req.query.prefix === "string" && req.query.prefix.trim()
        ? req.query.prefix.trim()
        : "malibaba";
    const items = await listCloudinaryResources({ prefix, maxResults: 300 });
    return res.json({
      cloudName: cfg.cloudName,
      prefix,
      count: items.length,
      items,
    });
  } catch (err) {
    console.error("[media] List error:", err);
    return res.status(500).json({ error: err.message || "Failed to list Cloudinary images." });
  }
});

// POST /api/admin/media/upload
adminMediaRouter.post("/upload", async (req, res) => {
  try {
    const { dataUrl, fileName, folder, publicId } = req.body || {};
    if (typeof dataUrl !== "string" || !ALLOWED_DATA_URL_RE.test(dataUrl.trim())) {
      return res.status(400).json({
        error: "Please upload a valid PNG, JPG, WebP, or GIF image.",
      });
    }

    const approxBytes = Math.ceil((dataUrl.length * 3) / 4);
    if (approxBytes > 10 * 1024 * 1024) {
      return res.status(413).json({
        error: "Image size exceeds the 10 MB Cloudinary upload limit.",
      });
    }

    const uploaded = await uploadBufferOrDataUrl({
      fileData: dataUrl.trim(),
      fileName: typeof fileName === "string" ? fileName : "upload.jpg",
      folder: typeof folder === "string" && folder.trim() ? folder.trim() : "malibaba/uploads",
      publicId: typeof publicId === "string" ? publicId : undefined,
      overwrite: true,
    });

    return res.status(201).json({
      message: "Image uploaded to Cloudinary.",
      item: uploaded,
    });
  } catch (err) {
    console.error("[media] Upload error:", err);
    return res.status(500).json({ error: err.message || "Cloudinary upload failed." });
  }
});

// DELETE /api/admin/media
adminMediaRouter.delete("/", async (req, res) => {
  try {
    const publicId =
      typeof req.query.publicId === "string" && req.query.publicId.trim()
        ? req.query.publicId.trim()
        : typeof req.body?.publicId === "string"
        ? req.body.publicId.trim()
        : "";

    if (!publicId || !publicId.startsWith("malibaba/")) {
      return res.status(400).json({
        error: "Provide a valid Malibaba Cloudinary publicId starting with 'malibaba/'.",
      });
    }

    const result = await deleteCloudinaryResource(publicId);
    return res.json({ message: "Image removed from Cloudinary.", result });
  } catch (err) {
    console.error("[media] Delete error:", err);
    return res.status(500).json({ error: err.message || "Failed to delete image." });
  }
});

module.exports = { adminMediaRouter };
