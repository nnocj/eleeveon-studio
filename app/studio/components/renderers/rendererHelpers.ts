"use client";

import type { CSSProperties } from "react";
import type {
  StudioBorderStyle,
  StudioCanvasObject,
  StudioHorizontalAlign,
  StudioLineData,
  StudioPoint,
  StudioTextStyle,
  StudioVerticalAlign,
} from "../../../../lib/studio/types";

/**
 * Shared renderer helpers.
 *
 * These helpers intentionally avoid importing renderer components.
 * They are safe to reuse across TextRenderer, TableRenderer, SpreadsheetRenderer,
 * ChartRenderer, MediaRenderer, GameRenderer, RuntimeRenderer and the fallback.
 */

export const FALLBACK_FONT =
  "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";

export const MONO_FONT =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, monospace";

export const DEFAULT_STUDIO_PALETTE = [
  "#f59e0b",
  "#3b82f6",
  "#10b981",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#f97316",
  "#84cc16",
];

export function studioPalette(index: number): string {
  return DEFAULT_STUDIO_PALETTE[Math.abs(index) % DEFAULT_STUDIO_PALETTE.length];
}

export function withOpacity(color: string, opacity: number): string {
  if (color.startsWith("#") && color.length === 7) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }

  return color;
}

export function safeNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function safeString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function formatUnknown(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function toCssTextAlign(
  align?: StudioHorizontalAlign,
): CSSProperties["textAlign"] {
  if (align === "center") return "center";
  if (align === "right") return "right";
  if (align === "justify") return "justify";
  return "left";
}

export function horizontalToFlex(
  align?: StudioHorizontalAlign,
): CSSProperties["justifyContent"] {
  if (align === "center") return "center";
  if (align === "right") return "flex-end";
  if (align === "justify") return "space-between";
  return "flex-start";
}

export function verticalToFlex(
  align?: StudioVerticalAlign,
): CSSProperties["alignItems"] {
  if (align === "bottom") return "flex-end";
  if (align === "middle") return "center";
  return "flex-start";
}

export function toCssVerticalAlign(
  align?: StudioVerticalAlign,
): CSSProperties["verticalAlign"] {
  if (align === "bottom") return "bottom";
  if (align === "middle") return "middle";
  return "top";
}

export function toCssTextDecoration(
  decoration?: StudioTextStyle["textDecoration"],
): CSSProperties["textDecorationLine"] {
  if (decoration === "underline") return "underline";
  if (decoration === "line-through") return "line-through";
  return undefined;
}

export function toCssBorderStyle(
  border?: StudioBorderStyle,
): CSSProperties["borderTopStyle"] {
  if (!border || border.style === "none") return "solid";
  if (border.style === "dash") return "dashed";
  if (border.style === "dot") return "dotted";
  if (border.style === "double") return "double";
  return "solid";
}

export function borderWidth(border?: StudioBorderStyle): number {
  if (!border || border.style === "none") return 1;
  return border.width ?? 1;
}

export function borderColor(border?: StudioBorderStyle): string {
  if (!border || border.style === "none") return "#e5e7eb";
  return border.color ?? "#e5e7eb";
}

export function toCssBlendMode(mode?: string): CSSProperties["mixBlendMode"] {
  if (!mode || mode === "normal") return "normal";

  const map: Record<string, CSSProperties["mixBlendMode"]> = {
    multiply: "multiply",
    screen: "screen",
    overlay: "overlay",
    darken: "darken",
    lighten: "lighten",
    colorDodge: "color-dodge",
    colorBurn: "color-burn",
    hardLight: "hard-light",
    softLight: "soft-light",
    difference: "difference",
    exclusion: "exclusion",
    hue: "hue",
    saturation: "saturation",
    color: "color",
    luminosity: "luminosity",
  };

  return map[mode] ?? "normal";
}

export function objectBaseBoxStyle(object: StudioCanvasObject): CSSProperties {
  return {
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    overflow: "hidden",
    background: object.fill ?? "#f8fafc",
    borderWidth: object.stroke ? object.strokeWidth ?? 1 : 0,
    borderStyle: object.stroke ? "solid" : "none",
    borderColor: object.stroke ?? "transparent",
    borderRadius: object.borderRadius ?? object.radius ?? 0,
    color: object.textStyle?.color ?? "#111827",
    fontFamily: object.textStyle?.fontFamily ?? object.fontFamily ?? FALLBACK_FONT,
    fontSize: object.textStyle?.fontSize ?? object.fontSize ?? 14,
    fontWeight: object.textStyle?.fontWeight ?? object.fontWeight ?? 700,
    opacity: object.opacity ?? 1,
  };
}

export function objectFlexContentStyle(object: StudioCanvasObject): CSSProperties {
  return {
    ...objectBaseBoxStyle(object),
    display: "flex",
    alignItems: verticalToFlex(object.verticalAlign ?? object.textStyle?.verticalAlign),
    justifyContent: horizontalToFlex(object.textAlign ?? object.textStyle?.textAlign),
    gap: 6,
    padding: 8,
    textAlign: toCssTextAlign(object.textAlign ?? object.textStyle?.textAlign),
  };
}

export function cssFilterFromEffects(
  effects: StudioCanvasObject["effects"],
): CSSProperties["filter"] {
  if (!effects) return undefined;

  const filters: string[] = [];

  if (typeof effects.blur === "number" && effects.blur > 0) {
    filters.push(`blur(${effects.blur}px)`);
  }

  if (typeof effects.brightness === "number") {
    filters.push(`brightness(${effects.brightness})`);
  }

  if (typeof effects.contrast === "number") {
    filters.push(`contrast(${effects.contrast})`);
  }

  if (typeof effects.grayscale === "number") {
    filters.push(`grayscale(${effects.grayscale})`);
  }

  return filters.length ? filters.join(" ") : undefined;
}

export function cssBoxShadowFromEffects(
  effects: StudioCanvasObject["effects"],
): CSSProperties["boxShadow"] {
  const shadow = effects?.shadow;
  if (!shadow) return undefined;

  return `${shadow.x}px ${shadow.y}px ${shadow.blur}px ${shadow.spread ?? 0}px ${shadow.color}`;
}

export function mediaFit(object: StudioCanvasObject): CSSProperties["objectFit"] {
  const fit = object.metadata?.objectFit;
  if (
    fit === "contain" ||
    fit === "cover" ||
    fit === "fill" ||
    fit === "scale-down" ||
    fit === "none"
  ) {
    return fit;
  }

  if (object.kind === "icon" || object.kind === "model3d") return "contain";
  return "cover";
}

export function normalizeLinePoints(
  line: StudioLineData | null | undefined,
  width: number,
  height: number,
): StudioPoint[] {
  if (line?.points?.length) return line.points;

  return [
    { x: 0, y: height / 2 },
    { x: width, y: height / 2 },
  ];
}

export function dashArray(dash?: StudioLineData["dash"]): string | undefined {
  if (dash === "dash") return "8 6";
  if (dash === "dot") return "2 5";
  if (dash === "dashDot") return "8 5 2 5";
  return undefined;
}

export function columnName(index: number): string {
  let n = Math.max(0, index);
  let name = "";

  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);

  return name;
}

export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleInDegrees: number,
) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180;

  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

export function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
): string {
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

  return [
    `M ${cx} ${cy}`,
    `L ${start.x} ${start.y}`,
    `A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`,
    "Z",
  ].join(" ");
}

export function stringFromStyle(
  style: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = style?.[key];
  return typeof value === "string" ? value : undefined;
}

export function getMetadataString(
  object: StudioCanvasObject,
  key: string,
): string | undefined {
  const value = object.metadata?.[key];
  return typeof value === "string" ? value : undefined;
}

export function getMetadataNumber(
  object: StudioCanvasObject,
  key: string,
  fallback = 0,
): number {
  return safeNumber(object.metadata?.[key], fallback);
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
