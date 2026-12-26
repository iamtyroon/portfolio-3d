# Interactive 3D Character Portfolio

An open-source, **Persona 5 + Spider-Verse cel-shaded** interactive 3D developer portfolio template. Edit `src/config/portfolio.config.ts` to make it yours.

Instead of a traditional navbar, an articulated matte-clay mannequin lounges on a brutalist concrete throne with a slow orbital ring behind it. Clicking the spots that pulse in his skin as the cursor comes near, a section name beside him, or keys `1`–`5` triggers a **pose-anticipation sequence**: the mannequin shifts its posture and turns its head toward where the camera is going (`t = 0.0s`) *before* the camera launches (`t = 0.2s`) along a curved Catmull-Rom drone path with exponential in-out easing.

---

## 5-Minute Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (Port 3000)
npm run dev

# 3. Run the deterministic core unit test suite
npx tsx --test src/core/*.test.ts

# 4. Build for production (strips the live in-scene editor)
npm run build
```

### Personalize in 3 Steps
1. **Press `E` in development mode** to open the **Live Studio Scene Editor**.
2. Click directly on any card heading or bio paragraph in the 3D scene to edit text inline, drag sliders to adjust pose bone rotations or camera spline timings, or orbit the camera and click **Capture Camera**.
3. Click **Save to Config File** in the `Save/IO` tab — the Vite dev-server plugin writes your validated configuration directly to `src/config/portfolio.config.ts`.

---

## Stage & Keynote Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `1` | **Head → Interview** (Pick a question: he answers it, with his own reaction and camera angle for each) |
| `2` | **Phone → Socials & Contact** (phone in his left hand; tap it and its screen docks at the side with working apps) |
| `3` | **Hand → Projects** (Palm-up gesture with interactive 3D playing-card fan) |
| `4` | **Foot → Journey** (he rises, the throne sinks into the ground, and as he walks on his earlier selves stay behind him, one per `timeline` entry) |
| `5` | **Throne → Skills** (the camera rises above him, he slams his fist on the throne, and a map of your `skills` bursts out over the floor in ink; switch between graph, tree and bars, tie one project's skills into a star, or drop from a skill straight to a project's card) |
| `←` / `→` | Cycle through the 3D playing cards in **Hand → Projects**; step back and forward in time in **Foot → Journey** (so do the wheel, a swipe, and the markers) |
| Drag, wheel, `+` / `-` / `0` | Pan, zoom and reset the skill map. `Tab` and the arrow keys walk through it, `Enter` opens |
| `Esc` | One step back in the skill map, else reverse transition back to the **Home View** in `1.2s` |
| `M` | Toggle self-hosted CC0 procedural sound design (muted by default) |
| `E` | Toggle **Live Studio Editor** (Development mode only; stripped in production builds) |

---

## Slow Machines

The scene times this GPU as it loads and picks one of four quality tiers, then steps down while frames stay under about 30 fps (`src/core/quality.ts`). The lower tiers draw fewer pixels, no shadows, less dust and simpler materials.

- Add `?quality=minimal` (or `low`, `medium`, `high`) to the address to try a tier.
- Without WebGL 2 (a Raspberry Pi 3, Zero or older, and very old graphics cards) visitors get the static page, which never downloads the 3D code or models.

## Repository Layout

```text
├── public/
│   ├── audio/               # Self-hosted CC0 PCM WAV sound effects
│   ├── fonts/               # Self-hosted font (Archivo)
│   └── models/              # Optimized CC0 GLB models (mannequin.glb, props.glb) and throne.glb (built by tools/build_throne.py)
├── scripts/
│   ├── build-journey-motion.mts # Bakes the Journey's rise and walk into public/models/journey.json
│   └── build-audio.mjs      # Procedural CC0 WAV audio synthesizer
├── src/
│   ├── core/                # Pure, unit-tested cameraSystem, poseEngine, hotspotRunner, skillLayout, quality tiers
│   ├── scene/               # Isolated Three.js WebGL canvas, Spider-Verse cel shaders & props
│   ├── cards/               # Accessible HTML overlay cards & SVG leader lines
│   ├── editor/              # Development-only Live Studio Editor (tree-shaken in production)
│   ├── config/              # Zod schema (schema.ts), single source of truth (portfolio.config.ts)
│   └── fallback/            # Editorial static view for mobile screens (<768px) or browsers without WebGL 2
└── docs/                    # Step-by-step customization guides
```

## Documentation Guides

- [Getting Started](docs/getting-started.md)
- [Swap Your Character (Using a Bone Map)](docs/swap-your-character.md)
- [Add or Customize a Hotspot](docs/add-a-hotspot.md)
- [Edit Your Skill Graph](docs/edit-your-skills.md)
- [Production Deployment & Keynote Offline Checklist](docs/deploy.md)
