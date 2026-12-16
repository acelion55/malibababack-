const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");

require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { uploadLocalFile, sanitizePublicIdSegment } = require("../src/utils/cloudinary");
const { BlogPost } = require("../src/models/BlogPost");

const ROOT_DIR = path.resolve(__dirname, "../..");
const PUBLIC_DIR = path.join(ROOT_DIR, "frontend", "public");
const SCAN_DIRS = ["images", "loga_malibaba"];
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);

const BACKEND_MANIFEST = path.resolve(__dirname, "../src/data/cloudinaryManifest.json");
const FRONTEND_MANIFEST = path.join(ROOT_DIR, "frontend", "src", "data", "cloudinaryUrls.json");

async function walkImages(dirPath) {
  const results = [];
  let entries = [];
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walkImages(full)));
    } else if (entry.isFile() && IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) {
      results.push(full);
    }
  }
  return results;
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function next() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
  return results;
}

async function main() {
  const syncDbOnly = process.argv.includes("--sync-db-only");
  let sortedManifest = {};

  if (syncDbOnly) {
    sortedManifest = JSON.parse(await fs.readFile(BACKEND_MANIFEST, "utf8"));
  } else {
    const onlyArg = process.argv.find((a) => a.startsWith("--only="));
    const onlyFilters = onlyArg
      ? onlyArg
          .replace("--only=", "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    let existingManifest = {};
    if (onlyFilters.length > 0) {
      try {
        existingManifest = JSON.parse(await fs.readFile(BACKEND_MANIFEST, "utf8"));
      } catch {
        existingManifest = {};
      }
    }

    let files = [];
    for (const dir of SCAN_DIRS) {
      files.push(...(await walkImages(path.join(PUBLIC_DIR, dir))));
    }
    if (onlyFilters.length > 0) {
      files = files.filter((f) => onlyFilters.some((pat) => f.includes(pat)));
    }
    files.sort();
    console.log(`[cloudinary] Found ${files.length} image files to upload.`);

    const manifest = { ...existingManifest };
    let successCount = 0;
    const failures = [];

    await runWithConcurrency(files, 6, async (absPath, idx) => {
      const relFromPublic = `/${path.relative(PUBLIC_DIR, absPath).replace(/\\/g, "/")}`;
      const relDir = path.dirname(relFromPublic).replace(/^\/+/, "");
      const folder = relDir ? `malibaba/${relDir}` : "malibaba";
      const fileBase = path.basename(absPath, path.extname(absPath));
      const publicId = sanitizePublicIdSegment(fileBase) || `asset-${idx}`;

      try {
        const uploaded = await uploadLocalFile(absPath, {
          folder,
          publicId,
          overwrite: true,
        });
        manifest[relFromPublic] = uploaded.url;
        successCount += 1;
        console.log(`[${successCount}/${files.length}] OK ${relFromPublic} -> ${uploaded.url}`);
      } catch (err) {
        failures.push({ relFromPublic, error: err.message });
        console.error(`[FAIL] ${relFromPublic}: ${err.message}`);
      }
    });

    if (failures.length > 0) {
      throw new Error(`${failures.length} upload(s) failed: ${JSON.stringify(failures)}`);
    }

    sortedManifest = Object.fromEntries(
      Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b))
    );

    await fs.mkdir(path.dirname(BACKEND_MANIFEST), { recursive: true });
    await fs.writeFile(BACKEND_MANIFEST, `${JSON.stringify(sortedManifest, null, 2)}\n`, "utf8");
    await fs.mkdir(path.dirname(FRONTEND_MANIFEST), { recursive: true });
    await fs.writeFile(FRONTEND_MANIFEST, `${JSON.stringify(sortedManifest, null, 2)}\n`, "utf8");
    console.log(`[cloudinary] Saved ${Object.keys(sortedManifest).length} URLs to manifest files.`);
  }

  // Sync existing seeded BlogPost records in MongoDB if configured
  const mongoUri = (process.env.MONGODB_URI || "").trim();
  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });
      const posts = await BlogPost.find({ image: /^\/(images|loga_malibaba)\// });
      let updated = 0;
      for (const post of posts) {
        const mapped = sortedManifest[post.image];
        if (mapped) {
          post.image = mapped;
          await post.save();
          updated += 1;
        }
      }
      console.log(`[mongo] Synced ${updated} existing BlogPost cover URLs to Cloudinary.`);
    } catch (err) {
      console.warn(`[mongo] Skipped MongoDB sync: ${err.message}`);
    } finally {
      await mongoose.disconnect().catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
