"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { studioDb } from "../../../../lib/studio/db";
import { renderTableData } from "../../../../lib/studio/local";
import type { StudioCanvasObject, StudioTableCell, StudioTableData } from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioTablePanelProps {
  object?: StudioCanvasObject | null;
  onChanged?: () => void;
}

const s: Record<string, CSSProperties> = {
  grid: { display: "grid", gap: 10 },
  card: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 14, background: "#fff", padding: 10, display: "grid", gap: 8 },
  title: { fontSize: 12, fontWeight: 950, color: "#111827" },
  sub: { fontSize: 10, fontWeight: 800, color: "#94a3b8" },
  input: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box" },
  tableWrap: { maxHeight: 180, overflow: "auto", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 12 },
  table: { width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: 11 },
  cell: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", padding: "5px 6px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
};

export function StudioTablePanel({ object, onChanged }: StudioTablePanelProps) {
  const [rows, setRows] = useState("4");
  const [columns, setColumns] = useState("4");
  const [caption, setCaption] = useState("Table");
  const [cellAddress, setCellAddress] = useState("A1");
  const [cellValue, setCellValue] = useState("");

  const table = object?.tableData ?? object?.sheetData ?? null;
  const snapshot = useMemo(() => (table ? renderTableData(table) : null), [table]);

  async function createOrResetTable() {
    if (!object?.localId) return;
    const tableData = makeTable(Number(rows) || 4, Number(columns) || 4, caption.trim() || "Table");
    await studioDb.canvasObjects.update(object.localId, { kind: "table", tableData, updatedAt: Date.now() });
    onChanged?.();
  }

  async function updateCell() {
    if (!object?.localId || !table) return;
    const address = cellAddress.trim().toUpperCase();
    const position = parseAddress(address);
    if (!position) return;

    const nextCells = [...table.cells];
    const index = nextCells.findIndex((cell) => cell.rowIndex === position.rowIndex && cell.columnIndex === position.columnIndex);
    const nextCell: StudioTableCell = {
      id: index >= 0 ? nextCells[index].id : uid("cell"),
      rowIndex: position.rowIndex,
      columnIndex: position.columnIndex,
      address,
      value: cellValue,
      rawValue: cellValue,
      valueKind: cellValue.startsWith("=") ? "formula" : Number.isFinite(Number(cellValue)) && cellValue.trim() ? "number" : "text",
      formula: cellValue.startsWith("=") ? cellValue : null,
    };

    if (index >= 0) nextCells[index] = { ...nextCells[index], ...nextCell };
    else nextCells.push(nextCell);

    await studioDb.canvasObjects.update(object.localId, { tableData: { ...table, cells: nextCells }, updatedAt: Date.now() });
    onChanged?.();
  }

  return (
    <Panel title="Tables" subtitle={object ? object.name : "Select a table object"} bodyStyle={s.grid}>
      <section style={s.card}>
        <div style={s.title}>Create / reset table</div>
        <Row>
          <input value={rows} onChange={(e) => setRows(e.target.value)} style={s.input} placeholder="Rows" />
          <input value={columns} onChange={(e) => setColumns(e.target.value)} style={s.input} placeholder="Columns" />
        </Row>
        <input value={caption} onChange={(e) => setCaption(e.target.value)} style={s.input} placeholder="Caption" />
        <StudioButton tone="dark" onClick={createOrResetTable} disabled={!object}>Apply table</StudioButton>
      </section>

      <section style={s.card}>
        <div style={s.title}>Cell editor</div>
        <Row>
          <input value={cellAddress} onChange={(e) => setCellAddress(e.target.value)} style={s.input} placeholder="A1" />
          <input value={cellValue} onChange={(e) => setCellValue(e.target.value)} style={s.input} placeholder="Value or =formula" />
        </Row>
        <StudioButton tone="tiny" onClick={updateCell} disabled={!table}>Update cell</StudioButton>
      </section>

      <section style={s.card}>
        <div style={s.title}>Preview</div>
        {snapshot ? (
          <div style={s.tableWrap}>
            <table style={s.table}>
              <tbody>
                {snapshot.rows.filter((row) => !row.hidden).slice(0, 8).map((row, ri) => (
                  <tr key={row.id}>
                    {snapshot.columns.filter((col) => !col.hidden).slice(0, 6).map((col, ci) => {
                      const cell = snapshot.cells.find((item) => item.rowIndex === ri && item.columnIndex === ci);
                      return <td key={col.id} style={s.cell}>{String(cell?.displayValue ?? cell?.value ?? (ri === 0 ? col.label : ""))}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div style={s.sub}>No table data on selected object.</div>}
      </section>
    </Panel>
  );
}

function makeTable(rowCount: number, columnCount: number, caption: string): StudioTableData {
  const rows = Array.from({ length: Math.max(1, rowCount) }).map((_, i) => ({ id: uid("row"), height: 28, isHeader: i === 0 }));
  const columns = Array.from({ length: Math.max(1, columnCount) }).map((_, i) => ({ id: uid("col"), label: columnName(i), width: 96 }));
  return { rows, columns, cells: [], caption, showHeader: true, showGrid: true };
}

function parseAddress(address: string) {
  const match = /^([A-Z]+)(\d+)$/.exec(address);
  if (!match) return null;
  let col = 0;
  for (const char of match[1]) col = col * 26 + (char.charCodeAt(0) - 64);
  return { columnIndex: col - 1, rowIndex: Number(match[2]) - 1 };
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

function uid(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(16).slice(2)}`}`;
}

export default StudioTablePanel;
