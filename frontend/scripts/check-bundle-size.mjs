import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const DIST_DIR = resolve(process.cwd(), "../app/static/dist");
const MANIFEST_PATH = resolve(DIST_DIR, ".vite/manifest.json");

const BUDGETS = {
  initialJsGzipBytes: 130 * 1024,
  chartsChunkGzipBytes: 60 * 1024,
  cssGzipBytes: 30 * 1024,
};

function gzipSize(relativePath) {
  const buf = readFileSync(resolve(DIST_DIR, relativePath));
  return { raw: buf.length, gzip: gzipSync(buf).length };
}

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
const entry = manifest["index.html"];
if (!entry || !entry.file) {
  throw new Error("Missing index.html entry in .vite/manifest.json");
}

// Compute initial JS (entry + statically imported chunks)
const initialJsFiles = new Set([entry.file]);
for (const impKey of entry.imports ?? []) {
  const chunk = manifest[impKey];
  if (chunk?.file) initialJsFiles.add(chunk.file);
}

let initialJsGzip = 0;
for (const file of initialJsFiles) {
  const { raw, gzip } = gzipSize(file);
  initialJsGzip += gzip;
  console.log(
    `Initial JS  ${file}: ${(raw / 1024).toFixed(2)} KB raw / ${(gzip / 1024).toFixed(2)} KB gzip`
  );
}

let cssGzip = 0;
for (const cssFile of entry.css ?? []) {
  const { raw, gzip } = gzipSize(cssFile);
  cssGzip += gzip;
  console.log(
    `Initial CSS ${cssFile}: ${(raw / 1024).toFixed(2)} KB raw / ${(gzip / 1024).toFixed(2)} KB gzip`
  );
}

// Measure lazy charts chunk
let chartsChunkGzip = 0;
for (const value of Object.values(manifest)) {
  if (value?.file && String(value.file).includes("charts")) {
    const { raw, gzip } = gzipSize(value.file);
    chartsChunkGzip += gzip;
    console.log(
      `Charts JS   ${value.file}: ${(raw / 1024).toFixed(2)} KB raw / ${(gzip / 1024).toFixed(2)} KB gzip`
    );
    if (initialJsFiles.has(value.file)) {
      throw new Error(`Charts chunk ${value.file} must be lazy-loaded, not in initial bundle!`);
    }
  }
}

console.log(
  `\nSummary -> Initial JS: ${(initialJsGzip / 1024).toFixed(2)} KB (limit 130 KB) | Charts: ${(chartsChunkGzip / 1024).toFixed(2)} KB (limit 60 KB) | CSS: ${(cssGzip / 1024).toFixed(2)} KB (limit 30 KB)`
);

if (initialJsGzip > BUDGETS.initialJsGzipBytes) {
  throw new Error(`Initial JS gzip ${initialJsGzip} exceeds budget ${BUDGETS.initialJsGzipBytes}`);
}
if (chartsChunkGzip > BUDGETS.chartsChunkGzipBytes) {
  throw new Error(
    `Charts JS gzip ${chartsChunkGzip} exceeds budget ${BUDGETS.chartsChunkGzipBytes}`
  );
}
if (cssGzip > BUDGETS.cssGzipBytes) {
  throw new Error(`CSS gzip ${cssGzip} exceeds budget ${BUDGETS.cssGzipBytes}`);
}
