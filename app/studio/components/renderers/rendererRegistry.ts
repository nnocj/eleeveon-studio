"use client";

import type { ComponentType } from "react";
import type {
  StudioCanvasObject,
  StudioObjectKind,
} from "../../../../lib/studio/types";

import { TextRenderer } from "./TextRenderer";
import { ShapeRenderer } from "./ShapeRenderer";
import { LineRenderer } from "./LineRenderer";
import { TableRenderer } from "./TableRenderer";
import { SpreadsheetRenderer } from "./SpreadsheetRenderer";
import { ChartRenderer } from "./ChartRenderer";
import { MediaRenderer } from "./MediaRenderer";
import { IdeRenderer } from "./IdeRenderer";
import { RuntimeRenderer } from "./RuntimeRenderer";
import { GameRenderer } from "./GameRenderer";
import { SimulationRenderer } from "./SimulationRenderer";
import { ComponentRenderer } from "./ComponentRenderer";
import {
  getRenderBucket,
  hasSimulationIntent,
  type RenderBucket,
} from "./rendererUtils";

export interface StudioRendererComponentProps {
  object: StudioCanvasObject;
}

export type StudioRendererComponent = ComponentType<StudioRendererComponentProps>;

export const rendererByKind: Partial<Record<StudioObjectKind, StudioRendererComponent>> = {
  // Text and document objects.
  text: TextRenderer,
  richText: TextRenderer,
  heading: TextRenderer,
  paragraph: TextRenderer,
  list: TextRenderer,
  quote: TextRenderer,
  equation: TextRenderer,
  signature: TextRenderer,
  pageBreak: TextRenderer,
  sectionBreak: TextRenderer,
  header: TextRenderer,
  footer: TextRenderer,
  column: TextRenderer,
  frame: TextRenderer,

  // Vector and drawing objects.
  rect: ShapeRenderer,
  circle: ShapeRenderer,
  shape: ShapeRenderer,

  line: LineRenderer,
  arrow: LineRenderer,
  connector: LineRenderer,
  freehand: LineRenderer,
  pen: LineRenderer,
  highlighter: LineRenderer,
  path: LineRenderer,

  // Office/data objects.
  table: TableRenderer,
  pivotTable: TableRenderer,
  spreadsheet: SpreadsheetRenderer,
  chart: ChartRenderer,

  // Media, assets and embeds.
  image: MediaRenderer,
  video: MediaRenderer,
  audio: MediaRenderer,
  sprite: MediaRenderer,
  icon: MediaRenderer,
  embed: MediaRenderer,
  link: MediaRenderer,
  qrCode: MediaRenderer,
  model3d: MediaRenderer,

  // Learning/code/runtime objects.
  ide: IdeRenderer,
  console: RuntimeRenderer,
  browserPreview: RuntimeRenderer,
  button: RuntimeRenderer,
  quiz: RuntimeRenderer,

  // Game/simulation objects.
  entity: GameRenderer,
  particle: GameRenderer,
  physicsBody: GameRenderer,
  sensor: GameRenderer,
  controller: GameRenderer,

  // Reusable structure.
  group: ComponentRenderer,
  component: ComponentRenderer,
  symbol: ComponentRenderer,

  // 3D scene placeholders currently use MediaRenderer until a dedicated
  // ThreeDRenderer is added.
  scene3d: MediaRenderer,
  camera3d: MediaRenderer,
  light3d: MediaRenderer,
};

export const rendererByBucket: Record<RenderBucket, StudioRendererComponent | null> = {
  text: TextRenderer,
  shape: ShapeRenderer,
  line: LineRenderer,
  table: TableRenderer,
  spreadsheet: SpreadsheetRenderer,
  chart: ChartRenderer,
  media: MediaRenderer,
  ide: IdeRenderer,
  runtime: RuntimeRenderer,
  game: GameRenderer,
  simulation: SimulationRenderer,
  component: ComponentRenderer,
  fallback: null,
};

export function resolveRenderer(
  object: StudioCanvasObject,
  fallback?: StudioRendererComponent,
): StudioRendererComponent | null {
  if (hasSimulationIntent(object)) return SimulationRenderer;

  const direct = rendererByKind[object.kind];
  if (direct) return direct;

  const bucket = getRenderBucket(object);
  return rendererByBucket[bucket] ?? fallback ?? null;
}

export function registerRendererForKind(
  kind: StudioObjectKind,
  renderer: StudioRendererComponent,
): void {
  rendererByKind[kind] = renderer;
}

export function getRendererDebugInfo(object: StudioCanvasObject): {
  kind: StudioObjectKind;
  bucket: RenderBucket;
  rendererName: string;
} {
  const renderer = resolveRenderer(object);
  const bucket = getRenderBucket(object);

  return {
    kind: object.kind,
    bucket,
    rendererName: renderer?.displayName ?? renderer?.name ?? "FallbackRenderer",
  };
}
