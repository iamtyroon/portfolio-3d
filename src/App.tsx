import React, { Suspense, useEffect, useState } from 'react';
import { usePortfolioStore } from './core/store';
import { LoadingScreen } from './cards/LoadingScreen';
import { StaticPortfolioFallback } from './fallback/StaticPortfolioFallback';

const Stage = React.lazy(() => import('./Stage'));

// Development-only Live Editor: tree-shaken completely from production builds
const DevLiveEditor = import.meta.env.DEV
  ? React.lazy(() =>
      import('./editor/LiveEditorPanel').then((m) => ({
        default: m.LiveEditorPanel,
      }))
    )
  : null;

function checkWebGLAvailable(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    // three.js needs WebGL 2; old GPUs and the first Raspberry Pis only have WebGL 1
    const gl = canvas.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export function App() {
  const webglLost = usePortfolioStore((s) => s.webglLost);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [webglSupported] = useState<boolean>(() => checkWebGLAvailable());

  useEffect(() => {
    const onResize = () => {
      setIsMobileViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (isMobileViewport) {
    return <StaticPortfolioFallback hint="Open on a desktop browser for the interactive 3D version." />;
  }

  if (!webglSupported || webglLost) {
    return <StaticPortfolioFallback />;
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden">
      <Suspense fallback={null}>
        <Stage />
      </Suspense>
      <LoadingScreen />
      {import.meta.env.DEV && DevLiveEditor && (
        <Suspense fallback={null}>
          <DevLiveEditor />
        </Suspense>
      )}
    </div>
  );
}

export default App;
