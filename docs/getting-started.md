# Getting Started

Welcome to the **3D Character Portfolio Template**. This guide walks you through running, testing, and customizing your spatial portfolio.

## Prerequisites

- **Node.js** 22+ (the tests run with `npx tsx --test src/core/*.test.ts`)
- **npm** 10+

## Installation & Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in any modern desktop browser with WebGL2 support.

## Editing Your Portfolio Content

All site copy, theme colors, bone mappings, poses, hotspots, skills, projects, social links, and timeline entries live in a single Zod-validated file:

- `src/config/portfolio.config.ts`

### Using the Live In-Scene Studio Editor (`E`)

While running `npm run dev`:
1. Press `E` (or click **Studio Editor (E)** in the bottom dock).
2. **Inline Text Editing**: Click any title, subtitle, or description on an open hotspot card to edit it directly in place.
3. **Camera Capture**: Orbit the 3D viewport by dragging on the canvas, switch to the **Camera** tab in the editor, and click **Capture Camera**. Click **Preview Fly-To** to watch the Catmull-Rom spline camera transition.
4. **Pose Sculpting**: Switch to the **Poses** tab, pick any skeleton joint (e.g., `head`, `upperArmR`, `forearmR`, `thighL`), and drag the X/Y/Z Euler sliders while watching the mannequin update in real time.
5. **Save to Disk**: Open the **Save/IO** tab and click **Save to Config File** to persist your changes directly to `src/config/portfolio.config.ts`.
