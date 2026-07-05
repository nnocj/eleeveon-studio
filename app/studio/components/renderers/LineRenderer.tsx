"use client";

import type { CSSProperties } from "react";
import type {
  StudioCanvasObject,
  StudioLineData,
  StudioPoint,
} from "../../../../lib/studio/types";

export interface LineRendererProps {
  object: StudioCanvasObject;
}

const MIN_VIEWBOX_SIZE = 1;

const s: Record<string, CSSProperties> = {
  svg: {
    width: "100%",
    height: "100%",
    display: "block",
    overflow: "visible",
    pointerEvents: "none",
  },
  highlighter: {
    mixBlendMode: "multiply",
  },
};

export function LineRenderer({ object }: LineRendererProps) {
  const width = Math.max(MIN_VIEWBOX_SIZE, object.width);
  const height = Math.max(MIN_VIEWBOX_SIZE, object.height);
  const line = object.lineData;
  const stroke = object.stroke ?? defaultStroke(object.kind);
  const strokeWidth = resolveStrokeWidth(object);
  const points = normalizeLinePoints(object, line, width, height);
  const path = buildLinePath(points, line?.lineKind ?? inferLineKind(object.kind));
  const markerId = markerSafeId(object.localId);
  const dash = dashArray(line?.dash, object.kind);
  const fill = object.kind === "path" && object.fill ? object.fill : "none";

  const startArrow = Boolean(line?.startArrow || line?.lineKind === "doubleArrow");
  const endArrow = Boolean(
    object.kind === "arrow" ||
      line?.endArrow ||
      line?.lineKind === "arrow" ||
      line?.lineKind === "doubleArrow"
  );

  return (
    <svg
      aria-label={object.name || `${object.kind} object`}
      role="img"
      style={{ ...s.svg, ...(object.kind === "highlighter" ? s.highlighter : null) }}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
    >
      {(startArrow || endArrow) ? (
        <defs>
          <marker
            id={`${markerId}-end`}
            markerWidth="10"
            markerHeight="10"
            refX="8"
            refY="3"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L0,6 L9,3 z" fill={stroke} />
          </marker>
          <marker
            id={`${markerId}-start`}
            markerWidth="10"
            markerHeight="10"
            refX="1"
            refY="3"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M9,0 L9,6 L0,3 z" fill={stroke} />
          </marker>
        </defs>
      ) : null}

      {object.kind === "freehand" || object.kind === "pen" || object.kind === "highlighter" || line?.lineKind === "freeform" ? (
        <polyline
          points={points.map((point) => `${point.x},${point.y}`).join(" ")}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dash}
          opacity={object.kind === "highlighter" ? 0.45 : undefined}
        />
      ) : (
        <path
          d={path}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dash}
          markerStart={startArrow ? `url(#${markerId}-start)` : undefined}
          markerEnd={endArrow ? `url(#${markerId}-end)` : undefined}
        />
      )}
    </svg>
  );
}

function normalizeLinePoints(
  object: StudioCanvasObject,
  line: StudioLineData | null | undefined,
  width: number,
  height: number
): StudioPoint[] {
  if (line?.points?.length) return line.points;

  if (object.shapeData?.points?.length) return object.shapeData.points;

  if (object.shapeData?.nodes?.length) {
    return object.shapeData.nodes
      .filter((node) => node.kind !== "close")
      .map((node) => ({ x: node.x, y: node.y }));
  }

  if (object.kind === "connector" || line?.lineKind === "elbow") {
    return [
      { x: 0, y: height / 2 },
      { x: width / 2, y: height / 2 },
      { x: width / 2, y: height / 2 },
      { x: width, y: height / 2 },
    ];
  }

  return [
    { x: 0, y: height / 2 },
    { x: width, y: height / 2 },
  ];
}

function buildLinePath(points: StudioPoint[], lineKind: StudioLineData["lineKind"]): string {
  if (!points.length) return "";

  const [first, ...rest] = points;

  if (lineKind === "curve" && points.length >= 2) {
    const last = points[points.length - 1];
    const controlA = points[1] ?? first;
    const controlB = points[2] ?? last;
    return `M ${first.x} ${first.y} C ${controlA.x} ${controlA.y}, ${controlB.x} ${controlB.y}, ${last.x} ${last.y}`;
  }

  return [`M ${first.x} ${first.y}`, ...rest.map((point) => `L ${point.x} ${point.y}`)].join(" ");
}

function resolveStrokeWidth(object: StudioCanvasObject): number {
  if (object.kind === "highlighter") return object.strokeWidth ?? 12;
  if (object.kind === "pen" || object.kind === "freehand") return object.strokeWidth ?? 3;
  return object.strokeWidth ?? 2;
}

function defaultStroke(kind: StudioCanvasObject["kind"]): string {
  if (kind === "highlighter") return "#fde047";
  if (kind === "pen" || kind === "freehand") return "#111827";
  return "#111827";
}

function inferLineKind(kind: StudioCanvasObject["kind"]): StudioLineData["lineKind"] {
  if (kind === "arrow") return "arrow";
  if (kind === "connector") return "connector";
  if (kind === "freehand" || kind === "pen" || kind === "highlighter") return "freeform";
  return "straight";
}

function dashArray(dash: StudioLineData["dash"] | undefined, kind: StudioCanvasObject["kind"]): string | undefined {
  if (kind === "highlighter") return undefined;
  if (dash === "dash") return "8 6";
  if (dash === "dot") return "2 5";
  if (dash === "dashDot") return "8 5 2 5";
  return undefined;
}

function markerSafeId(localId: string): string {
  return `studio-line-${localId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

export default LineRenderer;
