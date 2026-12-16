const fs = require("node:fs/promises");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "../..");
const MANIFEST_PATH = path.resolve(__dirname, "../src/data/cloudinaryManifest.json");
const CODE_ROOTS = [
  path.join(ROOT_DIR, "frontend", "src"),
  path.join(ROOT_DIR, "backend", "src"),
];
const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx"]);

async function walkCode(dirPath) {
  const out = [];
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walkCode(full)));
    } else if (entry.isFile() && CODE_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

async function main() {
  const manifest = JSON.parse(await fs.readFile(MANIFEST_PATH, "utf8"));
  const replacements = {
    ...manifest,
    "/images/service-vertical.webp":
      manifest["/images/about/service-vertical-garden.jpg"],
    "/images/projects/rohit-sharma-avatar.jpg":
      manifest["/images/about/founder-omprakash.jpg"],
  };

  const keys = Object.keys(replacements).sort((a, b) => b.length - a.length);
  const codeFiles = (await Promise.all(CODE_ROOTS.map(walkCode))).flat();

  let modifiedFiles = 0;
  let totalReplacements = 0;
  const remaining = [];

  for (const filePath of codeFiles) {
    const orig = await fs.readFile(filePath, "utf8");
    let next = orig;
    let fileCount = 0;

    for (const key of keys) {
      const targetUrl = replacements[key];
      if (!targetUrl) continue;

      for (const quote of ['"', "'"]) {
        const needle = `${quote}${key}${quote}`;
        if (next.includes(needle)) {
          const parts = next.split(needle);
          fileCount += parts.length - 1;
          next = parts.join(`${quote}${targetUrl}${quote}`);
        }
      }
    }

    if (next !== orig) {
      await fs.writeFile(filePath, next, "utf8");
      modifiedFiles += 1;
      totalReplacements += fileCount;
      console.log(
        `[updated] ${path.relative(ROOT_DIR, filePath)} (${fileCount} replacement${fileCount === 1 ? "" : "s"})`
      );
    }

    const lines = next.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/\/(images|loga_malibaba)\//.test(line)) {
        remaining.push(
          `${path.relative(ROOT_DIR, filePath)}:${idx + 1}: ${line.trim()}`
        );
      }
    });
  }

  console.log(
    `[done] Updated ${modifiedFiles} files with ${totalReplacements} Cloudinary URL replacements.`
  );
  if (remaining.length > 0) {
    console.warn(`[warn] Remaining local path references (${remaining.length}):`);
    for (const item of remaining) console.warn(`  ${item}`);
  } else {
    console.log("[ok] Zero remaining local /images/ or /loga_malibaba/ references in src.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
