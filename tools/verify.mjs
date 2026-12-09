/* Repository verification: every asset referenced by the shell exists, no remote
 * references, no placeholders. Run with `npm run verify`.
 */

import { readFile, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const problems = [];

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir)) {
    const full = join(dir, entry);
    const info = await stat(full);
    if (info.isDirectory()) out.push(...(await walk(full)));
    else if (/\.(js|css|html|webmanifest)$/.test(full)) out.push(full);
  }
  return out;
}

const html = await readFile(join(root, "index.html"), "utf8");
const refs = [...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map((m) => m[1]);
for (const ref of refs) {
  if (/^(https?:|mailto:|tel:)/.test(ref)) {
    problems.push(`index.html references a remote asset: ${ref}`);
    continue;
  }
  // Cache-busting queries are not part of the filesystem path.
  const path = ref.split("?")[0].split("#")[0];
  if (!existsSync(join(root, path))) problems.push(`index.html references a missing file: ${path}`);
}

const files = [join(root, "index.html"), join(root, "sw.js"), ...(await walk(join(root, "src")))];
for (const file of files) {
  const text = await readFile(file, "utf8");
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const remote = stripped.match(/https?:\/\/[^\s"'`)]+/g) || [];
  for (const url of remote) {
    if (!url.startsWith("http://www.w3.org/")) problems.push(`${file} references ${url}`);
  }
  if (/\bTODO\b|\bFIXME\b/.test(stripped)) problems.push(`${file} contains a placeholder`);
}

const manifest = JSON.parse(await readFile(join(root, "manifest.webmanifest"), "utf8"));
for (const icon of manifest.icons) {
  if (!existsSync(join(root, icon.src))) problems.push(`manifest references missing icon ${icon.src}`);
}

const sw = await readFile(join(root, "sw.js"), "utf8");
const block = sw.slice(sw.indexOf("const ASSETS = ["), sw.indexOf("];", sw.indexOf("const ASSETS = [")));
for (const match of block.matchAll(/"\.\/([^"]*)"/g)) {
  const path = match[1];
  if (path && !existsSync(join(root, path))) problems.push(`sw.js caches a missing file: ${path}`);
}

if (problems.length) {
  console.error(`Verification failed (${problems.length}):`);
  for (const problem of problems) console.error(`  · ${problem}`);
  process.exit(1);
}

console.log(`Verification passed: ${refs.length} shell references, ${files.length} source files, no remote calls.`);
void dirname;
void extname;
