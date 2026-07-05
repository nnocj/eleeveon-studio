import { studioDb } from "../db";
import type {
  StudioCanvasObject,
  StudioTableCell,
  StudioTableColumn,
  StudioTableData,
  StudioTableRow,
  StudioTextStyle,
} from "../types";
import { addHistory } from "./history";
import { base, cellRef, defaultObjectSize, getTableCell, id, now } from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Tables
 * =============================================================================
 *
 * Word-style table utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating tableData records.
 * - Creating table canvas objects.
 * - Reading and updating table cells.
 * - Adding/removing rows and columns.
 * - Updating row/column sizes and visibility.
 * - Basic merge/unmerge metadata.
 * - Basic sort/filter rule storage.
 *
 * IMPORTANT
 * - Tables are stored inside StudioCanvasObject.tableData.
 * - Spreadsheet/workbook logic should stay in spreadsheet.ts/formulas.ts.
 * - Chart generation from table data should stay in charts.ts.
 * =============================================================================
 */

export interface CreateTableDataInput {
  rows?: number;
  columns?: number;
  showHeader?: boolean;
  showGrid?: boolean;
  caption?: string | null;
}

export interface CreateTableObjectInput extends CreateTableDataInput {
  projectId: string;
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
  name?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  zIndex?: number;
}

export interface UpdateTableCellInput {
  value?: string | number | boolean | null;
  rawValue?: string | number | boolean | null;
  calculatedValue?: string | number | boolean | null;
  formula?: string | null;
  textStyle?: StudioTextStyle;
  fill?: string | null;
  style?: Record<string, unknown>;
}

export interface UpdateTableColumnInput {
  label?: string;
  width?: number;
  hidden?: boolean;
  dataType?: StudioTableColumn["dataType"];
}

export interface UpdateTableRowInput {
  height?: number;
  hidden?: boolean;
  isHeader?: boolean;
}

function createRows(count: number, showHeader = true): StudioTableRow[] {
  return Array.from({ length: Math.max(1, count) }, (_, rowIndex) => ({
    id: id("row"),
    height: 36,
    hidden: false,
    isHeader: showHeader && rowIndex === 0,
  }));
}

function createColumns(count: number): StudioTableColumn[] {
  return Array.from({ length: Math.max(1, count) }, (_, columnIndex) => ({
    id: id("column"),
    label: `Column ${columnIndex + 1}`,
    width: 120,
    hidden: false,
    dataType: "text",
  }));
}

function createCells(rowCount: number, columnCount: number): StudioTableCell[] {
  const cells: StudioTableCell[] = [];

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
      cells.push({
        id: id("cell"),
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

function inferCellValueKind(value: unknown): StudioTableCell["valueKind"] {
  if (value === null || value === undefined || value === "") return "empty";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "text";
}

function normalizeTableData(data: StudioTableData): StudioTableData {
  return {
    ...data,
    cells: data.cells.map((cell) => ({
      ...cell,
      address: cell.address ?? cellRef(cell.rowIndex, cell.columnIndex),
    })),
  };
}

function cloneTableData(data: StudioTableData): StudioTableData {
  return JSON.parse(JSON.stringify(data)) as StudioTableData;
}

async function getTableObject(objectId: string) {
  const object = await studioDb.canvasObjects.get(objectId);
  if (!object || object.isDeleted || object.kind !== "table" || !object.tableData) {
    return null;
  }

  return object;
}

async function saveTableObject(
  before: StudioCanvasObject,
  tableData: StudioTableData,
  label: string,
  operation: "update" | "create" | "delete" = "update"
) {
  const timestamp = now();
  const next: StudioCanvasObject = {
    ...before,
    tableData: normalizeTableData(tableData),
    updatedAt: timestamp,
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation,
    label,
    before,
    after: next,
  });

  return next;
}

/**
 * Creates fresh tableData with rows, columns and cells.
 */
export function createTableData(input: CreateTableDataInput = {}): StudioTableData {
  const rowCount = input.rows ?? 4;
  const columnCount = input.columns ?? 4;

  return {
    rows: createRows(rowCount, input.showHeader ?? true),
    columns: createColumns(columnCount),
    cells: createCells(rowCount, columnCount),
    caption: input.caption ?? null,
    showHeader: input.showHeader ?? true,
    showGrid: input.showGrid ?? true,
    frozenRows: input.showHeader === false ? 0 : 1,
    frozenColumns: 0,
    mergedCells: [],
    sortRules: [],
    filterRules: [],
  };
}

/**
 * Creates a table canvas object.
 */
export async function createTableObject(input: CreateTableObjectInput) {
  const size = defaultObjectSize("table");
  const tableData = createTableData(input);

  const object: StudioCanvasObject = {
    ...base("object"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    masterId: null,
    componentId: null,
    componentInstanceId: null,
    kind: "table",
    name: input.name?.trim() || "Table",
    x: input.x ?? 80,
    y: input.y ?? 80,
    width: input.width ?? size.width,
    height: input.height ?? size.height,
    rotation: 0,
    opacity: 1,
    zIndex: input.zIndex ?? 0,
    locked: false,
    hidden: false,
    visibility: "default",
    fill: "#ffffff",
    stroke: "#d1d5db",
    strokeWidth: 1,
    parentObjectId: null,
    tableData,
    metadata: {},
    style: {},
  };

  await studioDb.canvasObjects.put(object);
  await touchProject(input.projectId);

  await addHistory({
    projectId: object.projectId,
    sceneId: object.sceneId,
    objectId: object.localId,
    operation: "create",
    label: `Created table ${object.name}`,
    after: object,
  });

  return object;
}

/**
 * Gets tableData for one table object.
 */
export async function getTableData(objectId: string) {
  const object = await getTableObject(objectId);
  return object?.tableData ?? null;
}

/**
 * Lists table objects in a project, optionally limited to one scene/artboard.
 */
export async function listTableObjects(input: {
  projectId: string;
  sceneId?: string;
  artboardId?: string;
}) {
  const rows = await studioDb.canvasObjects
    .where("projectId")
    .equals(input.projectId)
    .toArray();

  return rows
    .filter((object) => {
      if (object.isDeleted || object.kind !== "table") return false;
      if (input.sceneId && object.sceneId !== input.sceneId) return false;
      if (input.artboardId && object.artboardId !== input.artboardId) return false;
      return true;
    })
    .sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Updates table-level metadata/settings.
 */
export async function updateTableSettings(
  objectId: string,
  updates: Partial<Pick<StudioTableData, "caption" | "showHeader" | "showGrid" | "frozenRows" | "frozenColumns" | "sortRules" | "filterRules">>
) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const nextData: StudioTableData = {
    ...cloneTableData(object.tableData),
    ...updates,
  };

  return saveTableObject(object, nextData, `Updated table settings for ${object.name}`);
}

/**
 * Gets one table cell by row/column index.
 */
export async function getCell(objectId: string, rowIndex: number, columnIndex: number) {
  const data = await getTableData(objectId);
  if (!data) return null;

  return getTableCell(data, rowIndex, columnIndex);
}

/**
 * Updates or creates one table cell.
 */
export async function updateCell(
  objectId: string,
  rowIndex: number,
  columnIndex: number,
  updates: UpdateTableCellInput
) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  const existingIndex = data.cells.findIndex(
    (cell) => cell.rowIndex === rowIndex && cell.columnIndex === columnIndex
  );

  const value = updates.value ?? updates.rawValue ?? null;
  const nextCell: StudioTableCell = {
    ...(existingIndex >= 0
      ? data.cells[existingIndex]
      : {
          id: id("cell"),
          rowIndex,
          columnIndex,
          address: cellRef(rowIndex, columnIndex),
          value: null,
          rawValue: null,
          calculatedValue: null,
          valueKind: "empty",
          formula: null,
          formulaError: null,
        }),
    ...updates,
    address: cellRef(rowIndex, columnIndex),
    value: updates.value !== undefined ? updates.value : value,
    rawValue: updates.rawValue !== undefined ? updates.rawValue : value,
    calculatedValue:
      updates.calculatedValue !== undefined ? updates.calculatedValue : updates.value ?? value,
    valueKind: updates.formula ? "formula" : inferCellValueKind(updates.value ?? value),
  };

  if (existingIndex >= 0) data.cells[existingIndex] = nextCell;
  else data.cells.push(nextCell);

  return saveTableObject(
    object,
    data,
    `Updated ${cellRef(rowIndex, columnIndex)} in ${object.name}`
  );
}

/**
 * Bulk updates cells in one write.
 */
export async function updateCells(
  objectId: string,
  updates: Array<{ rowIndex: number; columnIndex: number; cell: UpdateTableCellInput }>
) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);

  updates.forEach((update) => {
    const index = data.cells.findIndex(
      (cell) => cell.rowIndex === update.rowIndex && cell.columnIndex === update.columnIndex
    );
    const value = update.cell.value ?? update.cell.rawValue ?? null;
    const nextCell: StudioTableCell = {
      ...(index >= 0
        ? data.cells[index]
        : {
            id: id("cell"),
            rowIndex: update.rowIndex,
            columnIndex: update.columnIndex,
            address: cellRef(update.rowIndex, update.columnIndex),
            value: null,
            rawValue: null,
            calculatedValue: null,
            valueKind: "empty",
            formula: null,
            formulaError: null,
          }),
      ...update.cell,
      address: cellRef(update.rowIndex, update.columnIndex),
      value: update.cell.value !== undefined ? update.cell.value : value,
      rawValue: update.cell.rawValue !== undefined ? update.cell.rawValue : value,
      calculatedValue:
        update.cell.calculatedValue !== undefined
          ? update.cell.calculatedValue
          : update.cell.value ?? value,
      valueKind: update.cell.formula ? "formula" : inferCellValueKind(update.cell.value ?? value),
    };

    if (index >= 0) data.cells[index] = nextCell;
    else data.cells.push(nextCell);
  });

  return saveTableObject(object, data, `Updated ${updates.length} table cells in ${object.name}`);
}

/**
 * Adds a row at the end or before a given index.
 */
export async function addRow(objectId: string, insertAt?: number) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  const rowIndex = insertAt ?? data.rows.length;
  const nextRow: StudioTableRow = {
    id: id("row"),
    height: 36,
    hidden: false,
    isHeader: false,
  };

  data.rows.splice(rowIndex, 0, nextRow);
  data.cells = data.cells.map((cell) =>
    cell.rowIndex >= rowIndex
      ? { ...cell, rowIndex: cell.rowIndex + 1, address: cellRef(cell.rowIndex + 1, cell.columnIndex) }
      : cell
  );

  data.columns.forEach((_, columnIndex) => {
    data.cells.push({
      id: id("cell"),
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
  });

  return saveTableObject(object, data, `Added row to ${object.name}`);
}

/**
 * Removes one row and shifts cells above it.
 */
export async function removeRow(objectId: string, rowIndex: number) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  if (data.rows.length <= 1 || rowIndex < 0 || rowIndex >= data.rows.length) return object;

  data.rows.splice(rowIndex, 1);
  data.cells = data.cells
    .filter((cell) => cell.rowIndex !== rowIndex)
    .map((cell) =>
      cell.rowIndex > rowIndex
        ? { ...cell, rowIndex: cell.rowIndex - 1, address: cellRef(cell.rowIndex - 1, cell.columnIndex) }
        : cell
    );

  data.mergedCells = data.mergedCells?.filter((merge) => merge.rowIndex !== rowIndex) ?? [];

  return saveTableObject(object, data, `Removed row from ${object.name}`);
}

/**
 * Adds a column at the end or before a given index.
 */
export async function addColumn(objectId: string, insertAt?: number) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  const columnIndex = insertAt ?? data.columns.length;
  const nextColumn: StudioTableColumn = {
    id: id("column"),
    label: `Column ${data.columns.length + 1}`,
    width: 120,
    hidden: false,
    dataType: "text",
  };

  data.columns.splice(columnIndex, 0, nextColumn);
  data.cells = data.cells.map((cell) =>
    cell.columnIndex >= columnIndex
      ? { ...cell, columnIndex: cell.columnIndex + 1, address: cellRef(cell.rowIndex, cell.columnIndex + 1) }
      : cell
  );

  data.rows.forEach((_, rowIndex) => {
    data.cells.push({
      id: id("cell"),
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
  });

  return saveTableObject(object, data, `Added column to ${object.name}`);
}

/**
 * Removes one column and shifts cells after it.
 */
export async function removeColumn(objectId: string, columnIndex: number) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  if (data.columns.length <= 1 || columnIndex < 0 || columnIndex >= data.columns.length) return object;

  data.columns.splice(columnIndex, 1);
  data.cells = data.cells
    .filter((cell) => cell.columnIndex !== columnIndex)
    .map((cell) =>
      cell.columnIndex > columnIndex
        ? { ...cell, columnIndex: cell.columnIndex - 1, address: cellRef(cell.rowIndex, cell.columnIndex - 1) }
        : cell
    );

  data.mergedCells = data.mergedCells?.filter((merge) => merge.columnIndex !== columnIndex) ?? [];

  return saveTableObject(object, data, `Removed column from ${object.name}`);
}

/**
 * Updates one column definition.
 */
export async function updateColumn(
  objectId: string,
  columnIndex: number,
  updates: UpdateTableColumnInput
) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  if (!data.columns[columnIndex]) return object;

  data.columns[columnIndex] = {
    ...data.columns[columnIndex],
    ...updates,
  };

  return saveTableObject(object, data, `Updated column in ${object.name}`);
}

/**
 * Updates one row definition.
 */
export async function updateRow(
  objectId: string,
  rowIndex: number,
  updates: UpdateTableRowInput
) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  if (!data.rows[rowIndex]) return object;

  data.rows[rowIndex] = {
    ...data.rows[rowIndex],
    ...updates,
  };

  return saveTableObject(object, data, `Updated row in ${object.name}`);
}

/**
 * Stores merge metadata and keeps the top-left cell as the editable value.
 */
export async function mergeCells(
  objectId: string,
  rowIndex: number,
  columnIndex: number,
  rowSpan: number,
  colSpan: number
) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  const merge = {
    rowIndex,
    columnIndex,
    rowSpan: Math.max(1, rowSpan),
    colSpan: Math.max(1, colSpan),
  };

  data.mergedCells = [
    ...(data.mergedCells ?? []).filter(
      (item) => !(item.rowIndex === rowIndex && item.columnIndex === columnIndex)
    ),
    merge,
  ];

  data.cells = data.cells.map((cell) =>
    cell.rowIndex === rowIndex && cell.columnIndex === columnIndex
      ? { ...cell, rowSpan: merge.rowSpan, colSpan: merge.colSpan }
      : cell
  );

  return saveTableObject(object, data, `Merged cells in ${object.name}`);
}

/**
 * Removes merge metadata for a top-left cell.
 */
export async function unmergeCells(objectId: string, rowIndex: number, columnIndex: number) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  data.mergedCells = (data.mergedCells ?? []).filter(
    (item) => !(item.rowIndex === rowIndex && item.columnIndex === columnIndex)
  );

  data.cells = data.cells.map((cell) =>
    cell.rowIndex === rowIndex && cell.columnIndex === columnIndex
      ? { ...cell, rowSpan: undefined, colSpan: undefined }
      : cell
  );

  return saveTableObject(object, data, `Unmerged cells in ${object.name}`);
}

/**
 * Stores sort rules on the table. Rendering/query code can apply them later.
 */
export async function setTableSortRules(
  objectId: string,
  sortRules: NonNullable<StudioTableData["sortRules"]>
) {
  return updateTableSettings(objectId, { sortRules });
}

/**
 * Stores filter rules on the table. Rendering/query code can apply them later.
 */
export async function setTableFilterRules(
  objectId: string,
  filterRules: NonNullable<StudioTableData["filterRules"]>
) {
  return updateTableSettings(objectId, { filterRules });
}

/**
 * Clears table values while keeping structure and styling.
 */
export async function clearTableValues(objectId: string) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  data.cells = data.cells.map((cell) => ({
    ...cell,
    value: null,
    rawValue: null,
    calculatedValue: null,
    valueKind: "empty",
    formula: null,
    formulaError: null,
  }));

  return saveTableObject(object, data, `Cleared table values in ${object.name}`);
}

/**
 * Converts a table to a simple 2D value matrix.
 */
export function tableToMatrix(data: StudioTableData) {
  return data.rows.map((_, rowIndex) =>
    data.columns.map((_, columnIndex) => {
      const cell = getTableCell(data, rowIndex, columnIndex);
      return cell?.calculatedValue ?? cell?.value ?? null;
    })
  );
}

/**
 * Replaces all values from a 2D matrix, expanding rows/columns if needed.
 */
export async function replaceTableValuesFromMatrix(
  objectId: string,
  matrix: Array<Array<string | number | boolean | null>>
) {
  const object = await getTableObject(objectId);
  if (!object || !object.tableData) return null;

  const data = cloneTableData(object.tableData);
  const rowCount = Math.max(data.rows.length, matrix.length, 1);
  const columnCount = Math.max(data.columns.length, ...matrix.map((row) => row.length), 1);

  while (data.rows.length < rowCount) {
    data.rows.push({ id: id("row"), height: 36, hidden: false, isHeader: false });
  }

  while (data.columns.length < columnCount) {
    data.columns.push({
      id: id("column"),
      label: `Column ${data.columns.length + 1}`,
      width: 120,
      hidden: false,
      dataType: "text",
    });
  }

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
      const value = matrix[rowIndex]?.[columnIndex] ?? null;
      const cellIndex = data.cells.findIndex(
        (cell) => cell.rowIndex === rowIndex && cell.columnIndex === columnIndex
      );
      const nextCell: StudioTableCell = {
        ...(cellIndex >= 0
          ? data.cells[cellIndex]
          : {
              id: id("cell"),
              rowIndex,
              columnIndex,
              address: cellRef(rowIndex, columnIndex),
            }),
        rowIndex,
        columnIndex,
        address: cellRef(rowIndex, columnIndex),
        value,
        rawValue: value,
        calculatedValue: value,
        valueKind: inferCellValueKind(value),
        formula: null,
        formulaError: null,
      };

      if (cellIndex >= 0) data.cells[cellIndex] = nextCell;
      else data.cells.push(nextCell);
    }
  }

  return saveTableObject(object, data, `Replaced table values in ${object.name}`);
}
