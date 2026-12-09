# Public showcase and local runtime

Production showcase: https://voxgen-local-showcase.vercel.app/

The `showcase/` directory is a static, read-only website for Vercel. It presents the product and points to the documented Windows setup. It does not load the VoxGen API, request browser access to loopback services, or imply that model inference runs on Vercel. Its assets are local copies of the repository's generated clay illustration and microphone mark. It has no JavaScript or provider keys.

The repository's root `index.html`, `main.tsx`, `App.tsx`, `tailwind.config.js`, and `vercel.json` retain the original public application entry and deployment routing. The local-first studio has a separate `local.html` / `local-main.tsx` entry. Run `scripts/dev.ps1`, then open `http://127.0.0.1:5173/local.html`. `npm.cmd run build` checks the preserved public entry; `npm.cmd run build:local` builds the local entry into ignored `dist-local/`.

The Vercel project must use `showcase/` as its root directory, with a static framework setting. A public visit to that project must serve the showcase only. No Vercel function should call the workstation's FastAPI, Ollama, or VoiceStudio ports. Hosting the full production studio would require a separate backend architecture, security review, and licensing decision.

The showcase is a development-candidate guide. The local product's remaining acceptance work is recorded in [editorial-clay-verification.md](editorial-clay-verification.md). The original application may have separate paid-provider requirements; its runtime has not been migrated to open models.

## Release preparation, 2026-12-09

After a safe `npm audit fix` within the declared package ranges, `npm ci` completed from the updated lockfile. `npm audit --omit=dev` reported zero production dependency vulnerabilities, and `npm audit --audit-level=critical` reported no critical vulnerabilities. The full development dependency tree still has 21 advisories (9 moderate and 12 high); resolving them requires separate major-version upgrades and regression testing.

From the clean install, the preserved root build, local studio build, ESLint, UI smoke, showcase smoke, Ruff, and all 16 backend tests passed. The backend tests emitted one Starlette deprecation warning. The static showcase was also served locally and inspected in a browser at desktop width. These checks do not certify the local studio's remaining end-to-end and accessibility acceptance gates.
