import React from 'react';
import { usePortfolioStore } from '../core/store';

/** Covers the stage until the scene is ready, from before the 3D code itself has arrived. */
export const LoadingScreen: React.FC = () => {
  const isLoaded = usePortfolioStore((s) => s.isLoaded);
  const loadProgress = usePortfolioStore((s) => s.loadProgress);
  const name = usePortfolioStore((s) => s.config.site.name);
  if (isLoaded) return null;

  return (
    <div className="fixed inset-0 z-50 bg-surface text-paper flex flex-col items-center justify-center gap-4 pointer-events-auto">
      <p className="text-3xl font-display">{name}</p>
      <div
        role="progressbar"
        aria-label="Loading the 3D portfolio scene"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(loadProgress)}
        className="w-56 h-1 bg-paper/15 overflow-hidden"
      >
        <div
          className="h-full bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${loadProgress}%` }}
        />
      </div>
    </div>
  );
};
