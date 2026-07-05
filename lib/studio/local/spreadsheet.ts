import { studioDb } from "../db";
import type {
  StudioCanvasObject,
  StudioCellValueKind,
  StudioSheetData,
  StudioTableCell,
  StudioTableColumn,
  StudioTableRow,
  StudioWorkbookData,
  StudioWorkbookSheet,
} from "../types";
import { addHistory } from "./history";
import { base, cellRef, columnLabel, defaultObjectSize, getTableCell, parseCellAddress } from "./helpers";
import { recalculateWorkbookData, normalizeFormulaInput } from "./formulas";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Spreadsheet
 * =============================================================================
 *
 * Spreadsheet/workbook utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating spreadsheet canvas objects.
 * - Creating workbookData and sheetData structures.
 * - Adding, renaming, duplicating, deleting and activating sheets.
 * - Reading and updating cells by address.
 * - Resizing rows and columns.
 * - Applying formulas through the shared formula engine.
 * - Recalculating workbook formulas after cell edits.
 *
 * IMPORTANT
 * - Workbook sheets store StudioSheetData, not plain StudioTableData.
 * - Always preserve sheetName when recalculating or cloning sheets.
 * - Formula evaluation lives in formulas.ts; this file only prepares workbook data
 *   and writes the updated object back into IndexedDB.
 * =============================================================================
 */

export interface CreateSpreadsheetObjectInput {
  projectId: string;
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
  name?: string;
  x?: number;
  y?: number;
  rows?: number;
  columns?: number;
  width?: number;
  height?: number;
}

export interface UpdateSpreadsheetCellInput {
  objectId: string;
  sheetId?: string | null;
  address: string;
  value?: string | number | boolean | null;
  formula?: string | null;
  valueKind?: StudioCellValueKind;
}

export interface AddSheetInput {
  objectId: string;
  name?: string;
  rows?: number;
  columns?: number;
}

function createColumns(count: number): StudioTableColumn[] {
  return Array.from({ length: Math.max(1, count) }, (_, index) => ({
    id: `col_${index}`,
    label: columnLabel(index),
    width: 120,
    dataType: "empty",
  }));
}

function createRows(count: number): StudioTableRow[] {
  return Array.from({ length: Math.max(1, count) }, (_, index) => ({
    id: `row_${index}`,
    height: 32,
    isHeader: false,
  }));
}

function createCells(rowCount: number, columnCount: number): StudioTableCell[] {
  const cells: StudioTableCell[] = [];

  for (let rowIndex = 0; rowIndex < Math.max(1, rowCount); rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < Math.max(1, columnCount); columnIndex += 1) {
      cells.push({
        id: `cell_${rowIndex}_${columnIndex}`,
        rowIndex,
        columnIndex,
        address: cellRef(rowIndex, columnIndex),
        value: null,
        rawValue: null,
        calculatedValue: null,
        valueKind: "empty",
        formula: null,
        formulaError: null,
      });
    }
  }

  return cells;
}

export function createSheetData(name = "Sheet 1", rows = 20, columns = 10): StudioSheetData {
  return {
    sheetName: name,
    rows: createRows(rows),
    columns: createColumns(columns),
    cells: createCells(rows, columns),
    showHeader: true,
    showGrid: true,
    frozenRows: 0,
    frozenColumns: 0,
    mergedCells: [],
    sortRules: [],
    filterRules: [],
    activeCellAddress: "A1",
    selectedRange: null,
    namedRanges: [],
    formulaMode: false,
    recalculationMode: "auto",
  };
}

export function createWorkbookData(name = "Sheet 1", rows = 20, columns = 10): StudioWorkbookData {
  const sheet: StudioWorkbookSheet = {
    id: base("sheet").localId,
    name,
    orderIndex: 0,
    data: createSheetData(name, rows, columns),
    hidden: false,
  };

  return {
    activeSheetId: sheet.id,
    sheets: [sheet],
    namedRanges: [],
    calculationMode: "auto",
    locale: "en-GH",
    timezone: "Africa/Accra",
  };
}

function getSpreadsheetObject(objectId: string) {
  return studioDb.canvasObjects.get(objectId);
}

function activeWorkbookSheet(workbookData: StudioWorkbookData, sheetId?: string | null) {
  return (
    workbookData.sheets.find((sheet) => sheet.id === sheetId) ??
    workbookData.sheets.find((sheet) => sheet.id === workbookData.activeSheetId) ??
    workbookData.sheets[0] ??
    null
  );
}

function valueKindFor(value: string | number | boolean | null): StudioCellValueKind {
  if (value === null || value === "") return "empty";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "text";
}

function cloneWorkbook(workbookData: StudioWorkbookData): StudioWorkbookData {
  return JSON.parse(JSON.stringify(workbookData)) as StudioWorkbookData;
}

async function saveSpreadsheetObject(before: StudioCanvasObject, workbookData: StudioWorkbookData, label: string) {
  const next: StudioCanvasObject = {
    ...before,
    workbookData: recalculateWorkbookData(workbookData),
    updatedAt: Date.now(),
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "update",
    label,
    before,
    after: next,
  });

  return next;
}

/**
 * Creates a spreadsheet canvas object with one starter workbook sheet.
 */
export async function createSpreadsheetObject(input: CreateSpreadsheetObjectInput) {
  const size = defaultObjectSize("spreadsheet");
  const workbookData = createWorkbookData("Sheet 1", input.rows ?? 20, input.columns ?? 10);

  const object: StudioCanvasObject = {
    ...base("object"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    masterId: null,
    componentId: null,
    componentInstanceId: null,
    kind: "spreadsheet",
    name: input.name?.trim() || "Spreadsheet",
    x: input.x ?? 80,
    y: input.y ?? 80,
    width: input.width ?? size.width,
    height: input.height ?? size.height,
    rotation: 0,
    opacity: 1,
    zIndex: Date.now(),
    locked: false,
    hidden: false,
    visibility: "default",
    fill: "#ffffff",
    stroke: "#d1d5db",
    strokeWidth: 1,
    parentObjectId: null,
    workbookData,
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
    label: `Created spreadsheet ${object.name}`,
    after: object,
  });

  return object;
}

/**
 * Returns the workbook data for one spreadsheet object.
 */
export async function getWorkbook(objectId: string) {
  const object = await getSpreadsheetObject(objectId);
  if (!object || object.isDeleted || !object.workbookData) return null;
  return object.workbookData;
}

/**
 * Lists sheets in display order.
 */
export async function listSheets(objectId: string) {
  const workbookData = await getWorkbook(objectId);
  if (!workbookData) return [];

  return [...workbookData.sheets].sort((a, b) => a.orderIndex - b.orderIndex);
}

/**
 * Adds a new sheet to a workbook object.
 */
export async function addSheet(input: AddSheetInput) {
  const before = await getSpreadsheetObject(input.objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const orderIndex = workbookData.sheets.length;
  const name = input.name?.trim() || `Sheet ${orderIndex + 1}`;

  const sheet: StudioWorkbookSheet = {
    id: base("sheet").localId,
    name,
    orderIndex,
    data: createSheetData(name, input.rows ?? 20, input.columns ?? 10),
    hidden: false,
  };

  workbookData.sheets.push(sheet);
  workbookData.activeSheetId = sheet.id;

  return saveSpreadsheetObject(before, workbookData, `Added sheet ${name}`);
}

/**
 * Sets the active sheet used by the editor.
 */
export async function setActiveSheet(objectId: string, sheetId: string) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const sheet = workbookData.sheets.find((item) => item.id === sheetId);
  if (!sheet) return null;

  workbookData.activeSheetId = sheet.id;
  return saveSpreadsheetObject(before, workbookData, `Opened sheet ${sheet.name}`);
}

/**
 * Renames a workbook sheet and keeps StudioSheetData.sheetName in sync.
 */
export async function renameSheet(objectId: string, sheetId: string, name: string) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const sheet = workbookData.sheets.find((item) => item.id === sheetId);
  if (!sheet) return null;

  const nextName = name.trim() || sheet.name;
  sheet.name = nextName;
  sheet.data.sheetName = nextName;

  return saveSpreadsheetObject(before, workbookData, `Renamed sheet ${nextName}`);
}

/**
 * Duplicates a sheet, including cell values and formulas.
 */
export async function duplicateSheet(objectId: string, sheetId: string, name?: string) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const source = workbookData.sheets.find((sheet) => sheet.id === sheetId);
  if (!source) return null;

  const nextName = name?.trim() || `${source.name} Copy`;
  const copy: StudioWorkbookSheet = {
    ...JSON.parse(JSON.stringify(source)),
    id: base("sheet").localId,
    name: nextName,
    orderIndex: workbookData.sheets.length,
    data: {
      ...JSON.parse(JSON.stringify(source.data)),
      sheetName: nextName,
    },
    hidden: false,
  };

  workbookData.sheets.push(copy);
  workbookData.activeSheetId = copy.id;

  return saveSpreadsheetObject(before, workbookData, `Duplicated sheet ${source.name}`);
}

/**
 * Deletes one sheet. A workbook must always keep at least one sheet.
 */
export async function deleteSheet(objectId: string, sheetId: string) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  if (workbookData.sheets.length <= 1) return null;

  const deleted = workbookData.sheets.find((sheet) => sheet.id === sheetId);
  if (!deleted) return null;

  workbookData.sheets = workbookData.sheets
    .filter((sheet) => sheet.id !== sheetId)
    .map((sheet, index) => ({ ...sheet, orderIndex: index }));

  if (workbookData.activeSheetId === sheetId) {
    workbookData.activeSheetId = workbookData.sheets[0]?.id ?? null;
  }

  return saveSpreadsheetObject(before, workbookData, `Deleted sheet ${deleted.name}`);
}

/**
 * Reorders workbook sheets.
 */
export async function reorderSheets(objectId: string, sheetIds: string[]) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const byId = new Map(workbookData.sheets.map((sheet) => [sheet.id, sheet]));
  const ordered = sheetIds.map((id) => byId.get(id)).filter(Boolean) as StudioWorkbookSheet[];
  const missing = workbookData.sheets.filter((sheet) => !sheetIds.includes(sheet.id));

  workbookData.sheets = [...ordered, ...missing].map((sheet, index) => ({
    ...sheet,
    orderIndex: index,
  }));

  return saveSpreadsheetObject(before, workbookData, "Reordered sheets");
}

/**
 * Updates a cell value or formula by address.
 */
export async function updateSpreadsheetCell(input: UpdateSpreadsheetCellInput) {
  const before = await getSpreadsheetObject(input.objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const sheet = activeWorkbookSheet(workbookData, input.sheetId);
  if (!sheet) return null;

  const parsed = parseCellAddress(input.address);
  if (!parsed) return null;

  const cell = getTableCell(sheet.data, parsed.rowIndex, parsed.columnIndex);
  if (!cell) return null;

  const formula = input.formula === undefined ? cell.formula ?? null : normalizeFormulaInput(input.formula ?? "");
  const value = input.value === undefined ? cell.value ?? null : input.value;

  cell.address = cell.address ?? cellRef(cell.rowIndex, cell.columnIndex);
  cell.formula = formula;
  cell.value = formula ? null : value;
  cell.rawValue = formula ? value ?? cell.rawValue ?? null : value;
  cell.calculatedValue = formula ? cell.calculatedValue ?? null : value;
  cell.valueKind = input.valueKind ?? valueKindFor(value ?? null);
  cell.formulaError = null;

  return saveSpreadsheetObject(before, workbookData, `Updated cell ${input.address.toUpperCase()}`);
}

/**
 * Reads one cell from the selected or active sheet.
 */
export async function getSpreadsheetCell(objectId: string, address: string, sheetId?: string | null) {
  const workbookData = await getWorkbook(objectId);
  if (!workbookData) return null;

  const sheet = activeWorkbookSheet(workbookData, sheetId);
  const parsed = parseCellAddress(address);
  if (!sheet || !parsed) return null;

  return getTableCell(sheet.data, parsed.rowIndex, parsed.columnIndex);
}

/**
 * Updates the active cell/range selection metadata for a sheet.
 */
export async function setSpreadsheetSelection(
  objectId: string,
  sheetId: string | null,
  activeCellAddress: string | null,
  selectedRange?: string | null
) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const sheet = activeWorkbookSheet(workbookData, sheetId);
  if (!sheet) return null;

  sheet.data.activeCellAddress = activeCellAddress;
  sheet.data.selectedRange = selectedRange ?? null;

  return saveSpreadsheetObject(before, workbookData, "Updated spreadsheet selection");
}

/**
 * Resizes one column in the selected sheet.
 */
export async function resizeSpreadsheetColumn(
  objectId: string,
  columnIndex: number,
  width: number,
  sheetId?: string | null
) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const sheet = activeWorkbookSheet(workbookData, sheetId);
  if (!sheet) return null;

  const column = sheet.data.columns[columnIndex];
  if (!column) return null;

  column.width = Math.max(24, width);
  return saveSpreadsheetObject(before, workbookData, `Resized column ${column.label}`);
}

/**
 * Resizes one row in the selected sheet.
 */
export async function resizeSpreadsheetRow(
  objectId: string,
  rowIndex: number,
  height: number,
  sheetId?: string | null
) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  const workbookData = cloneWorkbook(before.workbookData);
  const sheet = activeWorkbookSheet(workbookData, sheetId);
  if (!sheet) return null;

  const row = sheet.data.rows[rowIndex];
  if (!row) return null;

  row.height = Math.max(20, height);
  return saveSpreadsheetObject(before, workbookData, `Resized row ${rowIndex + 1}`);
}

/**
 * Recalculates all formulas in a spreadsheet object.
 */
export async function recalculateSpreadsheet(objectId: string) {
  const before = await getSpreadsheetObject(objectId);
  if (!before || before.isDeleted || !before.workbookData) return null;

  return saveSpreadsheetObject(before, before.workbookData, "Recalculated spreadsheet");
}
