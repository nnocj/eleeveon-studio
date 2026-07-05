"use client";

import type { CSSProperties } from "react";
import type {
  StudioCanvasObject,
  StudioPathNode,
  StudioPoint,
  StudioShapeData,
  StudioShapeKind,
} from "../../../../lib/studio/types";

export interface ShapeRendererProps {
  object: StudioCanvasObject;
}

const DEFAULT_FILL = "#f8fafc";
const DEFAULT_STROKE = "#111827";

const s: Record<string, CSSProperties> = {
  box: {
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    overflow: "hidden",
  },
  textLayer: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
    boxSizing: "border-box",
    textAlign: "center",
    overflow: "hidden",
    pointerEvents: "none",
  },
};

export function ShapeRenderer({ object }: ShapeRendererProps) {
  const shape = object.shapeData;
  const width = Math.max(1, object.width || 1);
  const height = Math.max(1, object.height || 1);
  const fill = object.fill ?? DEFAULT_FILL;
  const stroke = object.stroke ?? DEFAULT_STROKE;
  const strokeWidth = object.strokeWidth ?? 1;
  const radius = object.borderRadius ?? object.radius ?? shape?.cornerRadius ?? 0;
  const text = object.text || "";

  if (object.kind === "circle") {
    return (
      <div style={{ position: "relative", width: "100%", height: "100%" }}>
        <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={s.box}>
          <ellipse cx={width / 2} cy={height / 2} rx={Math.max(0, width / 2 - strokeWidth / 2)} ry={Math.max(0, height / 2 - strokeWidth / 2)} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        </svg>
        {text ? <ShapeText object={object} text={text} /> : null}
      </div>
    );
  }

  if (!shape || object.kind === "rect") {
    return (
      <div
        style={{
          ...baseShapeDiv(object),
          borderRadius: radius,
        }}
      >
        {text}
      </div>
    );
  }

  const path = shape.path || nodesToPath(shape.nodes) || builtInShapePath(shape.shapeKind, width, height, shape);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={s.box}>
        {path ? (
          <path d={path} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" strokeLinecap="round" />
        ) : (
          <rect x={strokeWidth / 2} y={strokeWidth / 2} width={Math.max(0, width - strokeWidth)} height={Math.max(0, height - strokeWidth)} rx={radius} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        )}
      </svg>
      {text ? <ShapeText object={object} text={text} /> : null}
    </div>
  );
}

function ShapeText({ object, text }: { object: StudioCanvasObject; text: string }) {
  return (
    <div
      style={{
        ...s.textLayer,
        color: object.textStyle?.color ?? "#111827",
        fontFamily: object.textStyle?.fontFamily ?? object.fontFamily,
        fontSize: object.textStyle?.fontSize ?? object.fontSize ?? 14,
        fontWeight: object.textStyle?.fontWeight ?? object.fontWeight ?? 800,
      }}
    >
      {text}
    </div>
  );
}

function baseShapeDiv(object: StudioCanvasObject): CSSProperties {
  return {
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
    overflow: "hidden",
    background: object.fill ?? DEFAULT_FILL,
    borderWidth: object.stroke ? object.strokeWidth ?? 1 : 0,
    borderStyle: object.stroke ? "solid" : "none",
    borderColor: object.stroke ?? "transparent",
    color: object.textStyle?.color ?? "#111827",
    fontFamily: object.textStyle?.fontFamily ?? object.fontFamily,
    fontSize: object.textStyle?.fontSize ?? object.fontSize ?? 14,
    fontWeight: object.textStyle?.fontWeight ?? object.fontWeight ?? 800,
    textAlign: "center",
  };
}

function builtInShapePath(kind: StudioShapeKind | undefined, width: number, height: number, shape?: StudioShapeData | null): string | null {
  switch (kind) {
    case "triangle":
      return `M ${width / 2} 0 L ${width} ${height} L 0 ${height} Z`;
    case "rightTriangle":
      return `M 0 0 L ${width} ${height} L 0 ${height} Z`;
    case "diamond":
      return `M ${width / 2} 0 L ${width} ${height / 2} L ${width / 2} ${height} L 0 ${height / 2} Z`;
    case "parallelogram":
      return `M ${width * 0.22} 0 L ${width} 0 L ${width * 0.78} ${height} L 0 ${height} Z`;
    case "trapezoid":
      return `M ${width * 0.22} 0 L ${width * 0.78} 0 L ${width} ${height} L 0 ${height} Z`;
    case "pentagon":
      return regularPolygonPath(width, height, 5, -90);
    case "hexagon":
      return regularPolygonPath(width, height, 6, 30);
    case "octagon":
      return regularPolygonPath(width, height, 8, 22.5);
    case "star":
      return starPath(width, height, shape?.sides ?? 5, shape?.innerRadius ?? 0.45);
    case "heart":
      return heartPath(width, height);
    case "cloud":
      return cloudPath(width, height);
    case "speechBubble":
      return speechBubblePath(width, height);
    case "thoughtBubble":
      return thoughtBubblePath(width, height);
    case "callout":
      return calloutPath(width, height);
    case "brace":
      return bracePath(width, height);
    case "bracket":
      return bracketPath(width, height);
    case "plus":
      return plusPath(width, height);
    case "minus":
      return `M ${width * 0.12} ${height * 0.42} L ${width * 0.88} ${height * 0.42} L ${width * 0.88} ${height * 0.58} L ${width * 0.12} ${height * 0.58} Z`;
    case "xMark":
      return xMarkPath(width, height);
    case "check":
      return checkPath(width, height);
    case "cube":
      return cubePath(width, height);
    case "cylinder":
      return cylinderPath(width, height);
    case "pyramid":
      return `M ${width / 2} 0 L ${width} ${height} L 0 ${height} Z`;
    case "ellipse":
    case "circle":
      return ellipsePath(width, height);
    case "rectangle":
    case "roundedRectangle":
    case "customPath":
    default:
      if (shape?.points?.length) return pointsToPath(shape.points);
      return null;
  }
}

function nodesToPath(nodes?: StudioPathNode[]) {
  if (!nodes?.length) return null;

  return nodes
    .map((node) => {
      if (node.kind === "move") return `M ${node.x} ${node.y}`;
      if (node.kind === "line") return `L ${node.x} ${node.y}`;
      if (node.kind === "quad") return `Q ${node.cp1?.x ?? node.x} ${node.cp1?.y ?? node.y} ${node.x} ${node.y}`;
      if (node.kind === "curve") return `C ${node.cp1?.x ?? node.x} ${node.cp1?.y ?? node.y} ${node.cp2?.x ?? node.x} ${node.cp2?.y ?? node.y} ${node.x} ${node.y}`;
      if (node.kind === "close") return "Z";
      return "";
    })
    .join(" ");
}

function pointsToPath(points: StudioPoint[]) {
  if (!points.length) return null;
  const [first, ...rest] = points;
  return [`M ${first.x} ${first.y}`, ...rest.map((point) => `L ${point.x} ${point.y}`), "Z"].join(" ");
}

function regularPolygonPath(width: number, height: number, sides: number, offsetDegrees = -90) {
  const cx = width / 2;
  const cy = height / 2;
  const radiusX = width / 2;
  const radiusY = height / 2;
  const points = Array.from({ length: sides }, (_, index) => {
    const angle = ((index / sides) * 360 + offsetDegrees) * (Math.PI / 180);
    return `${cx + Math.cos(angle) * radiusX},${cy + Math.sin(angle) * radiusY}`;
  });
  return `M ${points.join(" L ")} Z`;
}

function starPath(width: number, height: number, sides: number, innerRatio: number) {
  const cx = width / 2;
  const cy = height / 2;
  const outerX = width / 2;
  const outerY = height / 2;
  const innerX = outerX * innerRatio;
  const innerY = outerY * innerRatio;
  const total = Math.max(10, sides * 2);
  const points = Array.from({ length: total }, (_, index) => {
    const outer = index % 2 === 0;
    const angle = ((index / total) * 360 - 90) * (Math.PI / 180);
    return `${cx + Math.cos(angle) * (outer ? outerX : innerX)},${cy + Math.sin(angle) * (outer ? outerY : innerY)}`;
  });
  return `M ${points.join(" L ")} Z`;
}

function ellipsePath(width: number, height: number) {
  return `M ${width / 2} 0 A ${width / 2} ${height / 2} 0 1 1 ${width / 2 - 0.01} 0 Z`;
}

function heartPath(width: number, height: number) {
  return `M ${width / 2} ${height * 0.88} C ${width * 0.1} ${height * 0.58}, 0 ${height * 0.28}, ${width * 0.22} ${height * 0.12} C ${width * 0.36} 0, ${width * 0.5} ${height * 0.14}, ${width / 2} ${height * 0.28} C ${width * 0.5} ${height * 0.14}, ${width * 0.64} 0, ${width * 0.78} ${height * 0.12} C ${width} ${height * 0.28}, ${width * 0.9} ${height * 0.58}, ${width / 2} ${height * 0.88} Z`;
}

function cloudPath(width: number, height: number) {
  return `M ${width * 0.2} ${height * 0.72} C ${width * 0.05} ${height * 0.7}, 0 ${height * 0.48}, ${width * 0.18} ${height * 0.42} C ${width * 0.2} ${height * 0.22}, ${width * 0.42} ${height * 0.18}, ${width * 0.5} ${height * 0.32} C ${width * 0.62} ${height * 0.12}, ${width * 0.88} ${height * 0.24}, ${width * 0.82} ${height * 0.48} C ${width} ${height * 0.5}, ${width * 0.94} ${height * 0.72}, ${width * 0.78} ${height * 0.72} Z`;
}

function speechBubblePath(width: number, height: number) {
  return `M ${width * 0.08} ${height * 0.08} H ${width * 0.92} V ${height * 0.68} H ${width * 0.56} L ${width * 0.38} ${height * 0.92} L ${width * 0.42} ${height * 0.68} H ${width * 0.08} Z`;
}

function thoughtBubblePath(width: number, height: number) {
  return `M ${width * 0.5} ${height * 0.08} C ${width * 0.85} ${height * 0.08}, ${width * 0.98} ${height * 0.28}, ${width * 0.86} ${height * 0.5} C ${width} ${height * 0.72}, ${width * 0.68} ${height * 0.84}, ${width * 0.5} ${height * 0.74} C ${width * 0.28} ${height * 0.9}, 0 ${height * 0.7}, ${width * 0.14} ${height * 0.48} C 0 ${height * 0.26}, ${width * 0.18} ${height * 0.08}, ${width * 0.5} ${height * 0.08} Z`;
}

function calloutPath(width: number, height: number) {
  return `M 0 0 H ${width} V ${height * 0.72} H ${width * 0.68} L ${width * 0.56} ${height} L ${width * 0.5} ${height * 0.72} H 0 Z`;
}

function bracePath(width: number, height: number) {
  return `M ${width * 0.78} 0 C ${width * 0.35} 0, ${width * 0.65} ${height * 0.32}, ${width * 0.28} ${height * 0.42} C ${width * 0.65} ${height * 0.5}, ${width * 0.35} ${height}, ${width * 0.78} ${height}`;
}

function bracketPath(width: number, height: number) {
  return `M ${width * 0.75} 0 H ${width * 0.25} V ${height} H ${width * 0.75}`;
}

function plusPath(width: number, height: number) {
  return `M ${width * 0.38} 0 H ${width * 0.62} V ${height * 0.38} H ${width} V ${height * 0.62} H ${width * 0.62} V ${height} H ${width * 0.38} V ${height * 0.62} H 0 V ${height * 0.38} H ${width * 0.38} Z`;
}

function xMarkPath(width: number, height: number) {
  return `M ${width * 0.16} 0 L ${width / 2} ${height * 0.34} L ${width * 0.84} 0 L ${width} ${height * 0.16} L ${width * 0.66} ${height / 2} L ${width} ${height * 0.84} L ${width * 0.84} ${height} L ${width / 2} ${height * 0.66} L ${width * 0.16} ${height} L 0 ${height * 0.84} L ${width * 0.34} ${height / 2} L 0 ${height * 0.16} Z`;
}

function checkPath(width: number, height: number) {
  return `M ${width * 0.08} ${height * 0.52} L ${width * 0.22} ${height * 0.38} L ${width * 0.42} ${height * 0.58} L ${width * 0.8} ${height * 0.18} L ${width * 0.94} ${height * 0.32} L ${width * 0.42} ${height * 0.84} Z`;
}

function cubePath(width: number, height: number) {
  return `M ${width * 0.2} ${height * 0.28} L ${width * 0.5} ${height * 0.08} L ${width * 0.8} ${height * 0.28} L ${width * 0.8} ${height * 0.72} L ${width * 0.5} ${height * 0.92} L ${width * 0.2} ${height * 0.72} Z M ${width * 0.2} ${height * 0.28} L ${width * 0.5} ${height * 0.48} L ${width * 0.8} ${height * 0.28} M ${width * 0.5} ${height * 0.48} V ${height * 0.92}`;
}

function cylinderPath(width: number, height: number) {
  return `M ${width * 0.18} ${height * 0.18} A ${width * 0.32} ${height * 0.1} 0 1 0 ${width * 0.82} ${height * 0.18} A ${width * 0.32} ${height * 0.1} 0 1 0 ${width * 0.18} ${height * 0.18} V ${height * 0.82} A ${width * 0.32} ${height * 0.1} 0 1 0 ${width * 0.82} ${height * 0.82} V ${height * 0.18}`;
}

export default ShapeRenderer;
