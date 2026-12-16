# SlimZip

Pack a software project into a small, AI-friendly zip. Everything runs in your browser. No file is uploaded anywhere.

**Status: Phase 1 of 6** (scaffold, folder scan, file tree)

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

## Architecture

```
src/
  core/                 framework-free, reusable by a future CLI (npx slimzip)
    types.ts  format.ts
    rules/skipDirs.ts   folders never scanned
    scanner/            handleScanner (FS Access API), fileListScanner (fallback)
    tree/               buildTree, selection (exclude-set model), flatten (virtual rows), topFiles
  workers/scan.worker.ts
  services/             browser glue: folderInput, dropReader, scanClient
  stores/project.ts     Pinia store (shallowRef for large structures)
  components/           StepHeader, DropZone, FileTree, SummaryPanel, TopFiles, ...
tests/core/             Vitest
```

Selection is stored as a set of excluded paths. A node is out of the zip if it or any ancestor is in the set, which keeps toggling a huge folder O(1).

## Roadmap

1. Phase 1: scaffold, scan, tree (done)
2. Phase 2: presets, exclusions, size meter and limit selector
3. Phase 3: zipping in a worker and download
4. Phase 4: secret scanner, PROJECT_MAP.md
5. Phase 5: auto-fit, image compression, split mode
6. Phase 6: profiles, report, polish, tests
7. Later: CLI (`npx slimzip`), VS Code extension, GitHub Action

## Deploy for free

Build command `npm run build`, output directory `dist`. Works as-is on Vercel, Netlify and Cloudflare Pages (import the Git repo and accept the Vite defaults).
