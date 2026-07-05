import { studioDb } from "../db";
import type {
  StudioArtboard,
  StudioCanvasObject,
  StudioChartData,
  StudioLayer,
  StudioPageLayout,
  StudioProject,
  StudioScene,
  StudioTableData,
  StudioTextStyle,
  StudioTheme,
  StudioWorkbookData,
} from "../types";
import { activeSheet, defaultLayout, now } from "./helpers";
import { displayCellValue } from "./formulas";
import type { StudioRuntimeState } from "./runtime";

/**
 * =============================================================================
 * Eleeveon Studio Local Renderer
 * =============================================================================
 *
 * Renderer utilities for Studio Engine v2.
 *
 * This file owns:
 * - Reading a project/scene/artboard and preparing render-ready snapshots.
 * - Resolving layer visibility, layer locking and object visibility.
 * - Combining persistent canvas object data with optional runtime preview state.
 * - Preparing table, spreadsheet, chart and IDE preview data for UI components.
 * - Producing export/preview-safe JSON snapshots that React components can render.
 *
 * IMPORTANT
 * - This file should not directly render React components.
 * - Keep DOM/canvas/SVG drawing inside UI components.
 * - Keep CRUD mutations inside projects/scenes/artboards/layers/objects modules.
 * - Keep runtime actions inside runtime.ts.
 * - Renderer output should stay serializable so it can power previews, exports,
 *   thumbnails, tests and future server-side render pipelines.
 * =============================================================================
 */

export interface RendererOptions {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
  includeHidden?: boolean;
  includeLocked?: boolean;
  runtimeState?: StudioRuntimeState | null;
}

export interface RenderedObject extends StudioCanvasObject {
  renderX: number;
  renderY: number;
  renderWidth: number;
  renderHeight: number;
  renderRotation: number;
  renderOpacity: number;
  renderScaleX: number;
  renderScaleY: number;
  renderHidden: boolean;
  renderLocked: boolean;
  layer?: StudioLayer | null;
  computedTextStyle?: StudioTextStyle;
  renderData?: Record<string, unknown>;
}

export interface RenderedArtboard {
  artboard: StudioArtboard | null;
  x: number;
  y: number;
  width: number;
  height: number;
  background: string;
  layout: StudioPageLayout;
  objects: RenderedObject[];
}

export interface RenderSceneSnapshot {
  project: StudioProject;
  scene: StudioScene;
  theme: StudioTheme | null;
  artboards: RenderedArtboard[];
  layers: StudioLayer[];
  objects: RenderedObject[];
  generatedAt: number;
  runtime?: StudioRuntimeState | null;
}

export interface RenderTableCell {
  id: string;
  address: string;
  rowIndex: number;
  columnIndex: number;
  rowSpan: number;
  colSpan: number;
  value: string | number | boolean | null;
  displayValue: string | number | boolean;
  formula?: string | null;
  error?: string | null;
  style?: Record<string, unknown>;
}

export interface RenderTableSnapshot {
  rows: StudioTableData["rows"];
  columns: StudioTableData["columns"];
  cells: RenderTableCell[];
  caption?: string | null;
  showHeader: boolean;
  showGrid: boolean;
}

export interface RenderWorkbookSnapshot {
  activeSheetId: string | null;
  sheets: Array<{
    id: string;
    name: string;
    orderIndex: number;
    hidden: boolean;
    table: RenderTableSnapshot;
  }>;
}

export interface RenderChartSnapshot {
  chartKind: StudioChartData["chartKind"];
  title?: string | null;
  subtitle?: string | null;
  labels: string[];
  series: Array<{
    name: string;
    values: number[];
    color?: string;
  }>;
  showLegend: boolean;
  showDataLabels: boolean;
  stacked: boolean;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isActive(row: { isDeleted?: boolean }) {
  return !row.isDeleted;
}

function layerIsRenderable(layer: StudioLayer | null | undefined, includeHidden = false) {
  if (!layer) return true;
  if (layer.isDeleted) return false;
  if (!includeHidden && !layer.visible) return false;
  return true;
}

function layerIsLocked(layer: StudioLayer | null | undefined) {
  return Boolean(layer?.locked);
}

function objectZSort(a: StudioCanvasObject, b: StudioCanvasObject) {
  if (a.zIndex !== b.zIndex) return a.zIndex - b.zIndex;
  return a.updatedAt - b.updatedAt;
}

function resolveLayout(
  project: StudioProject,
  scene: StudioScene,
  artboard?: StudioArtboard | null
): StudioPageLayout {
  const baseLayout = project.layout ?? defaultLayout(project.width, project.height);
  const sceneLayout = scene.layout ?? {};
  const artboardLayout = artboard?.layout ?? {};

  return {
    ...baseLayout,
    ...sceneLayout,
    ...artboardLayout,
    margin: {
      ...baseLayout.margin,
      ...(sceneLayout.margin ?? {}),
      ...(artboardLayout.margin ?? {}),
    },
    bleed: {
      ...(baseLayout.bleed ?? { top: 0, right: 0, bottom: 0, left: 0, unit: "px" as const }),
      ...(sceneLayout.bleed ?? {}),
      ...(artboardLayout.bleed ?? {}),
    },
    safeArea: {
      ...(baseLayout.safeArea ?? { top: 24, right: 24, bottom: 24, left: 24, unit: "px" as const }),
      ...(sceneLayout.safeArea ?? {}),
      ...(artboardLayout.safeArea ?? {}),
    },
  };
}

function resolveObjectStyle(object: StudioCanvasObject, theme: StudioTheme | null): StudioTextStyle {
  return {
    ...(theme?.defaultTextStyle ?? {}),
    ...(object.textStyle ?? {}),
    fontSize: object.fontSize ?? object.textStyle?.fontSize ?? theme?.defaultTextStyle?.fontSize,
    fontFamily: object.fontFamily ?? object.textStyle?.fontFamily ?? theme?.defaultTextStyle?.fontFamily,
    fontWeight: object.fontWeight ?? object.textStyle?.fontWeight ?? theme?.defaultTextStyle?.fontWeight,
    textAlign: object.textAlign ?? object.textStyle?.textAlign,
    verticalAlign: object.verticalAlign ?? object.textStyle?.verticalAlign,
  };
}

function runtimePatchForObject(object: StudioCanvasObject, runtimeState?: StudioRuntimeState | null) {
  return runtimeState?.objects[object.localId] ?? null;
}

function buildObjectRenderData(object: StudioCanvasObject) {
  if (object.tableData) return { table: renderTableData(object.tableData) };
  if (object.workbookData) return { workbook: renderWorkbookData(object.workbookData) };
  if (object.chartData) return { chart: renderChartData(object.chartData) };
  if (object.sheetData) return { sheet: renderTableData(object.sheetData) };
  if (object.linkData) return { link: object.linkData };
  if (object.shapeData) return { shape: object.shapeData };
  if (object.lineData) return { line: object.lineData };
  if (object.gameData) return { game: object.gameData };
  if (object.cameraData) return { camera: object.cameraData };
  return undefined;
}

function toRenderedObject(input: {
  object: StudioCanvasObject;
  layer: StudioLayer | null;
  theme: StudioTheme | null;
  runtimeState?: StudioRuntimeState | null;
}): RenderedObject {
  const runtime = runtimePatchForObject(input.object, input.runtimeState);
  const hidden = runtime?.hidden ?? Boolean(input.object.hidden);
  const locked = (runtime?.locked ?? Boolean(input.object.locked)) || layerIsLocked(input.layer);

  return {
    ...clone(input.object),
    renderX: runtime?.x ?? input.object.x,
    renderY: runtime?.y ?? input.object.y,
    renderWidth: runtime?.width ?? input.object.width,
    renderHeight: runtime?.height ?? input.object.height,
    renderRotation: runtime?.rotation ?? input.object.rotation,
    renderOpacity: runtime?.opacity ?? input.object.opacity,
    renderScaleX: runtime?.scaleX ?? input.object.scaleX ?? 1,
    renderScaleY: runtime?.scaleY ?? input.object.scaleY ?? 1,
    renderHidden: hidden,
    renderLocked: locked,
    layer: input.layer ? clone(input.layer) : null,
    computedTextStyle: resolveObjectStyle(input.object, input.theme),
    renderData: buildObjectRenderData(input.object),
  };
}

/**
 * Prepares a table for display by normalizing addresses, spans and formula output.
 */
export function renderTableData(data: StudioTableData): RenderTableSnapshot {
  return {
    rows: clone(data.rows),
    columns: clone(data.columns),
    cells: data.cells.map((cell) => ({
      id: cell.id,
      address: cell.address ?? `${String.fromCharCode(65 + cell.columnIndex)}${cell.rowIndex + 1}`,
      rowIndex: cell.rowIndex,
      columnIndex: cell.columnIndex,
      rowSpan: cell.rowSpan ?? 1,
      colSpan: cell.colSpan ?? 1,
      value: (cell.calculatedValue ?? cell.value ?? cell.rawValue ?? null) as string | number | boolean | null,
      displayValue: displayCellValue(cell),
      formula: cell.formula ?? null,
      error: cell.formulaError ?? null,
      style: cell.style ?? undefined,
    })),
    caption: data.caption ?? null,
    showHeader: data.showHeader ?? true,
    showGrid: data.showGrid ?? true,
  };
}

/**
 * Prepares workbook data for spreadsheet UI rendering.
 */
export function renderWorkbookData(workbookData: StudioWorkbookData): RenderWorkbookSnapshot {
  const active = activeSheet(workbookData);

  return {
    activeSheetId: workbookData.activeSheetId ?? active?.id ?? null,
    sheets: workbookData.sheets
      .slice()
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((sheet) => ({
        id: sheet.id,
        name: sheet.name,
        orderIndex: sheet.orderIndex,
        hidden: Boolean(sheet.hidden),
        table: renderTableData(sheet.data),
      })),
  };
}

/**
 * Prepares chart data for chart UI components and export pipelines.
 */
export function renderChartData(chartData: StudioChartData): RenderChartSnapshot {
  return {
    chartKind: chartData.chartKind,
    title: chartData.title ?? null,
    subtitle: chartData.subtitle ?? null,
    labels: chartData.labels ?? [],
    series: chartData.series ?? [],
    showLegend: chartData.showLegend ?? true,
    showDataLabels: chartData.showDataLabels ?? false,
    stacked: chartData.stacked ?? false,
  };
}

/**
 * Loads and prepares a complete scene snapshot for preview/export rendering.
 */
export async function renderSceneSnapshot(options: RendererOptions): Promise<RenderSceneSnapshot | null> {
  const project = await studioDb.projects.get(options.projectId);
  if (!project || project.isDeleted) return null;

  const sceneId = options.sceneId ?? project.activeSceneId;
  if (!sceneId) return null;

  const [scene, theme, layers, artboards, objects] = await Promise.all([
    studioDb.scenes.get(sceneId),
    project.activeThemeId ? studioDb.themes.get(project.activeThemeId) : Promise.resolve(null),
    studioDb.layers.where("sceneId").equals(sceneId).toArray(),
    studioDb.artboards.where("sceneId").equals(sceneId).toArray(),
    studioDb.canvasObjects.where("sceneId").equals(sceneId).toArray(),
  ]);

  if (!scene || scene.isDeleted) return null;

  const activeLayers = layers.filter(isActive).sort((a, b) => a.orderIndex - b.orderIndex);
  const layerMap = new Map(activeLayers.map((layer) => [layer.localId, layer]));
  const renderableObjects = objects
    .filter(isActive)
    .filter((object) => !options.artboardId || object.artboardId === options.artboardId)
    .filter((object) => options.includeHidden || !object.hidden)
    .filter((object) => layerIsRenderable(object.layerId ? layerMap.get(object.layerId) : null, options.includeHidden))
    .sort(objectZSort)
    .map((object) =>
      toRenderedObject({
        object,
        layer: object.layerId ? layerMap.get(object.layerId) ?? null : null,
        theme: theme ?? null,
        runtimeState: options.runtimeState,
      })
    )
    .filter((object) => options.includeHidden || !object.renderHidden)
    .filter((object) => options.includeLocked || true);

  const activeArtboards = artboards.filter(isActive).sort((a, b) => a.orderIndex - b.orderIndex);
  const selectedArtboards = options.artboardId
    ? activeArtboards.filter((artboard) => artboard.localId === options.artboardId)
    : activeArtboards;

  const renderedArtboards: RenderedArtboard[] = selectedArtboards.length
    ? selectedArtboards.map((artboard) => ({
        artboard: clone(artboard),
        x: artboard.x,
        y: artboard.y,
        width: artboard.width,
        height: artboard.height,
        background: artboard.background ?? scene.background,
        layout: resolveLayout(project, scene, artboard),
        objects: renderableObjects.filter((object) => object.artboardId === artboard.localId),
      }))
    : [
        {
          artboard: null,
          x: 0,
          y: 0,
          width: scene.width,
          height: scene.height,
          background: scene.background,
          layout: resolveLayout(project, scene, null),
          objects: renderableObjects,
        },
      ];

  return {
    project: clone(project),
    scene: clone(scene),
    theme: theme ? clone(theme) : null,
    artboards: renderedArtboards,
    layers: activeLayers.map(clone),
    objects: renderableObjects,
    generatedAt: now(),
    runtime: options.runtimeState ?? null,
  };
}

/**
 * Renders the currently active workspace for a project.
 */
export async function renderActiveProject(projectId: string, runtimeState?: StudioRuntimeState | null) {
  const project = await studioDb.projects.get(projectId);
  if (!project || project.isDeleted || !project.activeSceneId) return null;

  return renderSceneSnapshot({
    projectId,
    sceneId: project.activeSceneId,
    artboardId: project.activeArtboardId ?? null,
    runtimeState,
  });
}

/**
 * Returns one render-ready object from the database.
 */
export async function renderObject(objectId: string, runtimeState?: StudioRuntimeState | null) {
  const object = await studioDb.canvasObjects.get(objectId);
  if (!object || object.isDeleted) return null;

  const [project, layer] = await Promise.all([
    studioDb.projects.get(object.projectId),
    object.layerId ? studioDb.layers.get(object.layerId) : Promise.resolve(null),
  ]);

  const theme = project?.activeThemeId ? await studioDb.themes.get(project.activeThemeId) : null;

  return toRenderedObject({
    object,
    layer: layer ?? null,
    theme: theme ?? null,
    runtimeState,
  });
}

/**
 * Creates a compact thumbnail snapshot that can be serialized and stored.
 */
export function renderThumbnailSnapshot(snapshot: RenderSceneSnapshot) {
  const firstArtboard = snapshot.artboards[0];

  return {
    projectId: snapshot.project.localId,
    sceneId: snapshot.scene.localId,
    artboardId: firstArtboard?.artboard?.localId ?? null,
    width: firstArtboard?.width ?? snapshot.scene.width,
    height: firstArtboard?.height ?? snapshot.scene.height,
    background: firstArtboard?.background ?? snapshot.scene.background,
    objectCount: snapshot.objects.length,
    generatedAt: snapshot.generatedAt,
    objects: snapshot.objects.slice(0, 50).map((object) => ({
      id: object.localId,
      kind: object.kind,
      x: object.renderX,
      y: object.renderY,
      width: object.renderWidth,
      height: object.renderHeight,
      rotation: object.renderRotation,
      opacity: object.renderOpacity,
      hidden: object.renderHidden,
      fill: object.fill ?? null,
      stroke: object.stroke ?? null,
      text: object.text ?? null,
      zIndex: object.zIndex,
    })),
  };
}

/**
 * Builds a JSON export-safe render snapshot without runtime-only functions/classes.
 */
export function serializeRenderSnapshot(snapshot: RenderSceneSnapshot) {
  return clone(snapshot);
}

/**
 * Returns basic render statistics for panels and debugging.
 */
export function renderStats(snapshot: RenderSceneSnapshot) {
  const visibleObjects = snapshot.objects.filter((object) => !object.renderHidden);

  return {
    projectId: snapshot.project.localId,
    sceneId: snapshot.scene.localId,
    artboards: snapshot.artboards.length,
    layers: snapshot.layers.length,
    objects: snapshot.objects.length,
    visibleObjects: visibleObjects.length,
    hiddenObjects: snapshot.objects.length - visibleObjects.length,
    tables: snapshot.objects.filter((object) => Boolean(object.tableData)).length,
    spreadsheets: snapshot.objects.filter((object) => Boolean(object.workbookData || object.sheetData)).length,
    charts: snapshot.objects.filter((object) => Boolean(object.chartData)).length,
    ideObjects: snapshot.objects.filter((object) => object.kind === "ide").length,
    generatedAt: snapshot.generatedAt,
  };
}
