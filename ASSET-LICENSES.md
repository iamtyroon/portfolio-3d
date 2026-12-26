# Bundled Asset Licenses & Sourcing Provenance

Every 3D model, audio clip, and typography asset bundled in this repository is either **CC0 1.0 Universal (Public Domain)**, **Self-Made (CC0)**, or **SIL Open Font License 1.1**, and is 100% self-hosted in `public/` for zero-network offline keynote reliability.

---

## 1. 3D Models (`public/models/`)

| File | Triangle Count | Size | Author / Source | License | Download / Build Date |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `public/models/mannequin.glb` | 13,744 tris | 786.5 KB | **Quaternius** — *Universal Animation Library* (`AnimationLibrary_Godot_Standard.glb`, pruned to `Mannequin` mesh + 53-bone universal humanoid rig with full finger bones + `Sitting_Idle_Loop` and `A_TPose`). Source: `https://quaternius.com/packs/universalanimationlibrary.html` / OpenGameArt mirror `https://opengameart.org/content/universal-animation-library` | **CC0 1.0 Universal** (`https://creativecommons.org/publicdomain/zero/1.0/`) | 2026-10-19 |
| `public/models/journey.json` | — | 241 KB | **Quaternius** — *Universal Animation Library*: `Sitting_Exit` and `Walk_Loop`, joined and foot-locked via `scripts/build-journey-motion.mts`. Source: `https://opengameart.org/content/universal-animation-library` | **CC0 1.0 Universal** (`https://creativecommons.org/publicdomain/zero/1.0/`) | 2026-12-24 |
| `public/models/throne.glb` | 14,874 tris | 700 KB | **Self-Made** — built by `tools/build_throne.py`. | **CC0 1.0 Universal** (Self-authored) | 2026-12-24 |
| `public/models/props.glb` | 60 tris | 6.4 KB | **Self-Made** — Procedural Glasses (`Prop_Glasses`) and Smartphone (`Prop_Phone`) prop meshes enhanced in `src/scene/propsBuilder.ts`. | **CC0 1.0 Universal** (Self-authored) | 2026-10-19 |

---

## 2. Audio Assets (`public/audio/`)

Unless noted, sound effects are procedurally synthesized in `scripts/build-audio.mjs` as 16-bit 22.05kHz PCM WAV files and dedicated to the public domain (**CC0 1.0**):

| File | Size | Description | License | Date |
| :--- | :--- | :--- | :--- | :--- |
| `public/audio/click.wav` | 3.5 KB | Tactile woody marimba/clay UI click | **CC0 1.0 Universal** (Self-made) | 2026-10-19 |
| `public/audio/whoosh.wav` | 28.0 KB | Filtered air sweep for Catmull-Rom drone camera flights | **CC0 1.0 Universal** (Self-made) | 2026-10-19 |
| `public/audio/card-fan.wav` | 18.1 KB | Multi-impulse playing-card fan riffle | **CC0 1.0 Universal** (Self-made) | 2026-10-19 |
| `public/audio/slam.wav`, `public/audio/splash.wav` | 16-bit mono | `impact-deep-hard` and `props-splash` from **SFX Kit by Wyzowl** (`https://github.com/wyzowl/sfx-kit`), resampled | **CC0 1.0 Universal** | 2026-12-24 |

---

## 3. Self-Hosted Fonts (`public/fonts/`)

| File | Family & Weight | Source | License | Date |
| :--- | :--- | :--- | :--- | :--- |
| `public/fonts/archivo.woff2`, `archivo-italic.woff2` | Archivo variable (weight 100–900, width 62–125%), upright and italic | Omnibus-Type, `https://github.com/Omnibus-Type/Archivo` | **SIL Open Font License 1.1** | 2026-12-24 |
