import { nanoid } from "nanoid";
import type {
  StudioCanvasObject,
  StudioObjectKind,
  StudioPageLayout,
  StudioSpacing,
  StudioTableData,
  StudioWorkbookData,
} from "../types";

/**
 * =============================================================================
 * Eleeveon Studio Helpers
 * =============================================================================
 *
 * Shared helper functions used throughout the Studio local engine.
 *
 * IMPORTANT
 * - Keep this file dependency-light.
 * - Do NOT import studioDb here.
 * - Do NOT perform CRUD operations here.
 * - Only include reusable utilities that every module can share.
 *
 * Modules using this file:
 * - projects.ts
 * - scenes.ts
 * - artboards.ts
 * - layers.ts
 * - objects.ts
 * - assets.ts
 * - spreadsheet.ts
 * - tables.ts
 * - formulas.ts
 * - charts.ts
 * - runtime.ts
 * - renderer.ts
 * - history.ts
 * - imports.ts
 * - exports.ts
 * =============================================================================
 */

export function now() {
  return Date.now();
}

export function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function base(prefix: string) {
  const timestamp = now();

  return {
    localId: id(prefix),
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
  };
}

export function spacing(all = 48): StudioSpacing {
  return {
    top: all,
    right: all,
    bottom: all,
    left: all,
    unit: "px",
  };
}

export function defaultLayout(
  width: number,
  height: number
): StudioPageLayout {
  return {
    orientation: width >= height ? "landscape" : "portrait",
    width,
    height,
    unit: "px",
    margin: spacing(48),
    columns: 1,
    columnGap: 24,
    bleed: spacing(0),
    safeArea: spacing(24),
    showGrid: true,
    snapToGrid: false,
    gridSize: 10,
    rulers: true,
    guides: [],
    baselineGrid: 8,
  };
}

export function columnLabel(index: number): string {
  let label = "";
  let value = index + 1;

  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }

  return label;
}

export function lettersToColumnIndex(letters: string): number {
  return (
    letters
      .toUpperCase()
      .split("")
      .reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1
  );
}

export function cellRef(rowIndex: number, columnIndex: number): string {
  return `${columnLabel(columnIndex)}${rowIndex + 1}`;
}

export function parseCellAddress(address: string) {
  const match = address.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!match) return null;

  return {
    columnIndex: lettersToColumnIndex(match[1]),
    rowIndex: Number(match[2]) - 1,
  };
}

export function getTableCell(
  data: StudioTableData,
  rowIndex: number,
  columnIndex: number
) {
  return (
    data.cells.find(
      (cell) =>
        cell.rowIndex === rowIndex && cell.columnIndex === columnIndex
    ) ?? null
  );
}

export function getCellByAddress(
  data: StudioTableData,
  address: string
) {
  const parsed = parseCellAddress(address);
  if (!parsed) return null;

  return getTableCell(data, parsed.rowIndex, parsed.columnIndex);
}

export function activeSheet(workbookData: StudioWorkbookData) {
  return (
    workbookData.sheets.find(
      (sheet) => sheet.id === workbookData.activeSheetId
    ) ??
    workbookData.sheets[0] ??
    null
  );
}

export function defaultObjectSize(kind: StudioObjectKind) {
  switch (kind) {
    case "circle":
      return { width: 140, height: 140 };
    case "line":
    case "arrow":
    case "connector":
      return { width: 260, height: 40 };
    case "button":
      return { width: 180, height: 56 };
    case "quiz":
      return { width: 340, height: 170 };
    case "table":
      return { width: 520, height: 240 };
    case "spreadsheet":
      return { width: 760, height: 440 };
    case "chart":
      return { width: 460, height: 300 };
    case "video":
      return { width: 360, height: 220 };
    case "audio":
      return { width: 320, height: 120 };
    case "ide":
      return { width: 760, height: 460 };
    case "model3d":
    case "scene3d":
      return { width: 360, height: 260 };
    case "heading":
      return { width: 520, height: 72 };
    case "paragraph":
    case "quote":
      return { width: 520, height: 120 };
    case "frame":
      return { width: 520, height: 320 };
    default:
      return { width: 220, height: 90 };
  }
}
