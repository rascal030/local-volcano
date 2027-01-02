import { readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const version = packageJson.version;
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  throw new Error(`Release version must be MAJOR.MINOR.PATCH, received ${version}.`);
}
const query = `?v=${version}`;

await writeFile(resolve(root, "version.js"), `export const APP_VERSION = "${version}";\n`);

const entries = await readdir(root, { withFileTypes: true });
const moduleNames = entries.filter(entry => entry.isFile() && entry.name.endsWith(".js")).map(entry => entry.name);
for (const name of moduleNames) {
  const path = resolve(root, name);
  const source = await readFile(path, "utf8");
  const synced = source
    .replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^?"']+)(?:\?[^"']*)?\2/g, (_, prefix, quote, specifier) => `${prefix}${quote}${specifier}${query}${quote}`)
    .replace(/(["'])\.\/presets\.json(?:\?[^"']*)?\1/g, (_, quote) => `${quote}./presets.json${query}${quote}`);
  if (synced !== source) await writeFile(path, synced);
}

const indexPath = resolve(root, "index.html");
const index = await readFile(indexPath, "utf8");
const syncedIndex = index.replace(/\b(href|src)=(["'])(styles\.css|app\.js)(?:\?[^"']*)?\2/g, (_, attribute, quote, file) => `${attribute}=${quote}${file}${query}${quote}`);
if (syncedIndex !== index) await writeFile(indexPath, syncedIndex);

console.log(`Synced release v${version} across ${moduleNames.length} production modules and index.html.`);
