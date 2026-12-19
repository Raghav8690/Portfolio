# Rahul Singh Rajpurohit — 3D Ocean Portfolio

A sail-the-projects portfolio: one low-poly speedboat (student at the helm, foam wake
and spray underway), one ocean, **11 islands — 8 project
islands plus About, Experience and Certifications**. Sail near an island and its card
opens. A clickable chart (bottom-left) plots every island. Prefer a list? The full
text portfolio at [`/list.html`](#listhtml--plain-text-fallback) has everything.

**Live stack:** Vite + TypeScript + vanilla three.js (Water & Sky examples) + GSAP.
No React. Static build — deploy anywhere, defaults to Cloudflare Pages.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
```

## Build & deploy (Cloudflare Pages)

```bash
npm run build      # -> dist/  (also regenerates list.html from the data file)
npm run preview    # smoke-test the production build locally
```

Cloudflare Pages settings: build command `npm run build`, output directory `dist`,
framework preset "Vite". No server, env vars or redirects needed (`base: '/'`).

## Content is one file

Everything shown — 3D island cards *and* the list page — comes from
[`src/data/portfolio.json`](src/data/portfolio.json) (extracted from the resume +
project notes). To add/edit a project, edit that JSON. `list.html` is generated
from it by [`scripts/generate-list.mjs`](scripts/generate-list.mjs) on every build,
so the two views can never drift apart. Don't edit `list.html` by hand.

**Still yours to add:** per-project GitHub/demo URLs (cards currently link to the
GitHub profile), a LinkedIn URL, and project screenshots if/when you want them.

## How it works

| File | Role |
|---|---|
| `index.html` + `src/main.ts` | 3D scene: ocean (`Water`), sky (`Sky`), boat, islands, HUD, project card |
| `src/data/portfolio.json` | Single source of truth for all content |
| `list.html` (generated) + `src/list.ts` | Plain-HTML full portfolio — SEO + no-WebGL + reduced-motion target |
| `public/textures/waternormals.jpg` | Water normal map (three.js example asset, MIT) |
| `public/resume.pdf` | Resume download (converted from the uploaded .docx) |

**Controls:** click/tap the water or the chart to sail there · drive it like a boat:
`W`/`↑` throttle, `S`/`↓` brake & reverse, `A`/`D` or `←`/`→` steer only (they turn
the boat, never strafe) · the camera chases behind the boat and swings as you turn
(drag to look around; it re-acquires the chase view after a moment) · scroll to zoom ·
"Sail to" menu or island labels jump the boat to an island · `Esc` closes the card.

**Accessibility & fallbacks:** if the visitor prefers reduced motion, or WebGL is
unavailable, the 3D page immediately redirects to `/list.html`. The list page is
real semantic HTML with meta/OG tags and works with no JavaScript at all.

## A note on the 3D models

Kenney's site blocks direct asset downloads (HTTP 403), so — instead of hot-linking
or shipping unlicensed files — the boat and islands are built procedurally in code
(`src/main.ts`) in the same flat-shaded low-poly style, each island tinted with its
project accent colour and a different tree/prop combination. Result: zero model
downloads, nothing to license-check. If you later download a Kenney/Quaternius pack
yourself, dropping in a `GLTFLoader` swap is a small, contained change.

## Bundle

`dist/` ≈ 570 KB JS (three.js + GSAP, code-split into a cacheable `vendor` chunk;
gzipped ≈ 160 KB) + 6 KB CSS. The list page ships ~0.15 KB of JS.

## Data provenance

Name, contact, experience, skills, education and certifications come from the
resume; the six detailed project write-ups (LocalLens, Smart Detection,
LegalShield, Research Literature Agent, SmartStockTrend, Nirikshak.AI) from
`portfolio-projects.md`; GameHub and the LangGraph capstone from the resume's
project list.
