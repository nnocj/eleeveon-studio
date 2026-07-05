"use client";

import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { studioDb } from "../../../lib/studio/db";
import type { StudioCanvasObject as Obj } from "../../../lib/studio/types";
import { moveObject, resizeObject } from "../../../lib/studio/local";
import {
  runObjectInteractionEvent,
  type StudioInteractionRunnerResult,
  type StudioRuntimeState,
} from "./runtime/interactionRunner";
import { StudioObjectRenderer } from "./StudioObjectRenderer";

export interface StudioCanvasObjectProps {
  object: Obj;
  scale: number;
  selected: boolean;
  onSelect: () => void;

  projectId?: string;
  sceneId?: string;
  previewMode?: boolean;
  runtimeState?: StudioRuntimeState | null;
  onRuntimeStateChange?: (state: StudioRuntimeState | null) => void;
  onRuntimeSceneChange?: (sceneId: string) => void | Promise<void>;
}

type DragMode = "move" | "resize";
type ResizeHandle = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

interface DragState {
  mode: DragMode;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  startWidth: number;
  startHeight: number;
  handle?: ResizeHandle;
}

const MIN_OBJECT_SIZE = 12;

const TEXT_EDITABLE_KINDS = new Set([
  "text",
  "richText",
  "heading",
  "paragraph",
  "list",
  "quote",
  "equation",
  "signature",
  "button",
  "link",
  "qrCode",
  "quiz",
  "rect",
  "shape",
  "frame",
]);

function toCssBlendMode(mode?: string): CSSProperties["mixBlendMode"] {
  if (!mode || mode === "normal") return "normal";

  const map: Record<string, CSSProperties["mixBlendMode"]> = {
    multiply: "multiply",
    screen: "screen",
    overlay: "overlay",
    darken: "darken",
    lighten: "lighten",
    colorDodge: "color-dodge",
    colorBurn: "color-burn",
    hardLight: "hard-light",
    softLight: "soft-light",
    difference: "difference",
    exclusion: "exclusion",
    hue: "hue",
    saturation: "saturation",
    color: "color",
    luminosity: "luminosity",
  };

  return map[mode] ?? "normal";
}

const s: Record<string, CSSProperties> = {
  object: {
    position: "absolute",
    boxSizing: "border-box",
    touchAction: "none",
    userSelect: "none",
  },
  selectedOutline: {
    position: "absolute",
    inset: -2,
    borderWidth: 2,
    borderStyle: "solid",
    borderColor: "#f59e0b",
    borderRadius: 6,
    pointerEvents: "none",
    boxSizing: "border-box",
  },
  lockedBadge: {
    position: "absolute",
    left: 6,
    top: -22,
    padding: "3px 7px",
    borderRadius: 999,
    background: "#111827",
    color: "#ffffff",
    fontSize: 10,
    fontWeight: 800,
    pointerEvents: "none",
    boxShadow: "0 8px 20px rgba(15, 23, 42, 0.18)",
  },
  resizeHandle: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 999,
    borderWidth: 2,
    borderStyle: "solid",
    borderColor: "#ffffff",
    background: "#f59e0b",
    boxShadow: "0 6px 16px rgba(15, 23, 42, 0.22)",
    touchAction: "none",
    zIndex: 5,
  },
  sideHandle: {
    position: "absolute",
    background: "#f59e0b",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#ffffff",
    borderRadius: 999,
    boxShadow: "0 6px 16px rgba(15, 23, 42, 0.16)",
    touchAction: "none",
    zIndex: 4,
  },
  kindBadge: {
    position: "absolute",
    right: 0,
    top: -24,
    padding: "3px 7px",
    borderRadius: 999,
    background: "rgba(255, 255, 255, 0.94)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(226, 232, 240, 0.95)",
    color: "#64748b",
    fontSize: 10,
    fontWeight: 800,
    pointerEvents: "none",
    boxShadow: "0 8px 20px rgba(15, 23, 42, 0.10)",
  },
  editor: {
    position: "absolute",
    inset: 0,
    zIndex: 10,
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    resize: "none",
    borderWidth: 0,
    outlineWidth: 0,
    background: "rgba(255,255,255,0.72)",
    color: "inherit",
    font: "inherit",
    lineHeight: "inherit",
    padding: 8,
    borderRadius: "inherit",
    overflow: "auto",
  },
  editHint: {
    position: "absolute",
    left: 0,
    bottom: -25,
    padding: "3px 7px",
    borderRadius: 999,
    background: "#111827",
    color: "#ffffff",
    fontSize: 10,
    fontWeight: 800,
    pointerEvents: "none",
    boxShadow: "0 8px 20px rgba(15, 23, 42, 0.18)",
  },
};

const HANDLE_STYLES: Record<ResizeHandle, CSSProperties> = {
  nw: { left: -6, top: -6, cursor: "nwse-resize" },
  n: {
    left: "50%",
    top: -5,
    width: 24,
    height: 8,
    transform: "translateX(-50%)",
    cursor: "ns-resize",
  },
  ne: { right: -6, top: -6, cursor: "nesw-resize" },
  e: {
    right: -5,
    top: "50%",
    width: 8,
    height: 24,
    transform: "translateY(-50%)",
    cursor: "ew-resize",
  },
  se: { right: -6, bottom: -6, cursor: "nwse-resize" },
  s: {
    left: "50%",
    bottom: -5,
    width: 24,
    height: 8,
    transform: "translateX(-50%)",
    cursor: "ns-resize",
  },
  sw: { left: -6, bottom: -6, cursor: "nesw-resize" },
  w: {
    left: -5,
    top: "50%",
    width: 8,
    height: 24,
    transform: "translateY(-50%)",
    cursor: "ew-resize",
  },
};

const CORNER_HANDLES: ResizeHandle[] = ["nw", "ne", "se", "sw"];
const SIDE_HANDLES: ResizeHandle[] = ["n", "e", "s", "w"];

export function StudioCanvasObject({
  object,
  scale,
  selected,
  onSelect,
  projectId,
  sceneId,
  previewMode = false,
  runtimeState = null,
  onRuntimeStateChange,
  onRuntimeSceneChange,
}: StudioCanvasObjectProps) {
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [draftRect, setDraftRect] = useState<
    Pick<Obj, "x" | "y" | "width" | "height"> | null
  >(null);
  const [isTextEditing, setIsTextEditing] = useState(false);
  const [draftText, setDraftText] = useState(object.text ?? "");

  const rect = draftRect ?? object;
  const locked = Boolean(object.locked);
  const canEditText = !previewMode && !locked && isTextEditableObject(object);

  useEffect(() => {
    if (!isTextEditing) setDraftText(object.text ?? "");
  }, [isTextEditing, object.localId, object.text]);

  useEffect(() => {
    if (!isTextEditing) return;

    const id = window.requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.select();
    });

    return () => window.cancelAnimationFrame(id);
  }, [isTextEditing]);

  const objectStyle = useMemo<CSSProperties>(() => {
    const borderRadius = object.borderRadius ?? object.radius ?? 0;
    const scaleX = object.scaleX ?? 1;
    const scaleY = object.scaleY ?? 1;

    return {
      ...s.object,
      left: rect.x * scale,
      top: rect.y * scale,
      width: Math.max(MIN_OBJECT_SIZE, rect.width) * scale,
      height: Math.max(MIN_OBJECT_SIZE, rect.height) * scale,
      zIndex: object.zIndex,
      opacity: object.opacity ?? 1,
      cursor: previewMode
        ? "pointer"
        : isTextEditing
          ? "text"
          : locked
            ? "not-allowed"
            : dragState?.mode === "move"
              ? "grabbing"
              : "grab",
      borderRadius: Math.max(0, borderRadius * scale),
      overflow: selected ? "visible" : "hidden",
      transform: `rotate(${object.rotation ?? 0}deg) scale(${scaleX}, ${scaleY})`,
      transformOrigin: "center center",
      mixBlendMode: toCssBlendMode(object.blendMode),
      visibility: object.visibility === "hidden" ? "hidden" : undefined,
      fontSize: typeof object.fontSize === "number" ? object.fontSize * scale : undefined,
      fontWeight: object.fontWeight,
      fontFamily: object.fontFamily,
      textAlign: object.textAlign,
    };
  }, [
    dragState?.mode,
    isTextEditing,
    locked,
    object,
    previewMode,
    rect.height,
    rect.width,
    rect.x,
    rect.y,
    scale,
    selected,
  ]);

  if (object.hidden || object.isDeleted) return null;

  async function runRuntimeTrigger(
    trigger: "click" | "doubleClick" | "pointerDown" | "pointerUp" | "hover",
  ) {
    if (!previewMode || !projectId || !sceneId) return;

    const result: StudioInteractionRunnerResult = await runObjectInteractionEvent({
      projectId,
      sceneId,
      objectId: object.localId,
      trigger,
      state: runtimeState,
      persist: false,
      onSceneChange: onRuntimeSceneChange,
    });

    onRuntimeStateChange?.(result.state);
  }

  function startMove(event: ReactPointerEvent<HTMLDivElement>) {
    event.stopPropagation();

    if (previewMode) {
      void runRuntimeTrigger("pointerDown");
      return;
    }

    if (isTextEditing) return;

    onSelect();

    if (locked || event.button !== 0) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    setDragState({
      mode: "move",
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: object.x,
      startY: object.y,
      startWidth: object.width,
      startHeight: object.height,
    });
  }

  function startResize(
    event: ReactPointerEvent<HTMLButtonElement>,
    handle: ResizeHandle,
  ) {
    event.stopPropagation();

    if (previewMode || isTextEditing) return;

    onSelect();

    if (locked || event.button !== 0) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    setDragState({
      mode: "resize",
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: object.x,
      startY: object.y,
      startWidth: object.width,
      startHeight: object.height,
      handle,
    });
  }

  function updateDrag(event: ReactPointerEvent<HTMLElement>) {
    if (previewMode || isTextEditing) return;
    if (!dragState || event.pointerId !== dragState.pointerId) return;

    event.stopPropagation();

    const dx = (event.clientX - dragState.startClientX) / scale;
    const dy = (event.clientY - dragState.startClientY) / scale;

    if (dragState.mode === "move") {
      setDraftRect({
        x: Math.round(dragState.startX + dx),
        y: Math.round(dragState.startY + dy),
        width: dragState.startWidth,
        height: dragState.startHeight,
      });
      return;
    }

    setDraftRect(resizeFromHandle(dragState, dx, dy));
  }

  async function finishDrag(event: ReactPointerEvent<HTMLElement>) {
    event.stopPropagation();

    if (previewMode) {
      void runRuntimeTrigger("pointerUp");
      return;
    }

    if (isTextEditing) return;
    if (!dragState || event.pointerId !== dragState.pointerId) return;

    const finalRect = draftRect;
    setDragState(null);
    setDraftRect(null);

    if (!finalRect) return;

    if (dragState.mode === "move") {
      if (finalRect.x !== object.x || finalRect.y !== object.y) {
        await moveObject(object.localId, finalRect.x, finalRect.y);
      }
      return;
    }

    const positionChanged = finalRect.x !== object.x || finalRect.y !== object.y;
    const sizeChanged =
      finalRect.width !== object.width || finalRect.height !== object.height;

    if (positionChanged) {
      await moveObject(object.localId, finalRect.x, finalRect.y);
    }

    if (sizeChanged) {
      await resizeObject(object.localId, finalRect.width, finalRect.height);
    }
  }

  function cancelDrag(event: ReactPointerEvent<HTMLElement>) {
    if (previewMode || isTextEditing) return;
    if (!dragState || event.pointerId !== dragState.pointerId) return;

    event.stopPropagation();
    setDragState(null);
    setDraftRect(null);
  }

  function startTextEditing() {
    if (!canEditText) return;
    setDraftText(object.text ?? "");
    setIsTextEditing(true);
  }

  async function commitTextEdit() {
    if (!isTextEditing) return;

    setIsTextEditing(false);

    if (draftText !== (object.text ?? "")) {
      await studioDb.canvasObjects.update(object.localId, {
        text: draftText,
        updatedAt: Date.now(),
      });
    }
  }

  function cancelTextEdit() {
    setDraftText(object.text ?? "");
    setIsTextEditing(false);
  }

  function handleEditorKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    event.stopPropagation();

    if (event.key === "Escape") {
      event.preventDefault();
      cancelTextEdit();
      return;
    }

    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void commitTextEdit();
    }
  }

  return (
    <div
      style={objectStyle}
      aria-label={`${object.name || object.kind} canvas object`}
      aria-selected={selected}
      data-object-id={object.localId}
      data-preview-object={previewMode ? "true" : "false"}
      data-text-editing={isTextEditing ? "true" : "false"}
      onPointerDown={startMove}
      onPointerMove={updateDrag}
      onPointerUp={finishDrag}
      onPointerCancel={cancelDrag}
      onClick={(event) => {
        if (!previewMode) return;
        event.stopPropagation();
        void runRuntimeTrigger("click");
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();

        if (previewMode) {
          void runRuntimeTrigger("doubleClick");
          return;
        }

        startTextEditing();
      }}
      onPointerEnter={() => {
        if (!previewMode) return;
        void runRuntimeTrigger("hover");
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          overflow: "hidden",
          borderRadius: "inherit",
          opacity: isTextEditing ? 0.18 : 1,
          pointerEvents: isTextEditing ? "none" : undefined,
        }}
      >
        <StudioObjectRenderer object={object} scale={scale} onSelect={onSelect} />
      </div>

      {isTextEditing ? (
        <>
          <textarea
            ref={editorRef}
            value={draftText}
            onChange={(event) => setDraftText(event.currentTarget.value)}
            onBlur={() => void commitTextEdit()}
            onKeyDown={handleEditorKeyDown}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            style={s.editor}
            aria-label="Edit object text"
            spellCheck
          />
          <div style={s.editHint}>Editing · Ctrl+Enter saves · Esc cancels</div>
        </>
      ) : null}

      {!previewMode && selected ? <div style={s.selectedOutline} /> : null}
      {!previewMode && selected ? <div style={s.kindBadge}>{object.kind}</div> : null}
      {!previewMode && selected && locked ? <div style={s.lockedBadge}>Locked</div> : null}

      {!previewMode && selected && !locked && !isTextEditing ? (
        <>
          {CORNER_HANDLES.map((handle) => (
            <button
              key={handle}
              type="button"
              aria-label={`Resize object ${handle}`}
              style={{
                ...s.resizeHandle,
                ...HANDLE_STYLES[handle],
              }}
              onPointerDown={(event) => startResize(event, handle)}
              onPointerMove={updateDrag}
              onPointerUp={finishDrag}
              onPointerCancel={cancelDrag}
            />
          ))}

          {SIDE_HANDLES.map((handle) => (
            <button
              key={handle}
              type="button"
              aria-label={`Resize object ${handle}`}
              style={{
                ...s.sideHandle,
                ...HANDLE_STYLES[handle],
              }}
              onPointerDown={(event) => startResize(event, handle)}
              onPointerMove={updateDrag}
              onPointerUp={finishDrag}
              onPointerCancel={cancelDrag}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}

function resizeFromHandle(
  state: DragState,
  dx: number,
  dy: number,
): Pick<Obj, "x" | "y" | "width" | "height"> {
  const handle = state.handle ?? "se";

  let x = state.startX;
  let y = state.startY;
  let width = state.startWidth;
  let height = state.startHeight;

  if (handle.includes("e")) {
    width = state.startWidth + dx;
  }

  if (handle.includes("s")) {
    height = state.startHeight + dy;
  }

  if (handle.includes("w")) {
    width = state.startWidth - dx;
    x = state.startX + dx;

    if (width < MIN_OBJECT_SIZE) {
      width = MIN_OBJECT_SIZE;
      x = state.startX + state.startWidth - MIN_OBJECT_SIZE;
    }
  }

  if (handle.includes("n")) {
    height = state.startHeight - dy;
    y = state.startY + dy;

    if (height < MIN_OBJECT_SIZE) {
      height = MIN_OBJECT_SIZE;
      y = state.startY + state.startHeight - MIN_OBJECT_SIZE;
    }
  }

  width = Math.max(MIN_OBJECT_SIZE, width);
  height = Math.max(MIN_OBJECT_SIZE, height);

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

function isTextEditableObject(object: Obj) {
  if (typeof object.text === "string") return true;
  return TEXT_EDITABLE_KINDS.has(object.kind);
}

export default StudioCanvasObject;
