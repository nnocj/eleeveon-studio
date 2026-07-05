import { studioDb } from "../db";
import type {
  StudioCanvasObject,
  StudioChartData,
  StudioChartKind,
  StudioChartSeries,
  StudioTableCell,
  StudioTableData,
  StudioWorkbookData,
} from "../types";
import { addHistory } from "./history";
import { base, cellRef, defaultObjectSize, getTableCell, parseCellAddress } from "./helpers";
import { recalculateTableData, recalculateWorkbookData } from "./formulas";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Charts
 * =============================================================================
 *
 * Chart utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating chart canvas objects.
 * - Building chartData from Word-style tableData.
 * - Building chartData from spreadsheet workbookData ranges.
 * - Updating chart configuration such as title, legend, stacking and labels.
 * - Refreshing charts when their source table/spreadsheet changes.
 * - Duplicating and deleting chart objects locally.
 *
 * IMPORTANT
 * - This file stores chart metadata and extracted chart series only.
 * - It does not render charts; renderer.ts should handle visual drawing.
 * - It does not evaluate formulas directly; formulas.ts recalculates table/sheet data.
 * - Chart source links are stored in chartData.sourceObjectId and sourceRange so a
 *   chart can be refreshed from its original table or spreadsheet later.
 * =============================================================================
 */

export interface CreateChartObjectInput {
  projectId: string;
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
  name?: string;
  chartKind?: StudioChartKind;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  sourceObjectId?: string | null;
  sourceRange?: string | null;
  labels?: string[];
  series?: StudioChartSeries[];
  title?: string | null;
  subtitle?: string | null;
}

export interface ChartFromTableInput {
  sourceObjectId: string;
  chartKind?: StudioChartKind;
  sourceRange?: string | null;
  title?: string | null;
  subtitle?: string | null;
  useFirstRowAsSeriesNames?: boolean;
  useFirstColumnAsLabels?: boolean;
}

export interface ChartFromWorkbookInput extends ChartFromTableInput {
  sheetId?: string | null;
}

export interface UpdateChartInput {
  name?: string;
  chartKind?: StudioChartKind;
  sourceObjectId?: string | null;
  sourceRange?: string | null;
  labels?: string[];
  series?: StudioChartSeries[];
  title?: string | null;
  subtitle?: string | null;
  xAxisTitle?: string | null;
  yAxisTitle?: string | null;
  showLegend?: boolean;
  showDataLabels?: boolean;
  stacked?: boolean;
}

interface RangeBounds {
  startRow: number;
  endRow: number;
  startColumn: number;
  endColumn: number;
}

function cloneChartData(chartData: StudioChartData): StudioChartData {
  return JSON.parse(JSON.stringify(chartData)) as StudioChartData;
}

function displayValue(cell: StudioTableCell | null | undefined) {
  if (!cell) return "";
  if (cell.formulaError) return `#${cell.formulaError}!`;
  return cell.calculatedValue ?? cell.value ?? cell.rawValue ?? "";
}

function numericValue(cell: StudioTableCell | null | undefined) {
  const value = displayValue(cell);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function textValue(cell: StudioTableCell | null | undefined, fallback: string) {
  const value = displayValue(cell);
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
}

function tableBounds(data: StudioTableData): RangeBounds {
  const maxRowFromCells = Math.max(0, ...data.cells.map((cell) => cell.rowIndex));
  const maxColumnFromCells = Math.max(0, ...data.cells.map((cell) => cell.columnIndex));

  return {
    startRow: 0,
    endRow: Math.max(data.rows.length - 1, maxRowFromCells),
    startColumn: 0,
    endColumn: Math.max(data.columns.length - 1, maxColumnFromCells),
  };
}

function parseRange(range: string | null | undefined, data: StudioTableData): RangeBounds {
  if (!range?.trim()) return tableBounds(data);

  const [start, end] = range.toUpperCase().split(":");
  const parsedStart = parseCellAddress(start);
  const parsedEnd = parseCellAddress(end ?? start);

  if (!parsedStart || !parsedEnd) return tableBounds(data);

  return {
    startRow: Math.min(parsedStart.rowIndex, parsedEnd.rowIndex),
    endRow: Math.max(parsedStart.rowIndex, parsedEnd.rowIndex),
    startColumn: Math.min(parsedStart.columnIndex, parsedEnd.columnIndex),
    endColumn: Math.max(parsedStart.columnIndex, parsedEnd.columnIndex),
  };
}

function defaultSourceRange(data: StudioTableData) {
  const bounds = tableBounds(data);
  return `${cellRef(bounds.startRow, bounds.startColumn)}:${cellRef(bounds.endRow, bounds.endColumn)}`;
}

/**
 * Converts a table/sheet range into StudioChartData.
 *
 * Expected layout:
 * - First column = labels/categories by default.
 * - First row = series names by default.
 * - Remaining cells = numeric chart values.
 */
export function chartDataFromTableData(input: {
  tableData: StudioTableData;
  chartKind?: StudioChartKind;
  sourceObjectId?: string | null;
  sourceRange?: string | null;
  title?: string | null;
  subtitle?: string | null;
  useFirstRowAsSeriesNames?: boolean;
  useFirstColumnAsLabels?: boolean;
}): StudioChartData {
  const tableData = recalculateTableData(input.tableData);
  const bounds = parseRange(input.sourceRange, tableData);
  const useFirstRowAsSeriesNames = input.useFirstRowAsSeriesNames ?? true;
  const useFirstColumnAsLabels = input.useFirstColumnAsLabels ?? true;

  const labelStartRow = bounds.startRow + (useFirstRowAsSeriesNames ? 1 : 0);
  const valueStartColumn = bounds.startColumn + (useFirstColumnAsLabels ? 1 : 0);
  const valueStartRow = bounds.startRow + (useFirstRowAsSeriesNames ? 1 : 0);

  const labels: string[] = [];
  for (let rowIndex = labelStartRow; rowIndex <= bounds.endRow; rowIndex += 1) {
    const labelCell = useFirstColumnAsLabels
      ? getTableCell(tableData, rowIndex, bounds.startColumn)
      : null;
    labels.push(textValue(labelCell, `Row ${rowIndex + 1}`));
  }

  const series: StudioChartSeries[] = [];
  for (let columnIndex = valueStartColumn; columnIndex <= bounds.endColumn; columnIndex += 1) {
    const nameCell = useFirstRowAsSeriesNames
      ? getTableCell(tableData, bounds.startRow, columnIndex)
      : null;

    const values: number[] = [];
    for (let rowIndex = valueStartRow; rowIndex <= bounds.endRow; rowIndex += 1) {
      values.push(numericValue(getTableCell(tableData, rowIndex, columnIndex)));
    }

    series.push({
      name: textValue(nameCell, `Series ${series.length + 1}`),
      values,
    });
  }

  return {
    chartKind: input.chartKind ?? "column",
    sourceObjectId: input.sourceObjectId ?? null,
    sourceRange: input.sourceRange ?? defaultSourceRange(tableData),
    labels,
    series,
    title: input.title ?? "Chart",
    subtitle: input.subtitle ?? null,
    xAxisTitle: null,
    yAxisTitle: null,
    showLegend: true,
    showDataLabels: false,
    stacked: false,
  };
}

function activeWorkbookSheet(workbookData: StudioWorkbookData, sheetId?: string | null) {
  return (
    workbookData.sheets.find((sheet) => sheet.id === sheetId) ??
    workbookData.sheets.find((sheet) => sheet.id === workbookData.activeSheetId) ??
    workbookData.sheets[0] ??
    null
  );
}

/**
 * Converts the active or selected workbook sheet range into chartData.
 */
export function chartDataFromWorkbookData(input: {
  workbookData: StudioWorkbookData;
  sheetId?: string | null;
  chartKind?: StudioChartKind;
  sourceObjectId?: string | null;
  sourceRange?: string | null;
  title?: string | null;
  subtitle?: string | null;
  useFirstRowAsSeriesNames?: boolean;
  useFirstColumnAsLabels?: boolean;
}): StudioChartData | null {
  const workbookData = recalculateWorkbookData(input.workbookData);
  const sheet = activeWorkbookSheet(workbookData, input.sheetId);
  if (!sheet) return null;

  return chartDataFromTableData({
    tableData: sheet.data,
    chartKind: input.chartKind,
    sourceObjectId: input.sourceObjectId,
    sourceRange: input.sourceRange,
    title: input.title ?? sheet.name,
    subtitle: input.subtitle,
    useFirstRowAsSeriesNames: input.useFirstRowAsSeriesNames,
    useFirstColumnAsLabels: input.useFirstColumnAsLabels,
  });
}

/**
 * Creates a blank/manual chart canvas object.
 */
export async function createChartObject(input: CreateChartObjectInput) {
  const size = defaultObjectSize("chart");

  const chartData: StudioChartData = {
    chartKind: input.chartKind ?? "column",
    sourceObjectId: input.sourceObjectId ?? null,
    sourceRange: input.sourceRange ?? null,
    labels: input.labels ?? [],
    series: input.series ?? [],
    title: input.title ?? input.name ?? "Chart",
    subtitle: input.subtitle ?? null,
    xAxisTitle: null,
    yAxisTitle: null,
    showLegend: true,
    showDataLabels: false,
    stacked: false,
  };

  const object: StudioCanvasObject = {
    ...base("object"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    masterId: null,
    componentId: null,
    componentInstanceId: null,
    kind: "chart",
    name: input.name?.trim() || chartData.title || "Chart",
    x: input.x ?? 120,
    y: input.y ?? 120,
    width: input.width ?? size.width,
    height: input.height ?? size.height,
    rotation: 0,
    opacity: 1,
    zIndex: Date.now(),
    locked: false,
    hidden: false,
    visibility: "default",
    fill: "#ffffff",
    stroke: "#e5e7eb",
    strokeWidth: 1,
    blendMode: "normal",
    text: null,
    richText: null,
    styleId: null,
    assetId: null,
    radius: 0,
    borderRadius: 16,
    parentObjectId: null,
    chartData,
    metadata: {},
    style: {},
  };

  await studioDb.canvasObjects.put(object);
  await touchProject(object.projectId);

  await addHistory({
    projectId: object.projectId,
    sceneId: object.sceneId,
    objectId: object.localId,
    operation: "create",
    label: `Created chart ${object.name}`,
    after: object,
  });

  return object;
}

/**
 * Creates a chart object from an existing table canvas object.
 */
export async function createChartFromTable(input: ChartFromTableInput) {
  const source = await studioDb.canvasObjects.get(input.sourceObjectId);
  if (!source || source.isDeleted || !source.tableData) return null;

  const chartData = chartDataFromTableData({
    tableData: source.tableData,
    chartKind: input.chartKind,
    sourceObjectId: source.localId,
    sourceRange: input.sourceRange,
    title: input.title ?? `${source.name} Chart`,
    subtitle: input.subtitle,
    useFirstRowAsSeriesNames: input.useFirstRowAsSeriesNames,
    useFirstColumnAsLabels: input.useFirstColumnAsLabels,
  });

  return createChartObject({
    projectId: source.projectId,
    sceneId: source.sceneId,
    artboardId: source.artboardId,
    layerId: source.layerId,
    name: chartData.title ?? "Chart",
    chartKind: chartData.chartKind,
    sourceObjectId: source.localId,
    sourceRange: chartData.sourceRange,
    labels: chartData.labels,
    series: chartData.series,
    title: chartData.title,
    subtitle: chartData.subtitle,
    x: source.x + 40,
    y: source.y + 40,
  });
}

/**
 * Creates a chart object from an existing spreadsheet canvas object.
 */
export async function createChartFromWorkbook(input: ChartFromWorkbookInput) {
  const source = await studioDb.canvasObjects.get(input.sourceObjectId);
  if (!source || source.isDeleted || !source.workbookData) return null;

  const chartData = chartDataFromWorkbookData({
    workbookData: source.workbookData,
    sheetId: input.sheetId,
    chartKind: input.chartKind,
    sourceObjectId: source.localId,
    sourceRange: input.sourceRange,
    title: input.title ?? `${source.name} Chart`,
    subtitle: input.subtitle,
    useFirstRowAsSeriesNames: input.useFirstRowAsSeriesNames,
    useFirstColumnAsLabels: input.useFirstColumnAsLabels,
  });

  if (!chartData) return null;

  return createChartObject({
    projectId: source.projectId,
    sceneId: source.sceneId,
    artboardId: source.artboardId,
    layerId: source.layerId,
    name: chartData.title ?? "Chart",
    chartKind: chartData.chartKind,
    sourceObjectId: source.localId,
    sourceRange: chartData.sourceRange,
    labels: chartData.labels,
    series: chartData.series,
    title: chartData.title,
    subtitle: chartData.subtitle,
    x: source.x + 40,
    y: source.y + 40,
  });
}

/**
 * Gets one active chart object.
 */
export async function getChartObject(objectId: string) {
  const object = await studioDb.canvasObjects.get(objectId);
  return object && !object.isDeleted && object.kind === "chart" ? object : null;
}

/**
 * Lists active chart objects for a project, scene, artboard or source object.
 */
export async function listChartObjects(input: {
  projectId?: string;
  sceneId?: string;
  artboardId?: string;
  sourceObjectId?: string;
} = {}) {
  const rows = input.projectId
    ? await studioDb.canvasObjects.where("projectId").equals(input.projectId).toArray()
    : await studioDb.canvasObjects.where("kind").equals("chart").toArray();

  return rows
    .filter((object) => {
      if (object.isDeleted || object.kind !== "chart") return false;
      if (input.sceneId && object.sceneId !== input.sceneId) return false;
      if (input.artboardId && object.artboardId !== input.artboardId) return false;
      if (input.sourceObjectId && object.chartData?.sourceObjectId !== input.sourceObjectId) return false;
      return true;
    })
    .sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Updates chart object data/configuration.
 */
export async function updateChartObject(objectId: string, updates: UpdateChartInput) {
  const before = await getChartObject(objectId);
  if (!before || !before.chartData) return null;

  const chartData: StudioChartData = {
    ...cloneChartData(before.chartData),
    chartKind: updates.chartKind ?? before.chartData.chartKind,
    sourceObjectId: updates.sourceObjectId !== undefined ? updates.sourceObjectId : before.chartData.sourceObjectId,
    sourceRange: updates.sourceRange !== undefined ? updates.sourceRange : before.chartData.sourceRange,
    labels: updates.labels ?? before.chartData.labels,
    series: updates.series ?? before.chartData.series,
    title: updates.title !== undefined ? updates.title : before.chartData.title,
    subtitle: updates.subtitle !== undefined ? updates.subtitle : before.chartData.subtitle,
    xAxisTitle: updates.xAxisTitle !== undefined ? updates.xAxisTitle : before.chartData.xAxisTitle,
    yAxisTitle: updates.yAxisTitle !== undefined ? updates.yAxisTitle : before.chartData.yAxisTitle,
    showLegend: updates.showLegend ?? before.chartData.showLegend,
    showDataLabels: updates.showDataLabels ?? before.chartData.showDataLabels,
    stacked: updates.stacked ?? before.chartData.stacked,
  };

  const next: StudioCanvasObject = {
    ...before,
    name: updates.name?.trim() || before.name,
    chartData,
    updatedAt: Date.now(),
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "update",
    label: `Updated chart ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Refreshes one chart from its linked sourceObjectId/sourceRange.
 */
export async function refreshChartObject(objectId: string) {
  const before = await getChartObject(objectId);
  if (!before?.chartData?.sourceObjectId) return before;

  const source = await studioDb.canvasObjects.get(before.chartData.sourceObjectId);
  if (!source || source.isDeleted) return before;

  let chartData: StudioChartData | null = null;

  if (source.tableData) {
    chartData = chartDataFromTableData({
      tableData: source.tableData,
      chartKind: before.chartData.chartKind,
      sourceObjectId: source.localId,
      sourceRange: before.chartData.sourceRange,
      title: before.chartData.title,
      subtitle: before.chartData.subtitle,
    });
  }

  if (!chartData && source.workbookData) {
    chartData = chartDataFromWorkbookData({
      workbookData: source.workbookData,
      chartKind: before.chartData.chartKind,
      sourceObjectId: source.localId,
      sourceRange: before.chartData.sourceRange,
      title: before.chartData.title,
      subtitle: before.chartData.subtitle,
    });
  }

  if (!chartData) return before;

  const next: StudioCanvasObject = {
    ...before,
    chartData: {
      ...chartData,
      xAxisTitle: before.chartData.xAxisTitle,
      yAxisTitle: before.chartData.yAxisTitle,
      showLegend: before.chartData.showLegend,
      showDataLabels: before.chartData.showDataLabels,
      stacked: before.chartData.stacked,
    },
    updatedAt: Date.now(),
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "update",
    label: `Refreshed chart ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Refreshes every chart linked to a changed table/spreadsheet object.
 */
export async function refreshChartsForSource(sourceObjectId: string) {
  const charts = await listChartObjects({ sourceObjectId });
  const refreshed: StudioCanvasObject[] = [];

  for (const chart of charts) {
    const next = await refreshChartObject(chart.localId);
    if (next) refreshed.push(next);
  }

  return refreshed;
}

/**
 * Duplicates a chart object with its current chartData snapshot.
 */
export async function duplicateChartObject(objectId: string, name?: string) {
  const before = await getChartObject(objectId);
  if (!before) return null;

  const next: StudioCanvasObject = {
    ...before,
    ...base("object"),
    name: name?.trim() || `${before.name} Copy`,
    x: before.x + 24,
    y: before.y + 24,
    zIndex: Date.now(),
    chartData: before.chartData ? cloneChartData(before.chartData) : null,
    isDeleted: false,
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "duplicate",
    label: `Duplicated chart ${before.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Soft-deletes one chart object.
 */
export async function softDeleteChartObject(objectId: string) {
  const before = await getChartObject(objectId);
  if (!before) return null;

  const next: StudioCanvasObject = {
    ...before,
    isDeleted: true,
    updatedAt: Date.now(),
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "delete",
    label: `Deleted chart ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Permanently removes one chart object from IndexedDB.
 */
export async function deleteChartObjectPermanently(objectId: string) {
  const before = await studioDb.canvasObjects.get(objectId);
  if (!before || before.kind !== "chart") return false;

  await studioDb.canvasObjects.delete(objectId);
  await touchProject(before.projectId);
  return true;
}

/**
 * Returns compact chart stats for inspector panels.
 */
export function chartSummary(chartData: StudioChartData | null | undefined) {
  if (!chartData) {
    return {
      labels: 0,
      series: 0,
      points: 0,
      hasSource: false,
    };
  }

  const series = chartData.series ?? [];
  return {
    labels: chartData.labels?.length ?? 0,
    series: series.length,
    points: series.reduce((total, item) => total + item.values.length, 0),
    hasSource: Boolean(chartData.sourceObjectId),
  };
}
