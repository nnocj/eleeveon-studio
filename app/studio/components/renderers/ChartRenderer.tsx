"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import { renderChartData } from "../../../../lib/studio/local";
import type {
  StudioCanvasObject,
  StudioChartData,
  StudioChartKind,
  StudioChartSeries,
} from "../../../../lib/studio/types";

export interface ChartRendererProps {
  object?: StudioCanvasObject;
  data?: StudioChartData | null;
}

type RenderedChart = ReturnType<typeof renderChartData>;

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
    padding: 10,
    fontFamily:
      "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
  },
  titleWrap: {
    flex: "0 0 auto",
    minHeight: 30,
    minWidth: 0,
  },
  title: {
    margin: 0,
    fontSize: 12,
    fontWeight: 950,
    color: "#111827",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  subtitle: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: 700,
    color: "#64748b",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  plot: {
    flex: "1 1 auto",
    minHeight: 0,
    overflow: "hidden",
  },
  legend: {
    flex: "0 0 auto",
    display: "flex",
    flexWrap: "wrap",
    gap: 5,
    paddingTop: 4,
    fontSize: 10,
    color: "#64748b",
    fontWeight: 800,
    overflow: "hidden",
  },
  legendItem: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    minWidth: 0,
    maxWidth: 120,
    overflow: "hidden",
    textOverflow: "ellipsis",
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
  axisLabel: {
    fontSize: 4,
    fill: "#94a3b8",
    fontWeight: 700,
  },
};

export function ChartRenderer({ object, data }: ChartRendererProps) {
  const chartData = data ?? object?.chartData ?? null;

  if (!chartData) return <ChartPlaceholder title={object?.name || "Chart"} />;

  const chart = useMemo(() => renderChartData(chartData), [chartData]);
  const values = chart.series.flatMap((series) => series.values);
  const max = Math.max(1, ...values.map((value) => Math.abs(value)));
  const min = Math.min(0, ...values);

  return (
    <ChartShell chart={chart}>
      <ChartPlot chart={chart} max={max} min={min} />
    </ChartShell>
  );
}

function ChartShell({
  chart,
  children,
}: {
  chart: RenderedChart;
  children: React.ReactNode;
}) {
  return (
    <div style={s.shell}>
      <div style={s.titleWrap}>
        <h3 style={s.title}>{chart.title || labelForChartKind(chart.chartKind)}</h3>
        {chart.subtitle ? <div style={s.subtitle}>{chart.subtitle}</div> : null}
      </div>

      <div style={s.plot}>{children}</div>

      {chart.showLegend ? <Legend series={chart.series} /> : null}
    </div>
  );
}

function ChartPlot({
  chart,
  max,
  min,
}: {
  chart: RenderedChart;
  max: number;
  min: number;
}) {
  switch (chart.chartKind) {
    case "line":
    case "area":
    case "scatter":
      return <LineAreaScatterChart chart={chart} max={max} />;
    case "pie":
    case "doughnut":
      return <PieDoughnutChart chart={chart} />;
    case "bubble":
      return <BubbleChart chart={chart} max={max} />;
    case "radar":
      return <RadarChart chart={chart} max={max} />;
    case "combo":
      return <ComboChart chart={chart} max={max} />;
    case "histogram":
      return <HistogramChart chart={chart} max={max} />;
    case "waterfall":
      return <WaterfallChart chart={chart} max={max} min={min} />;
    case "tableSummary":
      return <TableSummaryChart chart={chart} />;
    case "bar":
    case "column":
    case "stackedBar":
    case "stackedColumn":
    default:
      return <BarColumnChart chart={chart} max={max} />;
  }
}

function BarColumnChart({ chart, max }: { chart: RenderedChart; max: number }) {
  const horizontal = chart.chartKind === "bar" || chart.chartKind === "stackedBar";
  const stacked = chart.stacked || chart.chartKind === "stackedBar" || chart.chartKind === "stackedColumn";
  const labels = chart.labels.length ? chart.labels : fallbackLabels(chart);
  const series = chart.series.length ? chart.series : [{ name: "Series", values: [], color: palette(0) }];
  const itemCount = Math.max(1, labels.length, ...series.map((item) => item.values.length));

  return (
    <svg width="100%" height="100%" viewBox="0 0 100 76" preserveAspectRatio="none">
      <Grid />

      {Array.from({ length: itemCount }).map((_, index) => {
        if (horizontal) {
          const rowHeight = 64 / itemCount;
          const y = 8 + index * rowHeight + rowHeight * 0.18;

          if (stacked) {
            let x = 10;
            return (
              <g key={index}>
                {series.map((item, seriesIndex) => {
                  const value = Math.max(0, item.values[index] ?? 0);
                  const width = (value / max) * 78;
                  const rect = (
                    <rect
                      key={item.name}
                      x={x}
                      y={y}
                      width={width}
                      height={Math.max(2, rowHeight * 0.62)}
                      rx="1.5"
                      fill={item.color ?? palette(seriesIndex)}
                    />
                  );
                  x += width;
                  return rect;
                })}
              </g>
            );
          }

          const groupHeight = rowHeight * 0.7;
          const barHeight = groupHeight / Math.max(1, series.length);

          return (
            <g key={index}>
              {series.map((item, seriesIndex) => {
                const value = Math.max(0, item.values[index] ?? 0);
                return (
                  <rect
                    key={item.name}
                    x={10}
                    y={y + seriesIndex * barHeight}
                    width={(value / max) * 78}
                    height={Math.max(2, barHeight - 0.8)}
                    rx="1.5"
                    fill={item.color ?? palette(seriesIndex)}
                  />
                );
              })}
            </g>
          );
        }

        const groupWidth = 82 / itemCount;
        const x = 10 + index * groupWidth + groupWidth * 0.12;

        if (stacked) {
          let y = 70;
          return (
            <g key={index}>
              {series.map((item, seriesIndex) => {
                const value = Math.max(0, item.values[index] ?? 0);
                const height = (value / max) * 58;
                y -= height;
                return (
                  <rect
                    key={item.name}
                    x={x}
                    y={y}
                    width={Math.max(2, groupWidth * 0.72)}
                    height={height}
                    rx="1.5"
                    fill={item.color ?? palette(seriesIndex)}
                  />
                );
              })}
            </g>
          );
        }

        const groupBarWidth = (groupWidth * 0.72) / Math.max(1, series.length);

        return (
          <g key={index}>
            {series.map((item, seriesIndex) => {
              const value = Math.max(0, item.values[index] ?? 0);
              const height = (value / max) * 58;
              return (
                <rect
                  key={item.name}
                  x={x + seriesIndex * groupBarWidth}
                  y={70 - height}
                  width={Math.max(2, groupBarWidth - 0.7)}
                  height={Math.max(1, height)}
                  rx="1.5"
                  fill={item.color ?? palette(seriesIndex)}
                />
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

function LineAreaScatterChart({ chart, max }: { chart: RenderedChart; max: number }) {
  return (
    <svg width="100%" height="100%" viewBox="0 0 100 76" preserveAspectRatio="none">
      <Grid />

      {chart.series.map((series, seriesIndex) => {
        const points = series.values.map((value, index) => {
          const x = series.values.length <= 1 ? 50 : 10 + (index / (series.values.length - 1)) * 80;
          const y = 70 - (Math.abs(value) / max) * 58;
          return { x, y, value, index };
        });

        const pointString = points.map((point) => `${point.x},${point.y}`).join(" ");

        if (chart.chartKind === "scatter") {
          return (
            <g key={series.name || seriesIndex}>
              {points.map((point) => (
                <circle
                  key={`${point.index}-${point.value}`}
                  cx={point.x}
                  cy={point.y}
                  r="2"
                  fill={series.color ?? palette(seriesIndex)}
                />
              ))}
            </g>
          );
        }

        return (
          <g key={series.name || seriesIndex}>
            {chart.chartKind === "area" && pointString ? (
              <polygon
                points={`10,70 ${pointString} 90,70`}
                fill={withOpacity(series.color ?? palette(seriesIndex), 0.18)}
              />
            ) : null}
            <polyline
              points={pointString}
              fill="none"
              stroke={series.color ?? palette(seriesIndex)}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {points.map((point) => (
              <circle
                key={`${point.index}-${point.value}`}
                cx={point.x}
                cy={point.y}
                r="1.6"
                fill={series.color ?? palette(seriesIndex)}
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function PieDoughnutChart({ chart }: { chart: RenderedChart }) {
  const first = chart.series[0];
  const values = first?.values ?? [];
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0) || 1;
  let cumulative = 0;

  return (
    <svg width="100%" height="100%" viewBox="0 0 100 76">
      {values.length ? (
        values.map((value, index) => {
          const start = cumulative / total;
          cumulative += Math.max(0, value);
          const end = cumulative / total;
          return (
            <path
              key={`${value}-${index}`}
              d={describeArc(50, 38, 29, start * 360, end * 360)}
              fill={palette(index)}
              stroke="#ffffff"
              strokeWidth="1"
            />
          );
        })
      ) : (
        <circle cx="50" cy="38" r="28" fill="#e5e7eb" />
      )}

      {chart.chartKind === "doughnut" ? <circle cx="50" cy="38" r="14" fill="#ffffff" /> : null}
    </svg>
  );
}

function BubbleChart({ chart, max }: { chart: RenderedChart; max: number }) {
  const values = chart.series.flatMap((series) => series.values);

  return (
    <svg width="100%" height="100%" viewBox="0 0 100 76" preserveAspectRatio="none">
      <Grid />
      {values.map((value, index) => {
        const x = 12 + ((index * 17) % 76);
        const y = 14 + ((index * 23) % 52);
        const radius = 2 + (Math.abs(value) / max) * 7;

        return (
          <circle
            key={`${value}-${index}`}
            cx={x}
            cy={y}
            r={radius}
            fill={withOpacity(palette(index), 0.62)}
            stroke={palette(index)}
            strokeWidth="0.8"
          />
        );
      })}
    </svg>
  );
}

function RadarChart({ chart, max }: { chart: RenderedChart; max: number }) {
  const first = chart.series[0];
  const values = first?.values ?? [];
  const sides = Math.max(3, values.length || 5);
  const center = { x: 50, y: 38 };
  const radius = 28;

  const gridRings = [0.25, 0.5, 0.75, 1].map((ratio) =>
    polygonPoints(sides, center.x, center.y, radius * ratio),
  );

  const dataPoints = values.map((value, index) => {
    const angle = -Math.PI / 2 + (index / sides) * Math.PI * 2;
    const r = (Math.abs(value) / max) * radius;
    return `${center.x + Math.cos(angle) * r},${center.y + Math.sin(angle) * r}`;
  });

  return (
    <svg width="100%" height="100%" viewBox="0 0 100 76">
      {gridRings.map((points, index) => (
        <polygon key={index} points={points} fill="none" stroke="#e5e7eb" strokeWidth="0.8" />
      ))}
      {Array.from({ length: sides }).map((_, index) => {
        const angle = -Math.PI / 2 + (index / sides) * Math.PI * 2;
        return (
          <line
            key={index}
            x1={center.x}
            y1={center.y}
            x2={center.x + Math.cos(angle) * radius}
            y2={center.y + Math.sin(angle) * radius}
            stroke="#e5e7eb"
            strokeWidth="0.8"
          />
        );
      })}
      <polygon
        points={dataPoints.join(" ")}
        fill={withOpacity(first?.color ?? palette(0), 0.22)}
        stroke={first?.color ?? palette(0)}
        strokeWidth="1.6"
      />
    </svg>
  );
}

function ComboChart({ chart, max }: { chart: RenderedChart; max: number }) {
  const first = chart.series[0];
  const second = chart.series[1];
  const values = first?.values ?? [];
  const lineValues = second?.values ?? values;
  const count = Math.max(1, values.length, lineValues.length);
  const groupWidth = 82 / count;

  const points = lineValues
    .map((value, index) => {
      const x = count <= 1 ? 50 : 10 + (index / (count - 1)) * 80;
      const y = 70 - (Math.abs(value) / max) * 58;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg width="100%" height="100%" viewBox="0 0 100 76" preserveAspectRatio="none">
      <Grid />
      {values.map((value, index) => {
        const height = (Math.abs(value) / max) * 58;
        return (
          <rect
            key={`${value}-${index}`}
            x={10 + index * groupWidth + groupWidth * 0.2}
            y={70 - height}
            width={Math.max(2, groupWidth * 0.55)}
            height={Math.max(1, height)}
            rx="1.5"
            fill={first?.color ?? palette(0)}
          />
        );
      })}
      <polyline
        points={points}
        fill="none"
        stroke={second?.color ?? palette(1)}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HistogramChart({ chart, max }: { chart: RenderedChart; max: number }) {
  const values = chart.series[0]?.values ?? [];
  const bins = values.length ? bucketValues(values, Math.min(8, Math.max(3, values.length))) : [1, 2, 3, 2];
  const binMax = Math.max(1, ...bins);
  const width = 82 / bins.length;

  return (
    <svg width="100%" height="100%" viewBox="0 0 100 76" preserveAspectRatio="none">
      <Grid />
      {bins.map((value, index) => {
        const height = (value / binMax) * 58;
        return (
          <rect
            key={index}
            x={10 + index * width}
            y={70 - height}
            width={Math.max(2, width - 1)}
            height={Math.max(1, height)}
            fill={palette(index)}
          />
        );
      })}
    </svg>
  );
}

function WaterfallChart({
  chart,
  max,
  min,
}: {
  chart: RenderedChart;
  max: number;
  min: number;
}) {
  const values = chart.series[0]?.values ?? [];
  const count = Math.max(1, values.length);
  const width = 82 / count;
  let running = 0;
  const range = Math.max(1, max - min);

  return (
    <svg width="100%" height="100%" viewBox="0 0 100 76" preserveAspectRatio="none">
      <Grid />
      {values.map((value, index) => {
        const previous = running;
        running += value;
        const y1 = 70 - ((Math.max(previous, running) - min) / range) * 58;
        const y2 = 70 - ((Math.min(previous, running) - min) / range) * 58;
        return (
          <rect
            key={`${value}-${index}`}
            x={10 + index * width + width * 0.15}
            y={Math.min(y1, y2)}
            width={Math.max(2, width * 0.7)}
            height={Math.max(1, Math.abs(y2 - y1))}
            rx="1.5"
            fill={value >= 0 ? "#10b981" : "#ef4444"}
          />
        );
      })}
    </svg>
  );
}

function TableSummaryChart({ chart }: { chart: RenderedChart }) {
  const labels = chart.labels.length ? chart.labels : fallbackLabels(chart);
  const first = chart.series[0];

  return (
    <div style={{ width: "100%", height: "100%", overflow: "hidden" }}>
      <table
        style={{
          width: "100%",
          height: "100%",
          tableLayout: "fixed",
          borderCollapse: "collapse",
          fontSize: 11,
        }}
      >
        <tbody>
          {labels.slice(0, 6).map((label, index) => (
            <tr key={`${label}-${index}`}>
              <td style={summaryCellStyle(true)}>{label}</td>
              <td style={summaryCellStyle(false)}>{first?.values[index] ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Legend({ series }: { series: StudioChartSeries[] }) {
  if (!series.length) return null;

  return (
    <div style={s.legend}>
      {series.slice(0, 6).map((item, index) => (
        <span key={`${item.name}-${index}`} style={s.legendItem} title={item.name}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: item.color ?? palette(index),
              flex: "0 0 auto",
            }}
          />
          {item.name || `Series ${index + 1}`}
        </span>
      ))}
    </div>
  );
}

function ChartPlaceholder({ title }: { title: string }) {
  return (
    <div style={s.shell}>
      <div style={s.titleWrap}>
        <h3 style={s.title}>{title}</h3>
        <div style={s.subtitle}>No chart data</div>
      </div>
      <div style={s.plot}>
        <svg width="100%" height="100%" viewBox="0 0 100 76" preserveAspectRatio="none">
          <Grid />
          {[30, 48, 22, 56].map((height, index) => (
            <rect
              key={index}
              x={index * 20 + 14}
              y={70 - height}
              width="10"
              height={height}
              rx="2"
              fill="#e5e7eb"
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

function Grid() {
  return (
    <>
      {[12, 24, 36, 48, 60].map((y) => (
        <line key={y} x1="8" y1={y} x2="94" y2={y} stroke="#f1f5f9" strokeWidth="0.8" />
      ))}
      <line x1="8" y1="70" x2="94" y2="70" stroke="#e2e8f0" strokeWidth="1" />
      <line x1="10" y1="8" x2="10" y2="70" stroke="#e2e8f0" strokeWidth="1" />
    </>
  );
}

function fallbackLabels(chart: RenderedChart) {
  const count = Math.max(1, ...chart.series.map((item) => item.values.length));
  return Array.from({ length: count }).map((_, index) => `Item ${index + 1}`);
}

function summaryCellStyle(label: boolean): CSSProperties {
  return {
    padding: "5px 6px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    background: label ? "#f8fafc" : "#ffffff",
    color: label ? "#475569" : "#111827",
    fontWeight: label ? 900 : 700,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  };
}

function labelForChartKind(kind: StudioChartKind) {
  return kind
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (letter) => letter.toUpperCase());
}

function palette(index: number) {
  const colors = ["#f59e0b", "#3b82f6", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316", "#84cc16"];
  return colors[index % colors.length];
}

function withOpacity(color: string, opacity: number) {
  if (color.startsWith("#") && color.length === 7) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }
  return color;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

function describeArc(cx: number, cy: number, radius: number, startAngle: number, endAngle: number) {
  if (Math.abs(endAngle - startAngle) >= 359.99) {
    return [
      `M ${cx} ${cy - radius}`,
      `A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius}`,
      `A ${radius} ${radius} 0 1 1 ${cx} ${cy - radius}`,
      "Z",
    ].join(" ");
  }

  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";

  return [`M ${cx} ${cy}`, `L ${start.x} ${start.y}`, `A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`, "Z"].join(" ");
}

function polygonPoints(sides: number, cx: number, cy: number, radius: number) {
  return Array.from({ length: sides })
    .map((_, index) => {
      const angle = -Math.PI / 2 + (index / sides) * Math.PI * 2;
      return `${cx + Math.cos(angle) * radius},${cy + Math.sin(angle) * radius}`;
    })
    .join(" ");
}

function bucketValues(values: number[], bucketCount: number) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(1, max - min);
  const buckets = Array.from({ length: bucketCount }).map(() => 0);

  for (const value of values) {
    const index = Math.min(bucketCount - 1, Math.floor(((value - min) / range) * bucketCount));
    buckets[index] += 1;
  }

  return buckets;
}

export default ChartRenderer;
