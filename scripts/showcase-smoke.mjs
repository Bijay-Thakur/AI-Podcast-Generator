import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const showcase = await readFile("showcase/index.html", "utf8");
const productionEntry = await readFile("index.html", "utf8");
const localEntry = await readFile("local.html", "utf8");
const productionApp = await readFile("App.tsx", "utf8");

assert.match(showcase, /This website is a showcase and setup guide/);
assert.match(showcase, /127\.0\.0\.1:5173\/local\.html/);
assert.doesNotMatch(showcase, /<script\b|\/api\/v1|127\.0\.0\.1:8000/i);
assert.match(productionEntry, /src="\/main\.tsx"/);
assert.match(localEntry, /src="\/local-main\.tsx"/);
assert.match(productionApp, /PodcastAssistant/);
assert.doesNotMatch(productionApp, /LocalStudio/);

for (const [, reference] of showcase.matchAll(/(?:href|src)="([^"]+)"/g)) {
  if (reference.startsWith("#")) {
    assert.match(showcase, new RegExp(`id="${reference.slice(1)}"`));
  } else if (reference.startsWith("/")) {
    const asset = path.join("showcase", reference.slice(1));
    assert.ok((await stat(asset)).isFile(), `Missing showcase asset: ${asset}`);
  }
}

console.log("Showcase assets, links, and local/public separation passed");
