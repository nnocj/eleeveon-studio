"use client";

import type {
  StudioCanvasObject,
  StudioObjectKind,
} from "../../../../lib/studio/types";

/**
 * Shared renderer kind utilities.
 *
 * Keep this file free of React components so it can be imported anywhere:
 * - StudioObjectRenderer.tsx
 * - rendererRegistry.ts
 * - editor tools
 * - inspector helpers
 */

export type RenderBucket =
  | "text"
  | "shape"
  | "line"
  | "table"
  | "spreadsheet"
  | "chart"
  | "media"
  | "ide"
  | "runtime"
  | "game"
  | "simulation"
  | "component"
  | "fallback";

export const TEXT_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "text",
  "richText",
  "heading",
  "paragraph",
  "list",
  "quote",
  "equation",
  "signature",
  "pageBreak",
  "sectionBreak",
  "header",
  "footer",
  "column",
  "frame",
];

export const SHAPE_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "rect",
  "circle",
  "shape",
];

export const LINE_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "line",
  "arrow",
  "connector",
  "freehand",
  "pen",
  "highlighter",
  "path",
];

export const TABLE_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "table",
  "pivotTable",
];

export const SPREADSHEET_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "spreadsheet",
];

export const CHART_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "chart",
];

export const MEDIA_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "image",
  "video",
  "audio",
  "sprite",
  "icon",
  "embed",
  "model3d",
  "link",
  "qrCode",
];

export const IDE_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "ide",
];

export const RUNTIME_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "console",
  "browserPreview",
  "button",
];

export const GAME_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "entity",
  "particle",
  "physicsBody",
  "sensor",
  "controller",
];

export const SIMULATION_OBJECT_KINDS: readonly StudioObjectKind[] = [
  // Simulation currently uses general object kinds plus metadata.
  // This bucket is exposed so future object kinds can be added without
  // changing StudioObjectRenderer.
];

export const COMPONENT_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "group",
  "component",
  "symbol",
];

export const THREE_D_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "scene3d",
  "camera3d",
  "light3d",
  "model3d",
];

export const TEXT_EDITABLE_OBJECT_KINDS: readonly StudioObjectKind[] = [
  "text",
  "richText",
  "heading",
  "paragraph",
  "list",
  "quote",
  "equation",
  "signature",
  "header",
  "footer",
  "button",
  "link",
];

export function isKindIn(
  kind: StudioObjectKind,
  list: readonly StudioObjectKind[],
): boolean {
  return list.includes(kind);
}

export function isTextKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, TEXT_OBJECT_KINDS);
}

export function isShapeKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, SHAPE_OBJECT_KINDS);
}

export function isLineKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, LINE_OBJECT_KINDS);
}

export function isTableKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, TABLE_OBJECT_KINDS);
}

export function isSpreadsheetKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, SPREADSHEET_OBJECT_KINDS);
}

export function isChartKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, CHART_OBJECT_KINDS);
}

export function isMediaKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, MEDIA_OBJECT_KINDS);
}

export function isIdeKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, IDE_OBJECT_KINDS);
}

export function isRuntimeKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, RUNTIME_OBJECT_KINDS);
}

export function isGameKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, GAME_OBJECT_KINDS);
}

export function isComponentKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, COMPONENT_OBJECT_KINDS);
}

export function isThreeDKind(kind: StudioObjectKind): boolean {
  return isKindIn(kind, THREE_D_OBJECT_KINDS);
}

export function isTextEditable(object: Pick<StudioCanvasObject, "kind">): boolean {
  return isKindIn(object.kind, TEXT_EDITABLE_OBJECT_KINDS);
}

export function hasSimulationIntent(object: StudioCanvasObject): boolean {
  const metadata = object.metadata ?? {};
  return (
    metadata.renderer === "simulation" ||
    metadata.runtimeKind === "simulation" ||
    metadata.simulation === true ||
    metadata.mode === "simulation"
  );
}

export function getRenderBucket(object: StudioCanvasObject): RenderBucket {
  const kind = object.kind;

  if (hasSimulationIntent(object)) return "simulation";
  if (isTextKind(kind)) return "text";
  if (isShapeKind(kind)) return "shape";
  if (isLineKind(kind)) return "line";
  if (isTableKind(kind)) return "table";
  if (isSpreadsheetKind(kind)) return "spreadsheet";
  if (isChartKind(kind)) return "chart";
  if (isIdeKind(kind)) return "ide";
  if (isRuntimeKind(kind)) return "runtime";
  if (isGameKind(kind)) return "game";
  if (isComponentKind(kind)) return "component";
  if (isMediaKind(kind) || isThreeDKind(kind)) return "media";

  return "fallback";
}

export function objectKindLabel(kind: StudioObjectKind): string {
  return kind
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (letter) => letter.toUpperCase());
}

export function shouldRenderObject(object: StudioCanvasObject): boolean {
  return !object.isDeleted && !object.hidden && object.visibility !== "hidden";
}

export function isInteractiveObject(object: StudioCanvasObject): boolean {
  return (
    object.kind === "button" ||
    object.kind === "link" ||
    object.kind === "quiz" ||
    object.kind === "ide" ||
    object.kind === "browserPreview" ||
    object.kind === "controller" ||
    Boolean(object.linkData?.url) ||
    Boolean(object.metadata?.interactive)
  );
}
