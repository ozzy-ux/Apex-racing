import { useEffect, useRef, useState } from 'react';
import {
  CircuitViewer,
  type CameraPresetId,
  type CircuitStats,
} from './scene/CircuitViewer';
import type { LightingMood } from './scene/lighting';
import { ControlDock } from './components/ControlDock';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<CircuitViewer | null>(null);

  const [activePreset, setActivePreset] = useState<CameraPresetId>('overview');
  const [mood, setMood] = useState<LightingMood>('golden');
  const [wireframe, setWireframe] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [stats, setStats] = useState<CircuitStats | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const viewer = new CircuitViewer(el);
    viewerRef.current = viewer;
    setStats(viewer.getStats());

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === 'h') {
        setCollapsed((prev) => !prev);
      } else if (key === 'r') {
        setActivePreset('overview');
        viewer.resetCamera();
      } else if (key === '1') {
        setActivePreset('overview');
        viewer.setCameraPreset('overview');
      } else if (key === '2') {
        setActivePreset('grid');
        viewer.setCameraPreset('grid');
      } else if (key === '3') {
        setActivePreset('turn1');
        viewer.setCameraPreset('turn1');
      } else if (key === '4') {
        setActivePreset('scurves');
        viewer.setCameraPreset('scurves');
      } else if (key === '5') {
        setActivePreset('pitlane');
        viewer.setCameraPreset('pitlane');
      } else if (key === '6') {
        setActivePreset('asphalt');
        viewer.setCameraPreset('asphalt');
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      viewer.dispose();
      viewerRef.current = null;
    };
  }, []);

  const handleSelectPreset = (id: CameraPresetId) => {
    setActivePreset(id);
    viewerRef.current?.setCameraPreset(id);
  };

  const handleSelectMood = (nextMood: LightingMood) => {
    setMood(nextMood);
    viewerRef.current?.setMood(nextMood);
  };

  const handleToggleWireframe = () => {
    setWireframe((prev) => {
      const next = !prev;
      viewerRef.current?.setWireframe(next);
      return next;
    });
  };

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#0e1116]"
      data-preset={activePreset}
      data-mood={mood}
    >
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Minimal top-left editorial spec badge */}
      <header className="pointer-events-none fixed left-4 top-4 z-10 flex flex-col gap-1 rounded-md border border-white/15 bg-[#0e1116]/85 px-3.5 py-2.5">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-sm font-semibold tracking-wide text-white">
            Apex Valley Circuit
          </h1>
          <span className="font-mono-tech text-[10px] font-medium uppercase tracking-widest text-[#e06553]">
            Step 05
          </span>
        </div>
        <p className="text-[11px] text-zinc-300">
          3D Forest, Shrubs, Grass Tufts &amp; Boulders
          {stats ? (
            <span className="font-mono-tech ml-2 text-zinc-400">
              {stats.totalLengthMeters}m · Δ{stats.elevationGainMeters}m
            </span>
          ) : null}
        </p>
      </header>

      {/* Subtle bottom-left orbit hint only on wider viewports */}
      <div className="pointer-events-none fixed bottom-4 left-4 z-10 hidden text-[11px] text-zinc-200/80 drop-shadow md:block">
        Drag to orbit · Scroll to zoom · H toggle dock
      </div>

      {/* Unified collapsible bottom control dock */}
      <ControlDock
        activePreset={activePreset}
        mood={mood}
        wireframe={wireframe}
        collapsed={collapsed}
        onSelectPreset={handleSelectPreset}
        onSelectMood={handleSelectMood}
        onToggleWireframe={handleToggleWireframe}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
      />
    </main>
  );
}
