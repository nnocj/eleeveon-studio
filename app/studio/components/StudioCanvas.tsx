"use client";

import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useMemo, useRef, useState } from "react";
import type {
  StudioArtboard,
  StudioCanvasObject as Obj,
  StudioScene,
} from "../../../lib/studio/types";
import {
  runSceneInteractionEvent,
  type StudioRuntimeState,
} from "./runtime/interactionRunner";
import { StudioCanvasObject } from "./StudioCanvasObject";

export interface StudioCanvasProps {
  projectId: string;
  scene: StudioScene;
  objects: Obj[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  artboard?: StudioArtboard | null;
  maxPreviewWidth?: number;
  maxPreviewHeight?: number;

  /**
   * Preview mode changes the canvas from editor behavior to runtime behavior.
   *
   * Edit mode:
   * - click selects objects
   * - drag moves objects
   * - resize handles are active
   *
   * Preview mode:
   * - object click/double-click/hover dispatch interactions
   * - stage click can dispatch scene-level click interactions
   * - selection and dragging are disabled
   */
  previewMode?: boolean;
  runtimeState?: StudioRuntimeState | null;
  onRuntimeStateChange?: (state: StudioRuntimeState | null) => void;
  onRuntimeSceneChange?: (sceneId: string) => void | Promise<void>;
}

const s: Record<string, CSSProperties> = {
  shell: {
    height: "100%",
    minHeight: 0,
    position: "relative",
    overflow: "hidden",
    borderRadius: 18,
    background:
      "radial-gradient(circle at 50% 35%, rgba(245, 158, 11, 0.12), transparent 32%), #f8fafc",
  },
  previewShell: {
    background:
      "radial-gradient(circle at 50% 35%, rgba(34, 197, 94, 0.10), transparent 34%), #f8fafc",
  },
  viewport: {
    height: "100%",
    minHeight: 0,
    overflow: "auto",
    padding: 28,
    boxSizing: "border-box",
  },
  previewViewport: {
    padding: 18,
  },
  stageWrap: {
    minWidth: "max-content",
    minHeight: "100%",
    display: "grid",
    placeItems: "center",
  },
  stage: {
    position: "relative",
    flex: "0 0 auto",
    transformOrigin: "center center",
  },
  canvas: {
    position: "relative",
    overflow: "hidden",
    boxSizing: "border-box",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(15, 23, 42, 0.12)",
    boxShadow: "0 30px 90px rgba(15, 23, 42, 0.18)",
  },
  previewCanvas: {
    borderColor: "rgba(34, 197, 94, 0.55)",
    boxShadow:
      "0 30px 90px rgba(15, 23, 42, 0.18), 0 0 0 4px rgba(34, 197, 94, 0.12)",
  },
  checker: {
    position: "absolute",
    inset: 0,
    pointerEvents: "none",
    opacity: 0.035,
    backgroundImage:
      "linear-gradient(45deg, #000 25%, transparent 25%), linear-gradient(-45deg, #000 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #000 75%), linear-gradient(-45deg, transparent 75%, #000 75%)",
    backgroundSize: "20px 20px",
    backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0px",
  },
  empty: {
    position: "absolute",
    left: "50%",
    top: "50%",
    transform: "translate(-50%, -50%)",
    width: 260,
    maxWidth: "80%",
    padding: 14,
    borderRadius: 16,
    background: "rgba(255, 255, 255, 0.9)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(226, 232, 240, 0.95)",
    boxShadow: "0 18px 40px rgba(15, 23, 42, 0.08)",
    color: "#64748b",
    fontSize: 12,
    lineHeight: 1.5,
    textAlign: "center",
    pointerEvents: "none",
  },
  zoomHud: {
    position: "absolute",
    right: 12,
    bottom: 12,
    zIndex: 3,
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "7px 9px",
    borderRadius: 999,
    background: "rgba(255, 255, 255, 0.88)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(226, 232, 240, 0.95)",
    boxShadow: "0 14px 34px rgba(15, 23, 42, 0.10)",
    color: "#475569",
    fontSize: 11,
    fontWeight: 800,
    backdropFilter: "blur(14px)",
  },
  zoomButton: {
    width: 26,
    height: 24,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    background: "#ffffff",
    color: "#111827",
    fontSize: 13,
    fontWeight: 900,
    cursor: "pointer",
  },
};

export function StudioCanvas({
  projectId,
  scene,
  objects,
  selectedObjectId,
  onSelectObject,
  artboard = null,
  maxPreviewWidth = 1100,
  maxPreviewHeight = 760,
  previewMode = false,
  runtimeState = null,
  onRuntimeStateChange,
  onRuntimeSceneChange,
}: StudioCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [zoomStep, setZoomStep] = useState(0);

  const canvasWidth = artboard?.width ?? scene.width;
  const canvasHeight = artboard?.height ?? scene.height;
  const canvasBackground = artboard?.background ?? scene.background ?? "#ffffff";

  const fitScale = useMemo(() => {
    const safeWidth = Math.max(1, canvasWidth);
    const safeHeight = Math.max(1, canvasHeight);

    return Math.min(1, maxPreviewWidth / safeWidth, maxPreviewHeight / safeHeight);
  }, [canvasHeight, canvasWidth, maxPreviewHeight, maxPreviewWidth]);

  const scale = clamp(Number((fitScale + zoomStep * 0.1).toFixed(2)), 0.15, 3);

  const visibleObjects = useMemo(
    () =>
      [...objects]
        .filter((object) => !object.hidden && object.visibility !== "hidden")
        .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)),
    [objects],
  );

  async function runSceneClick() {
    if (!previewMode) return;

    const result = await runSceneInteractionEvent({
      projectId,
      sceneId: scene.localId,
      trigger: "click",
      state: runtimeState,
      persist: false,
      onSceneChange: onRuntimeSceneChange,
    });

    onRuntimeStateChange?.(result.state);
  }

  function handleStagePointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.target !== event.currentTarget) return;

    if (previewMode) {
      void runSceneClick();
      return;
    }

    onSelectObject(null);
  }

  return (
    <section
      style={{
        ...s.shell,
        ...(previewMode ? s.previewShell : null),
      }}
      aria-label={previewMode ? "Studio preview canvas" : "Studio canvas"}
      data-preview-mode={previewMode ? "true" : "false"}
    >
      <div
        ref={viewportRef}
        style={{
          ...s.viewport,
          ...(previewMode ? s.previewViewport : null),
        }}
        onPointerDown={handleStagePointerDown}
      >
        <div style={s.stageWrap} onPointerDown={handleStagePointerDown}>
          <div
            style={{
              ...s.stage,
              width: canvasWidth * scale,
              height: canvasHeight * scale,
            }}
            onPointerDown={handleStagePointerDown}
          >
            <div
              style={{
                ...s.canvas,
                ...(previewMode ? s.previewCanvas : null),
                width: canvasWidth * scale,
                height: canvasHeight * scale,
                background: canvasBackground,
                borderRadius: artboard ? 14 : 10,
              }}
              onPointerDown={handleStagePointerDown}
            >
              <div style={s.checker} />

              {visibleObjects.map((object) => (
                <StudioCanvasObject
                  key={object.localId}
                  projectId={projectId}
                  sceneId={scene.localId}
                  object={object}
                  scale={scale}
                  selected={!previewMode && object.localId === selectedObjectId}
                  onSelect={() => {
                    if (!previewMode) onSelectObject(object.localId);
                  }}
                  previewMode={previewMode}
                  runtimeState={runtimeState}
                  onRuntimeStateChange={onRuntimeStateChange}
                  onRuntimeSceneChange={onRuntimeSceneChange}
                />
              ))}

              {visibleObjects.length === 0 ? (
                <div style={s.empty}>
                  This scene is ready. Use Insert or Assets to place text,
                  images, tables, charts, IDE blocks and other studio objects.
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div style={s.zoomHud} aria-label="Canvas zoom controls">
        <button
          type="button"
          style={s.zoomButton}
          onClick={() => setZoomStep((value) => value - 1)}
          aria-label="Zoom out"
        >
          −
        </button>
        <span>{Math.round(scale * 100)}%</span>
        <button
          type="button"
          style={s.zoomButton}
          onClick={() => setZoomStep((value) => value + 1)}
          aria-label="Zoom in"
        >
          +
        </button>
      </div>
    </section>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export default StudioCanvas;
