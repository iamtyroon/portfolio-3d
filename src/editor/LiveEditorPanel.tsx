import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Download,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { HotspotId, PortfolioConfigSchema, Vec3 } from '../config/schema';
import { usePortfolioStore } from '../core/store';
import { SkillsEditor } from './SkillsEditor';

export const LiveEditorPanel: React.FC = () => {
  const {
    config,
    editorOpen,
    editorTab,
    activeHotspot,
    selectedBoneForGizmo,
    saveStatus,
    toggleEditor,
    setEditorTab,
    setSelectedBoneForGizmo,
    updateConfig,
    resetConfigToDefault,
    saveConfigToDisk,
    captureCurrentCameraToHotspot,
    updatePoseBoneEuler,
    updateHotspotSocketOffset,
    selectHotspot,
  } = usePortfolioStore();

  const [importJsonText, setImportJsonText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  if (!editorOpen) return null;

  const targetHotspotId: HotspotId = activeHotspot || 'glasses';
  const currentHotspot =
    config.hotspots.find((h) => h.id === targetHotspotId) || config.hotspots[0];
  const activePoseId = activeHotspot ? currentHotspot.poseId : 'base';
  const currentPoseMap = config.poses[activePoseId] || {};
  const currentBoneEuler: Vec3 = currentPoseMap[selectedBoneForGizmo] || [0, 0, 0];

  const moveItem = <T,>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= arr.length) return arr;
    const copy = [...arr];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    return copy;
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'portfolio.config.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = () => {
    setImportError(null);
    try {
      const parsed = JSON.parse(importJsonText);
      const valid = PortfolioConfigSchema.parse(parsed);
      updateConfig(() => valid);
      setImportJsonText('');
    } catch (err) {
      setImportError((err as Error).message || 'Invalid JSON config');
    }
  };

  return (
    <aside
      aria-label="Live Studio Scene Editor"
      className="fixed top-20 left-6 bottom-20 w-[410px] z-40 bg-[#121113]/98 text-paper border-2 border-[#121010] shadow-[10px_10px_0px_#121010] rounded-xl flex flex-col overflow-hidden pointer-events-auto"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-surface border-b border-zinc-800 flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-sans [font-stretch:75%] font-bold text-accent-2">
            DEV STUDIO EDITOR · LIVE SCENE DIRECTOR
          </div>
          <div className="text-xs font-sans [font-stretch:75%] text-zinc-400">
            Click any card text inline to edit · Auto-saved to draft
          </div>
        </div>
        <button
          type="button"
          onClick={toggleEditor}
          aria-label="Close Studio Editor"
          className="p-1.5 rounded bg-zinc-800 hover:bg-accent text-zinc-300 hover:text-paper cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-6 gap-1 p-2 bg-ink border-b border-zinc-800 text-xs font-sans [font-stretch:75%]">
        {(
          [
            ['content', 'Items'],
            ['camera', 'Camera'],
            ['poses', 'Poses'],
            ['skills', 'Skills'],
            ['theme', 'Theme'],
            ['io', 'Save/IO'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setEditorTab(id)}
            className={`py-1.5 rounded font-semibold transition-colors cursor-pointer ${
              editorTab === id
                ? 'bg-accent-2 text-ink'
                : 'bg-surface text-zinc-400 hover:text-paper'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
        {/* TAB 1: STRUCTURE & ITEMS (Hotspots, Projects, Socials, Timeline) */}
        {editorTab === 'content' && (
          <div className="space-y-5">
            {/* Reorder Hotspots */}
            <div>
              <div className="font-sans [font-stretch:75%] font-bold text-zinc-300 mb-2">
                HOTSPOTS ORDER ({config.hotspots.length})
              </div>
              <div className="space-y-1.5">
                {config.hotspots.map((hs, idx) => (
                  <div
                    key={hs.id}
                    className="flex items-center justify-between gap-2 p-2 rounded bg-surface border border-zinc-800"
                  >
                    <button
                      type="button"
                      onClick={() => selectHotspot(hs.id)}
                      className="text-left font-sans [font-stretch:75%] font-semibold text-paper hover:text-accent-2 truncate cursor-pointer"
                    >
                      [{hs.shortcutKey}] {hs.label}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Move ${hs.label} up`}
                        onClick={() =>
                          updateConfig((d) => {
                            d.hotspots = moveItem(d.hotspots, idx, -1);
                            return d;
                          })
                        }
                        className="p-1 bg-zinc-800 hover:bg-zinc-700 rounded cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${hs.label} down`}
                        onClick={() =>
                          updateConfig((d) => {
                            d.hotspots = moveItem(d.hotspots, idx, 1);
                            return d;
                          })
                        }
                        className="p-1 bg-zinc-800 hover:bg-zinc-700 rounded cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Add / Remove / Reorder Projects */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-sans [font-stretch:75%] font-bold text-zinc-300">
                  3D HAND PLAYING CARDS ({config.projects.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((d) => {
                      d.projects.push({
                        id: `proj-${Date.now()}`,
                        title: 'New Spatial Experiment',
                        subtitle: 'Custom WebGL Prototype',
                        year: '2026',
                        role: 'Lead Engineer',
                        summary: 'Interactive 3D showcase added via Live Studio Editor.',
                        impactMetric: '60 FPS locked',
                        tech: ['Three.js', 'TypeScript', 'GLSL'],
                        repoUrl: 'https://github.com/mrdoob/three.js',
                        liveUrl: 'https://threejs.org',
                        cardCode: `CARD · 0${d.projects.length + 1}`,
                      });
                      return d;
                    })
                  }
                  className="px-2 py-1 bg-accent hover:bg-accent/80 text-paper font-sans [font-stretch:75%] rounded inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Card
                </button>
              </div>
              <div className="space-y-1.5">
                {config.projects.map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-2 rounded bg-surface border border-zinc-800"
                  >
                    <input
                      type="text"
                      aria-label={`Project ${idx + 1} title`}
                      value={p.title}
                      onChange={(e) =>
                        updateConfig((d) => {
                          d.projects[idx].title = e.target.value;
                          return d;
                        })
                      }
                      className="bg-ink text-paper px-2 py-1 rounded border border-zinc-800 flex-1 min-w-0"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateConfig((d) => {
                            d.projects = moveItem(d.projects, idx, -1);
                            return d;
                          })
                        }
                        className="p-1 bg-zinc-800 hover:bg-zinc-700 rounded cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateConfig((d) => {
                            if (d.projects.length > 1) d.projects.splice(idx, 1);
                            return d;
                          })
                        }
                        className="p-1 bg-zinc-800 hover:bg-accent rounded cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Add / Remove Timeline Entries */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-sans [font-stretch:75%] font-bold text-zinc-300">
                  TIMELINE ENTRIES ({config.timeline.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((d) => {
                      d.timeline.unshift({
                        id: `tl-${Date.now()}`,
                        period: '2026',
                        role: 'Role Title',
                        organization: 'Organization Name',
                        location: 'City, Country',
                        highlight: 'A sentence or two about what you did.',
                        deliverableMetric: 'Key result or metric',
                      });
                      return d;
                    })
                  }
                  className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-paper font-sans [font-stretch:75%] rounded inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Milestone
                </button>
              </div>
              <div className="space-y-1.5">
                {config.timeline.map((t, idx) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 p-2 rounded bg-surface border border-zinc-800"
                  >
                    <span className="truncate text-zinc-200">
                      {t.period} · {t.role}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig((d) => {
                          if (d.timeline.length > 1) d.timeline.splice(idx, 1);
                          return d;
                        })
                      }
                      className="p-1 bg-zinc-800 hover:bg-accent rounded cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CAMERA CAPTURE & TIMING SLIDERS */}
        {editorTab === 'camera' && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-surface border border-zinc-800 space-y-2.5">
              <div className="font-sans [font-stretch:75%] font-bold text-accent-2">
                CAMERA CAPTURE & LIVE REPLAY
              </div>
              <p className="text-zinc-400 leading-relaxed">
                Drag on the 3D canvas to orbit to any angle, then save that view to the active hotspot or Home View.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const shot = window.__portfolioSceneBridge?.getCurrentCameraShot();
                    if (shot) {
                      captureCurrentCameraToHotspot(activeHotspot || 'home', shot);
                    }
                  }}
                  className="px-3 py-1.5 bg-accent-2 hover:bg-accent-2/80 text-ink font-sans [font-stretch:75%] font-bold rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Capture Camera ({activeHotspot || 'Home'})
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!activeHotspot) selectHotspot('glasses');
                    window.__portfolioSceneBridge?.replayCurrentHotspotTransition();
                  }}
                  className="px-3 py-1.5 bg-accent hover:bg-accent/80 text-paper font-sans [font-stretch:75%] font-bold rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Preview Fly-To
                </button>
              </div>
            </div>

            {/* Hotspot Sequence Timing Sliders */}
            <div className="p-3 rounded-lg bg-surface border border-zinc-800 space-y-3">
              <div className="font-sans [font-stretch:75%] font-bold text-paper">
                TIMING & EASING ({currentHotspot.label})
              </div>

              <label className="block">
                <div className="flex justify-between font-sans [font-stretch:75%] text-zinc-400 mb-1">
                  <span>Pose Duration (s)</span>
                  <span className="text-paper tabular-nums">
                    {currentHotspot.timing.poseDuration.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.2}
                  step={0.05}
                  value={currentHotspot.timing.poseDuration}
                  onChange={(e) =>
                    updateConfig((d) => {
                      const hs = d.hotspots.find((h) => h.id === currentHotspot.id);
                      if (hs) hs.timing.poseDuration = parseFloat(e.target.value);
                      return d;
                    })
                  }
                  className="w-full accent-accent"
                />
              </label>

              <label className="block">
                <div className="flex justify-between font-sans [font-stretch:75%] text-zinc-400 mb-1">
                  <span>Camera Delay After Pose (s)</span>
                  <span className="text-accent-2 tabular-nums">
                    {currentHotspot.timing.cameraDelay.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.0}
                  max={0.8}
                  step={0.05}
                  value={currentHotspot.timing.cameraDelay}
                  onChange={(e) =>
                    updateConfig((d) => {
                      const hs = d.hotspots.find((h) => h.id === currentHotspot.id);
                      if (hs) hs.timing.cameraDelay = parseFloat(e.target.value);
                      return d;
                    })
                  }
                  className="w-full accent-accent-2"
                />
              </label>

              <label className="block">
                <div className="flex justify-between font-sans [font-stretch:75%] text-zinc-400 mb-1">
                  <span>Camera Flight Duration (s)</span>
                  <span className="text-paper tabular-nums">
                    {currentHotspot.timing.cameraDuration.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={3.5}
                  step={0.1}
                  value={currentHotspot.timing.cameraDuration}
                  onChange={(e) =>
                    updateConfig((d) => {
                      const hs = d.hotspots.find((h) => h.id === currentHotspot.id);
                      if (hs) hs.timing.cameraDuration = parseFloat(e.target.value);
                      return d;
                    })
                  }
                  className="w-full accent-accent"
                />
              </label>

              <label className="block">
                <div className="flex justify-between font-sans [font-stretch:75%] text-zinc-400 mb-1">
                  <span>Spline Easing Curve</span>
                </div>
                <select
                  value={currentHotspot.timing.easing}
                  onChange={(e) =>
                    updateConfig((d) => {
                      const hs = d.hotspots.find((h) => h.id === currentHotspot.id);
                      if (hs) {
                        hs.timing.easing = e.target.value as
                          | 'expoInOut'
                          | 'cubicInOut'
                          | 'quartOut';
                      }
                      return d;
                    })
                  }
                  className="w-full bg-ink border border-zinc-700 rounded px-2 py-1.5 text-paper font-sans [font-stretch:75%]"
                >
                  <option value="expoInOut">Exponential In-Out (Cinematic Drone)</option>
                  <option value="cubicInOut">Cubic In-Out (Smooth Glide)</option>
                  <option value="quartOut">Quartic Out (Snap & Settle)</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {/* TAB 3: POSE CAPTURE GIZMOS & SOCKET OFFSET SLIDERS */}
        {editorTab === 'poses' && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-surface border border-zinc-800 space-y-3">
              <div className="font-sans [font-stretch:75%] font-bold text-accent-2">
                POSE CAPTURE · JOINT ROTATION GIZMO ({activePoseId.toUpperCase()})
              </div>

              <label className="block">
                <span className="font-sans [font-stretch:75%] text-zinc-400 block mb-1">
                  Select Skeleton Joint to Sculpt:
                </span>
                <select
                  value={selectedBoneForGizmo}
                  onChange={(e) => setSelectedBoneForGizmo(e.target.value)}
                  className="w-full bg-ink border border-zinc-700 rounded px-2 py-1.5 text-paper font-sans [font-stretch:75%]"
                >
                  {Object.keys(config.character.boneMap).map((boneKey) => (
                    <option key={boneKey} value={boneKey}>
                      {boneKey} → ({config.character.boneMap[boneKey]})
                    </option>
                  ))}
                </select>
              </label>

              {(['X (Pitch)', 'Y (Yaw)', 'Z (Roll)'] as const).map((axisLabel, axisIdx) => (
                <label key={axisLabel} className="block">
                  <div className="flex justify-between font-sans [font-stretch:75%] text-zinc-400 mb-1">
                    <span>{axisLabel}</span>
                    <span className="text-paper tabular-nums">
                      {currentBoneEuler[axisIdx].toFixed(2)} rad
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1.6}
                    max={1.6}
                    step={0.02}
                    value={currentBoneEuler[axisIdx]}
                    onChange={(e) => {
                      const next: Vec3 = [...currentBoneEuler] as Vec3;
                      next[axisIdx] = parseFloat(e.target.value);
                      updatePoseBoneEuler(activePoseId, selectedBoneForGizmo, next);
                    }}
                    className="w-full accent-accent-2"
                  />
                </label>
              ))}
            </div>

            {/* Socket Position Offset Sliders */}
            <div className="p-3 rounded-lg bg-surface border border-zinc-800 space-y-3">
              <div className="font-sans [font-stretch:75%] font-bold text-accent">
                3D SOCKET OFFSET ({currentHotspot.label})
              </div>
              {(['Socket X', 'Socket Y', 'Socket Z'] as const).map((lbl, idx) => (
                <label key={lbl} className="block">
                  <div className="flex justify-between font-sans [font-stretch:75%] text-zinc-400 mb-1">
                    <span>{lbl}</span>
                    <span className="text-paper tabular-nums">
                      {currentHotspot.socketOffset[idx].toFixed(2)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1.5}
                    max={1.5}
                    step={0.02}
                    value={currentHotspot.socketOffset[idx]}
                    onChange={(e) => {
                      const next: Vec3 = [...currentHotspot.socketOffset] as Vec3;
                      next[idx] = parseFloat(e.target.value);
                      updateHotspotSocketOffset(currentHotspot.id, next);
                    }}
                    className="w-full accent-accent"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: SKILLS */}
        {editorTab === 'skills' && <SkillsEditor />}

        {/* TAB 5: SPIDER-VERSE THEME & MATERIALS */}
        {editorTab === 'theme' && (
          <div className="space-y-3 p-3 rounded-lg bg-surface border border-zinc-800">
            <div className="font-sans [font-stretch:75%] font-bold text-accent-2">
              SPIDER-VERSE PALETTE & CEL-SHADER
            </div>

            {(
              [
                ['backdropColor', 'Backdrop Neutral Gray'],
                ['mannequinColor', 'Mannequin Clay Base'],
                ['mannequinShadeColor', 'Mannequin Shadow Band'],
                ['outlineColor', 'Comic Ink Outline'],
                ['accentColor', 'Primary Focal Accent'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-2">
                <span className="font-sans [font-stretch:75%] text-zinc-300">{label}</span>
                <input
                  type="color"
                  value={config.theme[key]}
                  onChange={(e) =>
                    updateConfig((d) => {
                      d.theme[key] = e.target.value;
                      return d;
                    })
                  }
                  className="w-9 h-6 rounded border border-zinc-700 bg-transparent cursor-pointer"
                />
              </label>
            ))}

            <label className="block pt-2">
              <div className="flex justify-between font-sans [font-stretch:75%] text-zinc-400 mb-1">
                <span>Ben-Day Halftone Dot Intensity</span>
                <span className="text-paper tabular-nums">
                  {config.theme.halftoneIntensity.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.75}
                step={0.02}
                value={config.theme.halftoneIntensity}
                onChange={(e) =>
                  updateConfig((d) => {
                    d.theme.halftoneIntensity = parseFloat(e.target.value);
                    return d;
                  })
                }
                className="w-full accent-accent"
              />
            </label>

            <label className="block">
              <div className="flex justify-between font-sans [font-stretch:75%] text-zinc-400 mb-1">
                <span>Ink Outline Thickness</span>
                <span className="text-paper tabular-nums">
                  {config.theme.outlineThickness.toFixed(4)}
                </span>
              </div>
              <input
                type="range"
                min={0.001}
                max={0.012}
                step={0.0005}
                value={config.theme.outlineThickness}
                onChange={(e) =>
                  updateConfig((d) => {
                    d.theme.outlineThickness = parseFloat(e.target.value);
                    return d;
                  })
                }
                className="w-full accent-accent-2"
              />
            </label>
          </div>
        )}

        {/* TAB 6: SAVE TO DISK / EXPORT / IMPORT JSON */}
        {editorTab === 'io' && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-surface border border-zinc-800 space-y-2.5">
              <div className="font-sans [font-stretch:75%] font-bold text-emerald-400">
                WRITE TO src/config/portfolio.config.ts
              </div>
              <p className="text-zinc-400">
                Writes the validated Zod config directly to disk via the Vite dev server plugin, plus exports/imports JSON.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={saveConfigToDisk}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-paper font-sans [font-stretch:75%] font-bold rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saveStatus === 'saved' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {saveStatus === 'saving'
                    ? 'Writing...'
                    : saveStatus === 'saved'
                    ? 'Saved to Disk!'
                    : 'Save to Config File'}
                </button>

                <button
                  type="button"
                  onClick={handleExportJson}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-paper font-sans [font-stretch:75%] rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </button>

                <button
                  type="button"
                  onClick={resetConfigToDefault}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-accent text-zinc-200 hover:text-paper font-sans [font-stretch:75%] rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Draft
                </button>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-surface border border-zinc-800 space-y-2">
              <div className="font-sans [font-stretch:75%] font-bold text-zinc-300">
                IMPORT CONFIG JSON
              </div>
              <textarea
                rows={4}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder="Paste portfolio.config.json content here..."
                className="w-full bg-ink border border-zinc-700 rounded p-2 text-paper font-sans [font-stretch:75%] text-xs"
              />
              {importError && (
                <div className="text-accent font-sans [font-stretch:75%] text-xs">
                  {importError}
                </div>
              )}
              <button
                type="button"
                onClick={handleImportJson}
                className="px-3 py-1.5 bg-accent-2 hover:bg-accent-2/80 text-ink font-sans [font-stretch:75%] font-bold rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Validate & Apply JSON
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
