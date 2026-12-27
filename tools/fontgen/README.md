# Calligraphy Font Generator (`ArthurHsuSkeletonKai` / 徐阿舍硬筆楷書體)

Standalone TypeScript (Node.js 20+) utility that compiles vectorized `data/{4..9}/*.json`
characters from `arthurhsu/calligraphy` into installable OpenType (`.otf`), TrueType (`.ttf`),
and web (`.woff2`) fonts named **徐阿舍硬筆楷書體** (`ArthurHsuSkeletonKai`).

## Prerequisites

- Node.js 20+ and npm

## Usage

```bash
cd tools/fontgen
npm install

# Run type checks and unit/integration tests
npm run typecheck
npm test

# Validate data/*.json tags without building font binaries
npm run report

# Build .otf, .ttf, .woff2, build-report.json, and specimen.html into dist/
npm run generate
```

### CLI Options

```bash
npx tsx src/cli.ts build \
  --config config/arthurhsuskeletonkai.json \
  --data ../../data \
  --out dist \
  --stroke-width 16
```

## Glyph Selection Rules

- Uses strictly vectorized `data/{4..9}/*.json` assets (`assets/*.png` are never used).
- Requires the `楷` script style tag.
- Excludes any glyph tagged `改` (needs revision).
- Prefers standard Traditional Chinese glyphs (no `異`, `日`, or `簡`), ranking `優` ahead of
  untagged `楷` glyphs.
- **Strict variant-only check:** if any character has only variant `楷` glyphs (`異`, `日`, `簡`)
  and no plain Traditional `楷` glyph, the build highlights all offending characters and exits
  with status code `2` so the source files can be corrected.

## Outputs (`dist/`)

- `ArthurHsuSkeletonKai-Regular.otf` — PostScript CFF OpenType font (cubic curves)
- `ArthurHsuSkeletonKai-Regular.ttf` — TrueType font (quadratic curves via `cu2qu`)
- `ArthurHsuSkeletonKai-Regular.woff2` — Compressed web font
- `specimen.html` — Interactive waterfall, horizontal + vertical (`直排`) proof sheet
- `build-report.json` — Coverage counts, skipped character list, and output sizes
