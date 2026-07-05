"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import {
  renderTableData,
  renderWorkbookData,
} from "../../../../lib/studio/local";
import type {
  StudioBorderStyle,
  StudioCanvasObject,
  StudioHorizontalAlign,
  StudioSheetData,
  StudioTableCell,
  StudioTextStyle,
  StudioVerticalAlign,
  StudioWorkbookData,
} from "../../../../lib/studio/types";

export interface SpreadsheetRendererProps {
  object: StudioCanvasObject;
  maxRows?: number;
  maxColumns?: number;
}

const DEFAULT_MAX_ROWS = 50;
const DEFAULT_MAX_COLUMNS = 20;
const ROW_HEADER_WIDTH = 38;

const s: Record<string, CSSProperties> = {
  shell: {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    boxSizing: "border-box",
    background: "#ffffff",
    color: "#111827",
    fontFamily:
      "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
  },
  formulaBar: {
    flex: "0 0 auto",
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "5px 6px",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "#e5e7eb",
    background: "#f8fafc",
    minWidth: 0,
  },
  nameBox: {
    flex: "0 0 auto",
    width: 72,
    padding: "4px 6px",
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    background: "#ffffff",
    color: "#475569",
    fontSize: 10,
    fontWeight: 900,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    boxSizing: "border-box",
  },
  fx: {
    flex: "0 0 auto",
    color: "#2563eb",
    fontSize: 11,
    fontWeight: 950,
    fontStyle: "italic",
  },
  formulaValue: {
    flex: "1 1 auto",
    minWidth: 0,
    padding: "4px 6px",
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    background: "#ffffff",
    color: "#334155",
    fontSize: 10,
    fontWeight: 700,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    boxSizing: "border-box",
  },
  gridWrap: {
    flex: "1 1 auto",
    minHeight: 0,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    height: "100%",
    borderCollapse: "collapse",
    tableLayout: "fixed",
    fontSize: 11,
  },
  corner: {
    width: ROW_HEADER_WIDTH,
    minWidth: ROW_HEADER_WIDTH,
    maxWidth: ROW_HEADER_WIDTH,
    background: "#f1f5f9",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e2e8f0",
  },
  columnHeader: {
    padding: "4px 5px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e2e8f0",
    background: "#f1f5f9",
    color: "#64748b",
    fontSize: 10,
    fontWeight: 950,
    textAlign: "center",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  rowHeader: {
    width: ROW_HEADER_WIDTH,
    minWidth: ROW_HEADER_WIDTH,
    maxWidth: ROW_HEADER_WIDTH,
    padding: "4px 5px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e2e8f0",
    background: "#f1f5f9",
    color: "#64748b",
    fontSize: 10,
    fontWeight: 950,
    textAlign: "center",
    boxSizing: "border-box",
  },
  cell: {
    padding: "4px 5px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    verticalAlign: "middle",
    boxSizing: "border-box",
  },
  tabs: {
    flex: "0 0 auto",
    display: "flex",
    alignItems: "center",
    gap: 4,
    padding: "4px 5px",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "#e5e7eb",
    background: "#f8fafc",
    overflow: "hidden",
  },
  tab: {
    flex: "0 0 auto",
    maxWidth: 120,
    padding: "4px 8px",
    borderRadius: 999,
    fontSize: 10,
    fontWeight: 900,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  meta: {
    marginLeft: "auto",
    flex: "0 0 auto",
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: 900,
    whiteSpace: "nowrap",
  },
  empty: {
    width: "100%",
    height: "100%",
    display: "grid",
    placeItems: "center",
    background: "#f8fafc",
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: 900,
    textAlign: "center",
    padding: 12,
    boxSizing: "border-box",
  },
  formulaBadge: {
    marginLeft: 4,
    fontSize: 9,
    fontWeight: 950,
    color: "#2563eb",
  },
};

export function SpreadsheetRenderer({
  object,
  maxRows = DEFAULT_MAX_ROWS,
  maxColumns = DEFAULT_MAX_COLUMNS,
}: SpreadsheetRendererProps) {
  if (object.workbookData) {
    return (
      <WorkbookPreview workbook={object.workbookData} maxRows={maxRows} maxColumns={maxColumns} />
    );
  }

  if (object.sheetData) {
    return <SheetPreview sheet={object.sheetData} maxRows={maxRows} maxColumns={maxColumns} />;
  }

  if (object.tableData) {
    return (
      <SheetPreview
        sheet={{
          ...object.tableData,
          sheetName: object.tableData.caption ?? object.name ?? "Sheet 1",
        }}
        maxRows={maxRows}
        maxColumns={maxColumns}
      />
    );
  }

  return <EmptySpreadsheet title="Spreadsheet" />;
}

export function WorkbookPreview({
  workbook,
  maxRows = DEFAULT_MAX_ROWS,
  maxColumns = DEFAULT_MAX_COLUMNS,
}: {
  workbook: StudioWorkbookData;
  maxRows?: number;
  maxColumns?: number;
}) {
  const snapshot = useMemo(() => renderWorkbookData(workbook), [workbook]);
  const active =
    snapshot.sheets.find((sheet) => sheet.id === snapshot.activeSheetId) ??
    snapshot.sheets.find((sheet) => !sheet.hidden) ??
    snapshot.sheets[0];

  if (!active) return <EmptySpreadsheet title="Empty workbook" />;

  return (
    <SpreadsheetShell
      table={active.table}
      sheetName={active.name}
      sheets={snapshot.sheets.map((sheet) => ({
        id: sheet.id,
        name: sheet.name,
        active: sheet.id === active.id,
        hidden: Boolean(sheet.hidden),
      }))}
      namedRangeCount={workbook.namedRanges?.length ?? 0}
      maxRows={maxRows}
      maxColumns={maxColumns}
    />
  );
}

export function SheetPreview({
  sheet,
  maxRows = DEFAULT_MAX_ROWS,
  maxColumns = DEFAULT_MAX_COLUMNS,
}: {
  sheet: StudioSheetData;
  maxRows?: number;
  maxColumns?: number;
}) {
  const table = useMemo(() => renderTableData(sheet), [sheet]);

  return (
    <SpreadsheetShell
      table={table}
      sheetName={sheet.sheetName || "Sheet"}
      activeCellAddress={sheet.activeCellAddress}
      selectedRange={sheet.selectedRange}
      namedRangeCount={sheet.namedRanges?.length ?? 0}
      maxRows={maxRows}
      maxColumns={maxColumns}
    />
  );
}

function SpreadsheetShell({
  table,
  sheetName,
  sheets,
  activeCellAddress,
  selectedRange,
  namedRangeCount,
  maxRows,
  maxColumns,
}: {
  table: ReturnType<typeof renderTableData>;
  sheetName: string;
  sheets?: Array<{ id: string; name: string; active: boolean; hidden?: boolean }>;
  activeCellAddress?: string | null;
  selectedRange?: string | null;
  namedRangeCount: number;
  maxRows: number;
  maxColumns: number;
}) {
  const visibleRows = table.rows.filter((row) => !row.hidden).slice(0, maxRows);
  const visibleColumns = table.columns.filter((column) => !column.hidden).slice(0, maxColumns);

  const cellMap = useMemo(() => {
    const map = new Map<string, StudioTableCell>();
    for (const cell of table.cells) {
      map.set(`${cell.rowIndex}:${cell.columnIndex}`, cell);
      if (cell.address) map.set(cell.address.toUpperCase(), cell);
    }
    return map;
  }, [table.cells]);

  const activeAddress = activeCellAddress ?? selectedRange ?? "A1";
  const activeCell = cellMap.get(activeAddress.toUpperCase());
  const formulaValue =
    activeCell?.formula ??
    String(activeCell?.calculatedValue ?? activeCell?.value ?? activeCell?.rawValue ?? "");

  if (!visibleRows.length || !visibleColumns.length) {
    return <EmptySpreadsheet title={sheetName || "Empty spreadsheet"} />;
  }

  return (
    <div style={s.shell}>
      <div style={s.formulaBar}>
        <div style={s.nameBox}>{activeAddress}</div>
        <div style={s.fx}>fx</div>
        <div style={s.formulaValue}>{formulaValue || " "}</div>
      </div>

      <div style={s.gridWrap}>
        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.corner} />
              {visibleColumns.map((column, visibleColumnIndex) => (
                <th
                  key={column.id}
                  style={{ ...s.columnHeader, width: column.width }}
                  title={column.label}
                >
                  {column.label || columnName(visibleColumnIndex)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {visibleRows.map((row, visibleRowIndex) => {
              const sourceRowIndex = table.rows.findIndex((item) => item.id === row.id);

              return (
                <tr key={row.id} style={{ height: row.height }}>
                  <th style={s.rowHeader}>{sourceRowIndex + 1}</th>

                  {visibleColumns.map((column, visibleColumnIndex) => {
                    const sourceColumnIndex = table.columns.findIndex((item) => item.id === column.id);
                    const address = `${columnName(sourceColumnIndex)}${sourceRowIndex + 1}`;
                    const cell =
                      cellMap.get(address) ??
                      cellMap.get(`${sourceRowIndex}:${sourceColumnIndex}`) ??
                      cellMap.get(`${visibleRowIndex}:${visibleColumnIndex}`);

                    const isActive =
                      activeAddress.toUpperCase() === address ||
                      activeCellAddress?.toUpperCase() === cell?.address?.toUpperCase();

                    return (
                      <td
                        key={`${row.id}:${column.id}`}
                        style={spreadsheetCellStyle(cell, isActive, column.width)}
                        colSpan={cell?.colSpan}
                        rowSpan={cell?.rowSpan}
                        title={cellTitle(cell, address)}
                      >
                        <CellValue cell={cell} />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={s.tabs}>
        {sheets?.length ? (
          sheets
            .filter((sheet) => !sheet.hidden)
            .slice(0, 8)
            .map((sheet) => (
              <span
                key={sheet.id}
                style={{
                  ...s.tab,
                  background: sheet.active ? "#111827" : "#e5e7eb",
                  color: sheet.active ? "#ffffff" : "#475569",
                }}
                title={sheet.name}
              >
                {sheet.name}
              </span>
            ))
        ) : (
          <span style={{ ...s.tab, background: "#111827", color: "#ffffff" }}>{sheetName}</span>
        )}

        <span style={s.meta}>
          {namedRangeCount
            ? `${namedRangeCount} named range${namedRangeCount === 1 ? "" : "s"}`
            : "Preview"}
        </span>
      </div>
    </div>
  );
}

function CellValue({ cell }: { cell?: StudioTableCell }) {
  if (!cell) return null;

  const hasError = Boolean(cell.formulaError);
  const value = String(
    cell.calculatedValue ??
      cell.value ??
      cell.rawValue ??
      (hasError ? `#${cell.formulaError}` : ""),
  );

  return (
    <>
      <span style={hasError ? { color: "#dc2626", fontWeight: 950 } : undefined}>{value}</span>
      {cell.formula ? <span style={s.formulaBadge}>fx</span> : null}
    </>
  );
}

function spreadsheetCellStyle(
  cell: StudioTableCell | undefined,
  isActive: boolean,
  width?: number,
): CSSProperties {
  const textStyle = cell?.textStyle;
  const fill = cell?.fill ?? stringFromStyle(cell?.style, "background");

  return {
    ...s.cell,
    width,
    background: fill ?? "#ffffff",
    color: textStyle?.color ?? (cell?.formulaError ? "#dc2626" : "#334155"),
    fontFamily: textStyle?.fontFamily,
    fontSize: textStyle?.fontSize,
    fontStyle: textStyle?.fontStyle,
    fontWeight: textStyle?.fontWeight ?? 500,
    textAlign: toCssTextAlign(textStyle?.textAlign, cell),
    verticalAlign: toCssVerticalAlign(textStyle?.verticalAlign),
    lineHeight: textStyle?.lineHeight,
    letterSpacing: textStyle?.letterSpacing,
    textDecorationLine: toCssTextDecoration(textStyle?.textDecoration),
    outlineWidth: isActive ? 2 : undefined,
    outlineStyle: isActive ? "solid" : undefined,
    outlineColor: isActive ? "#2563eb" : undefined,
    outlineOffset: isActive ? -2 : undefined,
    borderTopWidth: borderWidth(cell?.borders?.top),
    borderTopStyle: borderStyle(cell?.borders?.top),
    borderTopColor: borderColor(cell?.borders?.top),
    borderRightWidth: borderWidth(cell?.borders?.right),
    borderRightStyle: borderStyle(cell?.borders?.right),
    borderRightColor: borderColor(cell?.borders?.right),
    borderBottomWidth: borderWidth(cell?.borders?.bottom),
    borderBottomStyle: borderStyle(cell?.borders?.bottom),
    borderBottomColor: borderColor(cell?.borders?.bottom),
    borderLeftWidth: borderWidth(cell?.borders?.left),
    borderLeftStyle: borderStyle(cell?.borders?.left),
    borderLeftColor: borderColor(cell?.borders?.left),
  };
}

function EmptySpreadsheet({ title }: { title: string }) {
  return (
    <div style={s.empty}>
      <div>{title}</div>
    </div>
  );
}

function cellTitle(cell: StudioTableCell | undefined, address: string) {
  if (!cell) return address;
  if (cell.formulaError) return `${address}: #${cell.formulaError}`;
  if (cell.formula) return `${address}: ${cell.formula}`;
  const value = cell.calculatedValue ?? cell.value ?? cell.rawValue;
  return value == null ? address : `${address}: ${String(value)}`;
}

function columnName(index: number) {
  let n = Math.max(0, index);
  let name = "";

  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);

  return name;
}

function stringFromStyle(style: Record<string, unknown> | undefined, key: string) {
  const value = style?.[key];
  return typeof value === "string" ? value : undefined;
}

function toCssTextAlign(
  align: StudioHorizontalAlign | undefined,
  cell?: StudioTableCell,
): CSSProperties["textAlign"] {
  if (align === "center") return "center";
  if (align === "right") return "right";
  if (align === "justify") return "justify";

  const value = cell?.calculatedValue ?? cell?.value ?? cell?.rawValue;
  if (typeof value === "number") return "right";
  if (typeof value === "boolean") return "center";
  return "left";
}

function toCssVerticalAlign(align?: StudioVerticalAlign): CSSProperties["verticalAlign"] {
  if (align === "bottom") return "bottom";
  if (align === "middle") return "middle";
  return "top";
}

function toCssTextDecoration(
  decoration?: StudioTextStyle["textDecoration"],
): CSSProperties["textDecorationLine"] {
  if (decoration === "underline") return "underline";
  if (decoration === "line-through") return "line-through";
  return undefined;
}

function borderWidth(border?: StudioBorderStyle): number {
  if (!border || border.style === "none") return 1;
  return border.width ?? 1;
}

function borderColor(border?: StudioBorderStyle): string {
  if (!border || border.style === "none") return "#e5e7eb";
  return border.color ?? "#e5e7eb";
}

function borderStyle(border?: StudioBorderStyle): CSSProperties["borderTopStyle"] {
  if (!border || border.style === "none") return "solid";
  if (border.style === "dash") return "dashed";
  if (border.style === "dot") return "dotted";
  if (border.style === "double") return "double";
  return "solid";
}

export default SpreadsheetRenderer;
