# SlimZip

Pack a software project into a small, AI-friendly zip. Everything runs in your browser. No file is uploaded anywhere.

**Status: Phase 5 of 6** (scan, tree, presets, meter, zip, secrets, PROJECT_MAP.md, auto-fit, images, split mode)

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests for the core
npm run build    # type-check + production build
```

## What works now

- Drop a folder or use "Choose folder". Chromium uses the File System Access API inside a Web Worker. Firefox and Safari fall back to drag-and-drop entries or `<input webkitdirectory>`.
- `node_modules`, `.git`, `.next`, `.nuxt`, `venv` and similar folders are skipped at the directory level. Their contents are never listed; their size is sampled (up to 2,000 files) and shown as a lower bound (`≥`) when the sample budget is hit.
- Virtualized file tree with size, percentage, a size band behind each row, tri-state include/exclude checkboxes, search, and sort by size or name.
- Keyboard: Tab to the tree, then arrows to move, Right/Left to expand/collapse, Space or Enter to include/exclude.
- Top 10 biggest files, live "goes into the zip" total, dark and light theme.
- Friendly errors for permission denied, empty folders and unreadable files.

## Phase 2 additions

- **Smart presets** for Vue, React, Next.js, Nuxt, Angular, Laravel, Django/Python, Flutter, Node/Express, Android, iOS, .NET, Go and Rust. Detection looks at file and folder names only (never contents) and applies matching presets automatically. Any other preset can be switched on by hand.
- **Always-on groups**: "Clutter" (.DS_Store, *.log, .idea, .vscode, coverage) and "Lock files" (optional toggle, on by default). Source files, package.json and config files are never matched by any rule.
- **Rule syntax** (gitignore-style): `dist/` any folder at any depth, `/dist/` root only, `a/b/` anchored, `*.log`, `**`, `?`. The same engine will read `.gitignore` in Phase 6.
- **Size meter** with Claude 25 MB, custom MB, or no limit. Green fits, yellow within 15% of the limit, red over. It shows the *estimated zipped* size (text is assumed to compress to about 28%, images and archives to about 100%). The real size is measured in Phase 3.
- Excluded rows show which rule removed them ("excluded by Vue"). Manual checkbox changes survive toggling a preset.

## Phase 3 additions

- **Create zip** streams every included file into a zip inside a Web Worker (fflate), one file at a time, so memory stays near the size of the output and the UI never freezes. Cancel any time.
- Text is deflated; images, fonts, PDFs and archives are stored as-is (re-compressing them gains nothing).
- The original structure is preserved under a wrapper folder named after your project. Files are only read, never modified.
- A file that cannot be read is skipped and listed on the result screen instead of failing the whole zip.
- The result screen judges the **real** zip size against your limit (green, yellow or red) and shows original size, percent saved, files in the zip and files left out. "Back to review" discards the zip so you can exclude more.
- Chromium re-opens files from the chosen folder at zip time; Firefox and Safari keep `File` references captured during the scan.

## Phase 4 additions

- **Secrets scanner** (runs in a Web Worker, read-only). It flags `.env` files, SSH keys, keystores and credential files by name, and looks inside text files for AWS, GitHub, Slack, Stripe, Google and `sk-` keys, JWTs, private key blocks, database connection strings, passwords inside URLs, secret-looking assignments (name plus entropy) and high-entropy strings. Placeholders (`your-key-here`, `${VAR}`, `process.env.X`), git hashes and npm integrity strings are ignored.
- **Masked everywhere.** Findings keep only a masked preview such as `AKI•••• (20 chars)`; the full value is never stored in state or shown.
- **Per-file decision**: Remove file, Redact values (`***REDACTED***`) or Keep as is, plus "Redact all" / "Remove all". Defaults are protective: `.env` and key files are removed, other files get their values redacted. `.env` redaction keeps the variable names. Redaction happens on the fly while zipping; your files are never written to.
- Re-including a folder triggers a scan of the newly included files, and the zip waits for the scan to finish, so unchecked files cannot slip in.
- **PROJECT_MAP.md** is added to the zip (toggle on the review screen): overview, tech stack, notable libraries, package.json / composer.json scripts and dependencies, entry points, a depth-limited structure of what is in the zip, a table of everything left out and why, and a list of redacted or removed files. The map is itself passed through redaction. If the project already has a `PROJECT_MAP.md`, the generated one is named `PROJECT_MAP.slimzip.md`.

## Phase 5 additions

- **Auto-fit** removes the lowest-value files until the *estimated* zip fits (target: 95% of the limit). Order: video/audio, binaries, archives, logs, source maps and minified files, then images, fonts, PDFs, datasets and test fixtures, then tests and docs. Inside a tier the biggest files go first, so the fewest files are removed. Source code, manifests, config files and READMEs are never touched; if that is not enough, it says so. Everything removed is listed by reason, shows up in PROJECT_MAP.md, and **Undo** restores it.
- **Images** (per project): Keep, Compress, Downscale or Placeholder. Compress and Downscale re-encode through the canvas (OffscreenCanvas in a worker) to WebP or JPEG with a quality slider; Downscale also caps the longest side. Re-encoded files get a new extension, and a file is never replaced by a bigger one. Placeholder swaps each image for a tiny same-named tile. Original names and dimensions are recorded in PROJECT_MAP.md. Images under 20 KB and non-raster files (SVG, GIF, ICO) are left alone. Browsers that cannot encode WebP fall back to JPEG.
- **Split mode** produces Part 1, Part 2... each under the limit. Folders are grouped into logical areas (Config, Frontend, Backend, Mobile, Tests, Docs, Assets, Source) so related code stays together, and config and manifests always land in Part 1. Oversized folders are broken into sub-folders, then single files. Every part carries its own PROJECT_MAP.md with a table of all parts. Because sizes are estimated, each real part is measured, and if one is over the limit the split is retried with more headroom (up to 3 attempts).
- The meter now reflects the chosen image mode, and the secrets scan, redaction and image processing all run before any part is built.

## Architecture

```
src/
  core/                 framework-free, reusable by a future CLI (npx slimzip)
    types.ts  format.ts
    rules/              skipDirs, matcher, presets, detect, groups
    size/estimate.ts    compressed-size estimator
    limits.ts           limit config and meter state
    scanner/            handleScanner (FS Access API), fileListScanner (fallback)
    secrets/            detectors, entropy, file rules, scan + redact, redactingSource
    autofit.ts          value tiers and the auto-fit planner
    split.ts            domain grouping and bin-packing into parts
    images/plan.ts      image modes, size estimates, replacement source
    projectMap.ts       PROJECT_MAP.md generator
    zipper/             zipFiles (streaming, source-agnostic), browser sources
    tree/               buildTree, selection (exclude-set model), flatten (virtual rows), topFiles
  workers/              scan, zip, secrets and images workers
  services/             browser glue: folderInput, dropReader, scanClient
  stores/project.ts     Pinia store (shallowRef for large structures)
  components/           StepHeader, DropZone, FileTree, SummaryPanel, TopFiles, ...
tests/core/             Vitest
```

Selection is stored as a set of excluded paths. A node is out of the zip if it or any ancestor is in the set, which keeps toggling a huge folder O(1).

## Roadmap

1. Phase 1: scaffold, scan, tree (done)
2. Phase 2: presets, exclusions, size meter and limit selector (done)
3. Phase 3: zipping in a worker and download (done)
4. Phase 4: secret scanner, PROJECT_MAP.md (done)
5. Phase 5: auto-fit, image compression, split mode (done)
6. Phase 6: profiles, report, polish, tests
7. Later: CLI (`npx slimzip`), VS Code extension, GitHub Action

## Deploy for free

Build command `npm run build`, output directory `dist`. Works as-is on Vercel, Netlify and Cloudflare Pages (import the Git repo and accept the Vite defaults).
