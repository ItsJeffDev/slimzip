# SlimZip

Pack a software project into a small, AI-friendly zip so you can upload it to chats with file size limits (for example 25 MB).

**Everything runs in your browser. No file is ever uploaded to a server.** There is no backend, no analytics and no network request after the page loads. The deployed site ships a strict Content-Security-Policy that forbids connections to other hosts.

## Screenshots

Add your own images to `docs/screenshots/` and link them here.

| Step | File |
| --- | --- |
| 1. Drop folder | `docs/screenshots/01-drop.png` |
| 2. Review and slim | `docs/screenshots/02-review.png` |
| 3. Download and report | `docs/screenshots/03-report.png` |

## Features

- **Drop a folder** and get a fast scan in a Web Worker. `node_modules`, `.git`, `.next`, `.venv` and similar are skipped at the directory level (never opened), only their size is sampled. 100,000+ files stay smooth thanks to a virtualized tree.
- **Interactive tree**: size, percentage, size band, tri-state checkboxes, search (`/` to focus), sort by size or name, top 10 biggest files, full keyboard navigation.
- **Smart presets** auto-detected from file names: Vue, React, Next.js, Nuxt, Angular, Laravel, Django/Python, Flutter, Node/Express, Android, iOS, .NET, Go, Rust. Plus clutter and optional lock-file groups. Source and config are never matched.
- **Target limit**: 25 MB, custom MB or no limit, with a live meter (green fits, yellow close, red too big), a before/now comparison and a token estimate with a context-window warning.
- **Auto-fit** removes the lowest-value files first (media, binaries, images, data, tests, docs), lists everything it removed and can undo it. It never touches source code.
- **Images**: compress by default, downscale, keep, or replace with a tiny placeholder. Automatic format preserves each image's format and filename where possible; BMP may be converted to PNG when that saves space. WebP and JPEG are optional output formats. Changing format can rename files and may require updating code or config that refers to them. Processed image changes, original names and dimensions are recorded in `PROJECT_MAP.md`.
- **Sensitive data**: `uploads/` folders, SQL files and local database files are excluded by default. Review before re-including them.
- **Secrets scanner**: `.env`, key files, API keys, tokens, private keys, passwords and connection strings, using patterns plus entropy. Values are always masked. Remove the file, redact values (`***REDACTED***`) or keep it, per file; each proposed redaction needs approval before export.
- **PROJECT_MAP.md** generated into the zip: structure, tech stack, scripts, dependencies, entry points, and a table of everything left out and why.
- **Split mode**: Part 1, Part 2... grouped by logical folders, each under the limit, each with its own map. Real sizes are checked and the split retried with more headroom if needed.
- **Single-file export**: one markdown file with every text file under a path header, project map on top.
- **Token estimate**: clearly labelled as an estimate (about 3.6 bytes per token).
- **Profiles**: save and load custom rules per project (stored in this browser), export and import as `.slimzip.json`, and start from an existing `.gitignore`. Imported profiles are validated, and can never bring back a file removed as a secret.
- **Dry run**: see exactly which files will be included, which get redacted or processed, before anything is zipped. Proposed redactions are individually reviewed in the Secrets check.
- **Before/after report**: original vs final size, where the space went, a comparison with past sizes of the same project, and a shareable summary card (PNG) or text. The project name is only included if you tick the box.
- **Polish**: dark and light mode, skeleton and squeeze loading animations, a completion moment with a soft chime you can mute, reduced-motion support, skip link, ARIA labels and focus handling.

## Browser support

Chrome, Edge and Brave use the File System Access API and scan large projects fastest. Firefox and Safari work through drag-and-drop or the folder picker (`webkitdirectory`). Image processing requires `OffscreenCanvas` and `createImageBitmap`; if either is unavailable, choose "Keep" for images.

## Setup

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (rules, secrets, size calculator, auto-fit, split, profiles ...)
npm run build      # type-check and production build into dist/
npm run preview
```

## Architecture

```
src/
  core/                 framework-free, reusable by a future CLI (npx slimzip)
    scanner/  tree/  rules/  size/  secrets/  images/  zipper/
    autofit.ts  split.ts  projectMap.ts  singleFile.ts
    profile.ts  history.ts  report.ts  tokens.ts  limits.ts
  workers/              scan, zip, secrets, images, single-file
  services/             browser glue: folder input, worker clients, summary card, downloads
  stores/               Pinia: project, secrets, profiles
  components/           UI
  composables/          theme, sound
tests/core/             Vitest
public/                 theme-init.js, _headers (security headers)
```

Design rules: your files are only ever read; sizes shown before zipping are estimates and the real size is measured after; anything that could leak a secret is checked before a zip is built.

## Deploy for free

SlimZip is a static site. Build command `npm run build`, output directory `dist`. No environment variables, no server.

**Vercel**
1. Push the repo to GitHub, then "Add New Project" on vercel.com and import it.
2. Framework preset: Vite (detected). `vercel.json` already sets the headers.
3. Deploy.

**Netlify**
1. "Add new site", "Import an existing project", pick the repo.
2. Build command `npm run build`, publish directory `dist` (also in `netlify.toml`).
3. Deploy. Headers come from `public/_headers`.

**Cloudflare Pages**
1. Workers and Pages, Create, Pages, connect the repo.
2. Framework preset: Vite, build command `npm run build`, output `dist`.
3. Deploy. Headers come from `public/_headers`.

After deploying, open the browser dev tools Network tab while slimming a project: you should see no requests leave the page.

## Roadmap

- CLI: `npx slimzip` reusing `/core` (scanner, rules, secrets, zipper, map)
- VS Code extension: slim the open workspace from the command palette
- GitHub Action: build a slim archive on every release and attach it
- Parse more manifests (`go.mod`, `Cargo.toml`, `pubspec.yaml`) for the project map
- Negation support (`!pattern`) in custom rules and `.gitignore` import
