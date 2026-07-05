"use client";

import type { CSSProperties, ReactNode } from "react";
import type { StudioCanvasObject } from "../../../lib/studio/types";
import { resolveRenderer } from "./renderers/rendererRegistry";
import {
  isTextEditable as isRendererTextEditable,
  objectKindLabel,
  shouldRenderObject,
} from "./renderers/rendererUtils";
import {
  cssBoxShadowFromEffects,
  cssFilterFromEffects,
  objectFlexContentStyle,
} from "./renderers/rendererHelpers";

export interface StudioObjectRendererProps {
  object: StudioCanvasObject;
  scale: number;
  onSelect: () => void;
}

/**
 * StudioObjectRenderer is the stable renderer router.
 *
 * Heavy object-specific rendering lives in:
 * app/studio/components/renderers/
 *
 * This file should stay small and predictable:
 * - check whether the object should render
 * - resolve the best renderer from the registry
 * - apply shared visual effects
 * - provide a safe fallback for unsupported object kinds
 */
export function StudioObjectRenderer({
  object,
  scale,
  onSelect,
}: StudioObjectRendererProps) {
  if (!shouldRenderObject(object)) return null;

  const Renderer = resolveRenderer(object, FallbackRenderer) ?? FallbackRenderer;

  return (
    <RendererBoundary object={object} scale={scale} onSelect={onSelect}>
      <Renderer object={object} />
    </RendererBoundary>
  );
}

/**
 * Applies cross-renderer effects that should be consistent for all object kinds.
 *
 * Important:
 * The position, size, rotation, opacity and resize handles belong to
 * StudioCanvasObject. This boundary only handles visual content effects.
 */
function RendererBoundary({
  object,
  scale,
  onSelect,
  children,
}: {
  object: StudioCanvasObject;
  scale: number;
  onSelect: () => void;
  children: ReactNode;
}) {
  const boundaryStyle: CSSProperties = {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    boxSizing: "border-box",
    filter: cssFilterFromEffects(object.effects),
    boxShadow: cssBoxShadowFromEffects(object.effects),
  };

  return (
    <div
      style={boundaryStyle}
      data-renderer-boundary={object.kind}
      data-scale={scale}
      onPointerDown={() => {
        /**
         * Keep this light. Selection is handled by StudioCanvasObject, but this
         * makes deeply nested renderer content less likely to swallow selection
         * when a renderer adds internal controls later.
         */
        onSelect();
      }}
    >
      {children}
    </div>
  );
}

function FallbackRenderer({
  object,
}: {
  object: StudioCanvasObject;
  scale?: number;
  onSelect?: () => void;
}) {
  const label = objectKindLabel(object.kind);
  const text = object.text || object.name || `${label} object`;

  return (
    <div style={fallbackStyle(object)}>
      <span style={fallbackBadgeStyle}>{label}</span>
      <span style={fallbackTextStyle}>{text}</span>
    </div>
  );
}

function fallbackStyle(object: StudioCanvasObject): CSSProperties {
  const textColor = object.textStyle?.color ?? "#475569";

  return {
    ...objectFlexContentStyle(object),
    flexDirection: "column",
    gap: 6,
    padding: 10,
    boxSizing: "border-box",
    background: object.fill ?? "#f8fafc",
    color: textColor,
    borderWidth: object.strokeWidth ?? 1,
    borderStyle: object.stroke ? "solid" : "dashed",
    borderColor: object.stroke ?? "#cbd5e1",
    textAlign: object.textAlign ?? "center",
  };
}

const fallbackBadgeStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  borderRadius: 999,
  padding: "4px 8px",
  background: "rgba(15, 23, 42, 0.08)",
  color: "#334155",
  fontSize: 10,
  fontWeight: 900,
  maxWidth: "90%",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const fallbackTextStyle: CSSProperties = {
  maxWidth: "90%",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  fontSize: 12,
  fontWeight: 800,
  color: "#64748b",
};

export function isTextEditable(object: StudioCanvasObject) {
  return isRendererTextEditable(object);
}

export default StudioObjectRenderer;
