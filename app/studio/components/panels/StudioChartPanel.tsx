"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { studioDb } from "../../../../lib/studio/db";
import { renderChartData } from "../../../../lib/studio/local";
import type { StudioCanvasObject, StudioChartData, StudioChartKind } from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioChartPanelProps {
  object?: StudioCanvasObject | null;
  onChanged?: () => void;
}

const CHART_KINDS: StudioChartKind[] = ["bar", "column", "stackedBar", "stackedColumn", "line", "area", "pie", "doughnut", "scatter", "bubble", "radar", "combo", "histogram", "waterfall", "tableSummary"];

const s: Record<string, CSSProperties> = {
  grid: { display: "grid", gap: 10 },
  card: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 14, background: "#fff", padding: 10, display: "grid", gap: 8 },
  title: { fontSize: 12, fontWeight: 950, color: "#111827" },
  sub: { fontSize: 10, fontWeight: 800, color: "#94a3b8" },
  input: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box" },
  select: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box", background: "#fff" },
  textarea: { width: "100%", minHeight: 72, borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: 8, fontSize: 11, boxSizing: "border-box" },
  bar: { height: 12, borderRadius: 999, background: "#f59e0b" },
};

export function StudioChartPanel({ object, onChanged }: StudioChartPanelProps) {
  const [kind, setKind] = useState<StudioChartKind>("bar");
  const [title, setTitle] = useState("Chart");
  const [labels, setLabels] = useState("A, B, C, D");
  const [values, setValues] = useState("12, 24, 18, 30");

  const chart = object?.chartData ?? null;
  const snapshot = useMemo(() => (chart ? renderChartData(chart) : null), [chart]);

  async function applyChart() {
    if (!object?.localId) return;
    const labelList = labels.split(",").map((item) => item.trim()).filter(Boolean);
    const valueList = values.split(",").map((item) => Number(item.trim())).filter(Number.isFinite);
    const chartData: StudioChartData = {
      chartKind: kind,
      title: title.trim() || "Chart",
      labels: labelList,
      series: [{ name: "Series 1", values: valueList }],
      showLegend: true,
      showDataLabels: false,
      stacked: kind === "stackedBar" || kind === "stackedColumn",
    };
    await studioDb.canvasObjects.update(object.localId, { kind: "chart", chartData, updatedAt: Date.now() });
    onChanged?.();
  }

  return (
    <Panel title="Charts" subtitle={object ? object.name : "Select a chart object"} bodyStyle={s.grid}>
      <section style={s.card}>
        <div style={s.title}>Chart builder</div>
        <select value={kind} onChange={(e) => setKind(e.target.value as StudioChartKind)} style={s.select}>
          {CHART_KINDS.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <input value={title} onChange={(e) => setTitle(e.target.value)} style={s.input} placeholder="Chart title" />
        <textarea value={labels} onChange={(e) => setLabels(e.target.value)} style={s.textarea} placeholder="Labels separated by commas" />
        <textarea value={values} onChange={(e) => setValues(e.target.value)} style={s.textarea} placeholder="Values separated by commas" />
        <StudioButton tone="dark" onClick={applyChart} disabled={!object}>Apply chart</StudioButton>
      </section>

      <section style={s.card}>
        <div style={s.title}>{snapshot?.title ?? "Preview"}</div>
        {snapshot ? (snapshot.series[0]?.values ?? []).slice(0, 8).map((value, index, list) => {
          const max = Math.max(1, ...list.map(Math.abs));
          return (
            <Row key={index}>
              <span style={s.sub}>{snapshot.labels[index] ?? `Item ${index + 1}`}</span>
              <div style={{ flex: 1, background: "#f1f5f9", borderRadius: 999, overflow: "hidden" }}>
                <div style={{ ...s.bar, width: `${Math.max(3, Math.abs(value) / max * 100)}%` }} />
              </div>
              <span style={s.sub}>{value}</span>
            </Row>
          );
        }) : <div style={s.sub}>No chart data on selected object.</div>}
      </section>
    </Panel>
  );
}

export default StudioChartPanel;
