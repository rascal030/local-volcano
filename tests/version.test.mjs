import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { APP_VERSION } from "../version.js";

test("runtime app version matches the package semantic version", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(APP_VERSION, packageJson.version);
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
});

test("production modules, entry assets, and presets use the current release query", async () => {
  const root = new URL("../", import.meta.url);
  const names = (await readdir(root)).filter(name => name.endsWith(".js"));
  let references = 0;
  for (const name of names) {
    const source = await readFile(new URL(name, root), "utf8");
    for (const match of source.matchAll(/\b(?:from\s*|import\s*\(\s*|import\s+)(["'])(\.{1,2}\/[^"']+)\1/g)) {
      references += 1;
      const specifier = match[2];
      assert.equal(specifier, `${specifier.split("?")[0]}?v=${APP_VERSION}`, `${name}: ${specifier}`);
    }
  }
  assert.ok(references > 0);
  const html = await readFile(new URL("index.html", root), "utf8");
  assert.ok(html.includes(`href="styles.css?v=${APP_VERSION}"`));
  assert.ok(html.includes(`src="app.js?v=${APP_VERSION}"`));
  const presets = await readFile(new URL("presets.js", root), "utf8");
  assert.ok(presets.includes(`url = "./presets.json?v=${APP_VERSION}"`));
});
