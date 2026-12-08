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
assert.match(markup, /LOCAL STUDIO/);
assert.match(markup, /No projects yet/);
assert.match(markup, /Studio is.*getting ready/);
assert.match(markup, /Give your idea a voice/);
assert.doesNotMatch(markup, /Gemini|ElevenLabs|ChatGPT/);
console.log("LocalStudio initial dashboard SSR smoke passed");
