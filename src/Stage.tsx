import React from 'react';
import { StageOverlay } from './cards/StageOverlay';
import { PortfolioCanvas } from './scene/PortfolioCanvas';

/** The 3D site. Loaded on its own, so the static page never downloads any of it. */
export default function Stage() {
  return (
    <>
      <PortfolioCanvas />
      <StageOverlay />
    </>
  );
}
