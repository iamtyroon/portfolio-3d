# Production Deployment & Keynote Offline Checklist

## Building for Production

```bash
# Type-check and build optimized static bundle into dist/
npm run build

# Preview production build locally
npm run preview
```

### What `npm run build` Does
- Validates `src/config/portfolio.config.ts` against the Zod schema.
- Tree-shakes and strips `src/editor/LiveEditorPanel.tsx` (`import.meta.env.DEV` is `false` in production).
- Bundles all self-hosted `.woff2` fonts, `.glb` models, and `.wav` audio files into `dist/` with zero external CDN URLs.

## Deploying to Static Hosts (Vercel, Netlify, Cloudflare Pages, GitHub Pages)

- **Build command**: `npm run build`
- **Output directory**: `dist`
- **Node version**: `22.x`

## Stage Keynote Checklist

1. Load the site once before walking on stage; verify all 1.5 MB of GLBs and 190 KB of fonts are cached locally.
2. Use keys `1` through `5` to trigger each hotspot's pose-anticipated camera move, `←` / `→` to cycle project cards in the mannequin's hand, and `Esc` to return to the low-angle Home View.
