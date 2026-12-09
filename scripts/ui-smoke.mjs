import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import React from "react";
import { renderToString } from "react-dom/server";

await mkdir("local-data", { recursive: true });
const outfile = "local-data/ui-smoke-bundle.mjs";
await build({
  entryPoints: ["components/LocalStudio.tsx"],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  external: ["react", "react-dom"],
  logLevel: "silent",
});
const { LocalStudio } = await import(
  pathToFileURL(`${process.cwd()}/${outfile}`).href
);
const markup = renderToString(React.createElement(LocalStudio));
assert.match(markup, /YOUR CREATIVE SPACE/);
assert.match(markup, /\/brand\/microphone-logo\.png/);
assert.match(markup, /Your Podcast/);
assert.match(markup, /Create new episode/);
assert.match(markup, /Recent projects/);
assert.match(markup, /Checking local services/);
assert.doesNotMatch(markup, /studio-topbar|round-avatar|>Local mode</);
assert.doesNotMatch(markup, /Gemini|ElevenLabs|ChatGPT/);
console.log("Editorial Studio initial dashboard SSR smoke passed");
