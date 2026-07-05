"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import { renderTableData } from "../../../../lib/studio/local";
import type {
  StudioBorderStyle,
  StudioCanvasObject,
  StudioHorizontalAlign,
  StudioTableCell,
  StudioTableData,
  StudioTextStyle,
  StudioVerticalAlign,
} from "../../../../lib/studio/types";

export interface TableRendererProps {
  object: StudioCanvasObject;
  maxRows?: number;
  maxColumns?: number;
}

const DEFAULT_MAX_ROWS = 40;
const DEFAULT_MAX_COLUMNS = 18;

const s: Record<string, CSSProperties> = {
  wrap: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    boxSizing: "border-box",
    background: "#ffffff",
    color: "#111827",
    display: "flex",
    flexDirection: "column",
  },
  caption: {
    flex: "0 0 auto",
    padding: "6px 8px",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "#e5e7eb",
    fontSize: 11,
    fontWeight: 900,
    color: "#475569",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    background: "#f8fafc",
  },
  viewport: {
    flex: "1 1 auto",
    minHeight: 0,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    height: "100%",
    borderCollapse: "collapse",
    tableLayout: "fixed",
    fontSize: 12,
  },
  cell: {
    padding: "5px 6px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    verticalAlign: "middle",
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
  errorText: {
    color: "#dc2626",
    fontWeight: 900,
  },
  formulaBadge: {
    marginLeft: 4,
    fontSize: 9,
    fontWeight: 900,
    color: "#2563eb",
  },
};

export function TableRenderer({
  object,
  maxRows = DEFAULT_MAX_ROWS,
  maxColumns = DEFAULT_MAX_COLUMNS,
}: TableRendererProps) {
  const tableData = object.tableData ?? object.sheetData;

  if (!tableData) {
    return <EmptyTable title={object.kind === "pivotTable" ? "Pivot table" : "Table"} />;
  }

  return (
    <RenderedTableObject
      tableData={tableData}
      title={tableData.caption ?? object.name}
      maxRows={maxRows}
      maxColumns={maxColumns}
    />
  );
}

export function RenderedTableObject({
  tableData,
  title,
  maxRows = DEFAULT_MAX_ROWS,
  maxColumns = DEFAULT_MAX_COLUMNS,
}: {
  tableData: StudioTableData;
  title?: string | null;
  maxRows?: number;
  maxColumns?: number;
}) {
  const snapshot = useMemo(() => renderTableData(tableData), [tableData]);

  const visibleRows = snapshot.rows.filter((row) => !row.hidden).slice(0, maxRows);
  const visibleColumns = snapshot.columns
    .filter((column) => !column.hidden)
    .slice(0, maxColumns);

  const cellMap = useMemo(() => {
    const map = new Map<string, StudioTableCell>();
    for (const cell of snapshot.cells) {
      map.set(`${cell.rowIndex}:${cell.columnIndex}`, cell);
    }
    return map;
  }, [snapshot.cells]);

  if (!visibleRows.length || !visibleColumns.length) {
    return <EmptyTable title="Empty table" />;
  }

  return (
    <div style={s.wrap}>
      {title ? <div style={s.caption}>{title}</div> : null}

      <div style={s.viewport}>
        <table style={s.table}>
          <tbody>
            {visibleRows.map((row, visibleRowIndex) => {
              const sourceRowIndex = snapshot.rows.findIndex((item) => item.id === row.id);
              const rowHeight = row.height ?? undefined;

              return (
                <tr key={row.id} style={{ height: rowHeight }}>
                  {visibleColumns.map((column, visibleColumnIndex) => {
                    const sourceColumnIndex = snapshot.columns.findIndex(
                      (item) => item.id === column.id,
                    );
                    const cell =
                      cellMap.get(`${sourceRowIndex}:${sourceColumnIndex}`) ??
                      cellMap.get(`${visibleRowIndex}:${visibleColumnIndex}`);

                    const isHeader =
                      row.isHeader ||
                      Boolean(snapshot.showHeader && visibleRowIndex === 0);

                    return (
                      <td
                        key={`${row.id}:${column.id}`}
                        style={cellStyle(cell, isHeader, column.width)}
                        colSpan={cell?.colSpan}
                        rowSpan={cell?.rowSpan}
                        title={cellTitle(cell)}
                      >
                        <CellContent cell={cell} fallback={isHeader ? column.label : ""} />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CellContent({
  cell,
  fallback,
}: {
  cell?: StudioTableCell;
  fallback: string;
}) {
  const hasError = Boolean(cell?.formulaError);
  const value = String(
    cell?.calculatedValue ??
      cell?.value ??
      cell?.rawValue ??
      (hasError ? `#${cell?.formulaError}` : fallback),
  );

  return (
    <>
      <span style={hasError ? s.errorText : undefined}>{value}</span>
      {cell?.formula ? <span style={s.formulaBadge}>fx</span> : null}
    </>
  );
}

function cellStyle(
  cell: StudioTableCell | undefined,
  isHeader: boolean,
  width?: number,
): CSSProperties {
  const textStyle = cell?.textStyle;
  const fill = cell?.fill ?? stringFromStyle(cell?.style, "background");

  return {
    ...s.cell,
    width,
    background: fill ?? (isHeader ? "#f8fafc" : "#ffffff"),
    color: textStyle?.color ?? (cell?.formulaError ? "#dc2626" : "#334155"),
    fontFamily: textStyle?.fontFamily,
    fontSize: textStyle?.fontSize,
    fontStyle: textStyle?.fontStyle,
    fontWeight: textStyle?.fontWeight ?? (isHeader ? 900 : 500),
    textAlign: toCssTextAlign(textStyle?.textAlign),
    verticalAlign: toCssVerticalAlign(textStyle?.verticalAlign),
    lineHeight: textStyle?.lineHeight,
    letterSpacing: textStyle?.letterSpacing,
    textDecorationLine: toCssTextDecoration(textStyle?.textDecoration),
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

function cellTitle(cell?: StudioTableCell) {
  if (!cell) return undefined;
  if (cell.formulaError) return `Formula error: ${cell.formulaError}`;
  if (cell.formula) return cell.formula;
  const value = cell.calculatedValue ?? cell.value ?? cell.rawValue;
  return value == null ? undefined : String(value);
}

function EmptyTable({ title }: { title: string }) {
  return (
    <div style={s.empty}>
      <div>{title}</div>
    </div>
  );
}

function stringFromStyle(style: Record<string, unknown> | undefined, key: string) {
  const value = style?.[key];
  return typeof value === "string" ? value : undefined;
}

function toCssTextAlign(align?: StudioHorizontalAlign): CSSProperties["textAlign"] {
  if (align === "center") return "center";
  if (align === "right") return "right";
  if (align === "justify") return "justify";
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
  return border.style;
}

export default TableRenderer;
