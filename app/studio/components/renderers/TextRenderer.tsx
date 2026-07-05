"use client";

import type { CSSProperties, ReactNode } from "react";
import type {
  StudioCanvasObject,
  StudioHorizontalAlign,
  StudioObjectEffects,
  StudioObjectKind,
  StudioTextStyle,
  StudioVerticalAlign,
} from "../../../../lib/studio/types";

export interface TextRendererProps {
  object: StudioCanvasObject;
}

type TextKind = Extract<
  StudioObjectKind,
  | "text"
  | "richText"
  | "heading"
  | "paragraph"
  | "list"
  | "quote"
  | "equation"
  | "signature"
  | "pageBreak"
  | "sectionBreak"
  | "header"
  | "footer"
  | "column"
  | "frame"
>;

const EMPTY_TEXT = "Double-click to edit";
const FALLBACK_FONT =
  "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";

const s: Record<string, CSSProperties> = {
  box: {
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    overflow: "hidden",
    position: "relative",
  },
  breakBox: {
    width: "100%",
    height: "100%",
    display: "grid",
    gridTemplateRows: "1fr auto 1fr",
    alignItems: "center",
    justifyItems: "center",
    gap: 5,
    padding: "6px 10px",
    boxSizing: "border-box",
    color: "#94a3b8",
    background: "transparent",
    fontSize: 11,
    fontWeight: 900,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  breakLine: {
    width: "100%",
    borderTopWidth: 1,
    borderTopStyle: "dashed",
    borderTopColor: "#cbd5e1",
  },
  quoteMark: {
    position: "absolute",
    left: 8,
    top: 0,
    fontSize: 42,
    lineHeight: 1,
    opacity: 0.16,
    fontFamily: "Georgia, serif",
    pointerEvents: "none",
  },
  label: {
    position: "absolute",
    right: 6,
    bottom: 5,
    maxWidth: "70%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    borderRadius: 999,
    padding: "2px 6px",
    background: "rgba(15, 23, 42, 0.08)",
    color: "#64748b",
    fontSize: 9,
    fontWeight: 900,
    pointerEvents: "none",
  },
};

export function TextRenderer({ object }: TextRendererProps) {
  const kind = object.kind as TextKind;

  if (kind === "pageBreak" || kind === "sectionBreak") {
    return <BreakRenderer kind={kind} />;
  }

  if (kind === "frame" || kind === "column") {
    return <TextContainerRenderer object={object} />;
  }

  if (kind === "quote") {
    return <QuoteRenderer object={object} />;
  }

  if (kind === "signature") {
    return <SignatureRenderer object={object} />;
  }

  if (kind === "equation") {
    return <EquationRenderer object={object} />;
  }

  if (kind === "header" || kind === "footer") {
    return <HeaderFooterRenderer object={object} kind={kind} />;
  }

  return <StandardTextRenderer object={object} kind={kind} />;
}

function StandardTextRenderer({ object, kind }: { object: StudioCanvasObject; kind: TextKind }) {
  const text = getTextContent(object, kind);
  const style = getTextBoxStyle(object, kind);

  if (kind === "list") {
    return <div style={style}>{renderListText(text, object.textStyle?.listStyle)}</div>;
  }

  return <div style={style}>{renderRichTextFallback(object.richText, text)}</div>;
}

function QuoteRenderer({ object }: { object: StudioCanvasObject }) {
  const text = getTextContent(object, "quote");
  const style = getTextBoxStyle(object, "quote");

  return (
    <div style={{ ...style, paddingLeft: mergeNumber(style.paddingLeft, 24) }}>
      <span style={s.quoteMark}>“</span>
      {text}
    </div>
  );
}

function SignatureRenderer({ object }: { object: StudioCanvasObject }) {
  const text = object.text || object.name || "Signature";
  const style = getTextBoxStyle(object, "signature");

  return (
    <div
      style={{
        ...style,
        fontFamily: object.textStyle?.fontFamily ?? object.fontFamily ?? "cursive",
        fontSize: object.textStyle?.fontSize ?? object.fontSize ?? 30,
        fontStyle: object.textStyle?.fontStyle ?? "italic",
      }}
    >
      {text}
    </div>
  );
}

function EquationRenderer({ object }: { object: StudioCanvasObject }) {
  const text = object.text || object.name || "E = mc²";
  const style = getTextBoxStyle(object, "equation");

  return (
    <div
      style={{
        ...style,
        fontFamily: object.textStyle?.fontFamily ?? "Cambria Math, Georgia, serif",
        fontStyle: object.textStyle?.fontStyle ?? "italic",
      }}
    >
      {text}
    </div>
  );
}

function HeaderFooterRenderer({ object, kind }: { object: StudioCanvasObject; kind: "header" | "footer" }) {
  const text = object.text || object.name || (kind === "header" ? "Header" : "Footer");
  const style = getTextBoxStyle(object, kind);

  return (
    <div style={{ ...style, fontSize: object.textStyle?.fontSize ?? object.fontSize ?? 12 }}>
      {text}
      <span style={s.label}>{kind}</span>
    </div>
  );
}

function TextContainerRenderer({ object }: { object: StudioCanvasObject }) {
  const style = getTextBoxStyle(object, object.kind as TextKind);
  const label = object.kind === "column" ? "Column" : "Frame";

  return (
    <div
      style={{
        ...style,
        borderStyle: object.stroke ? style.borderStyle : "dashed",
        borderColor: object.stroke ?? "rgba(148, 163, 184, 0.7)",
        background: object.fill ?? "rgba(248, 250, 252, 0.48)",
      }}
    >
      {object.text || object.name || label}
      <span style={s.label}>{label}</span>
    </div>
  );
}

function BreakRenderer({ kind }: { kind: "pageBreak" | "sectionBreak" }) {
  return (
    <div style={s.breakBox}>
      <div style={s.breakLine} />
      <span>{kind === "pageBreak" ? "Page break" : "Section break"}</span>
      <div style={s.breakLine} />
    </div>
  );
}

function getTextContent(object: StudioCanvasObject, kind: TextKind) {
  if (typeof object.text === "string" && object.text.length > 0) return object.text;
  if (kind === "heading") return object.name || "Heading";
  if (kind === "paragraph") return object.name || EMPTY_TEXT;
  if (kind === "list") return object.name || "List item";
  if (kind === "richText") return object.name || EMPTY_TEXT;
  return object.name || EMPTY_TEXT;
}

function getTextBoxStyle(object: StudioCanvasObject, kind: TextKind): CSSProperties {
  const textStyle = object.textStyle;
  const fill = textStyle?.backgroundColor ?? object.fill ?? defaultFill(kind);
  const radius = object.borderRadius ?? object.radius ?? defaultRadius(kind);
  const fontSize = resolveFontSize(object, kind);

  return {
    ...s.box,
    display: "flex",
    flexDirection: "column",
    alignItems: verticalToFlex(object.verticalAlign ?? textStyle?.verticalAlign),
    justifyContent: horizontalToFlex(object.textAlign ?? textStyle?.textAlign),
    gap: resolveNumber(object.style?.gap, 4),
    padding: resolvePadding(object, kind),
    background: fill,
    borderWidth: object.stroke ? object.strokeWidth ?? 1 : defaultBorderWidth(kind),
    borderStyle: object.stroke ? "solid" : defaultBorderStyle(kind),
    borderColor: object.stroke ?? defaultBorderColor(kind),
    borderRadius: radius,
    color: textStyle?.color ?? stringFromStyle(object.style?.color) ?? defaultColor(kind),
    fontFamily: textStyle?.fontFamily ?? object.fontFamily ?? defaultFontFamily(kind),
    fontSize,
    fontWeight: textStyle?.fontWeight ?? object.fontWeight ?? defaultFontWeight(kind),
    fontStyle: textStyle?.fontStyle,
    lineHeight: textStyle?.lineHeight ?? defaultLineHeight(kind),
    letterSpacing: textStyle?.letterSpacing,
    textAlign: (object.textAlign ?? textStyle?.textAlign ?? defaultTextAlign(kind)) as CSSProperties["textAlign"],
    whiteSpace: kind === "heading" ? "pre-wrap" : "pre-wrap",
    wordBreak: "break-word",
    textDecorationLine: toTextDecorationLine(textStyle),
    textIndent: textStyle?.indentFirstLine,
    filter: effectsToFilter(object.effects),
    boxShadow: effectShadow(object.effects),
  };
}

function renderRichTextFallback(richText: unknown, fallback: string): ReactNode {
  // The current type stores richText as unknown so this renderer stays safe.
  // Later, when the rich-text model is finalized, this can map spans/runs directly.
  if (!richText || typeof richText !== "object") return fallback;

  const maybePlainText = (richText as { text?: unknown; plainText?: unknown }).plainText ??
    (richText as { text?: unknown }).text;

  return typeof maybePlainText === "string" && maybePlainText.length > 0
    ? maybePlainText
    : fallback;
}

function renderListText(text: string, listStyle?: StudioTextStyle["listStyle"]) {
  const lines = text.split("\n").filter((line) => line.trim().length > 0);
  const marker = listStyle === "check" ? "✓" : "•";

  if (listStyle === "number") {
    return lines.map((line, index) => `${index + 1}. ${stripExistingMarker(line)}`).join("\n");
  }

  if (listStyle === "none") return lines.join("\n");

  return lines.map((line) => `${marker} ${stripExistingMarker(line)}`).join("\n");
}

function stripExistingMarker(line: string) {
  return line.replace(/^\s*(•|✓|\d+\.)\s+/, "");
}

function resolveFontSize(object: StudioCanvasObject, kind: TextKind) {
  if (object.textStyle?.fontSize) return object.textStyle.fontSize;
  if (object.fontSize) return object.fontSize;
  if (kind === "heading") return 28;
  if (kind === "quote") return 18;
  if (kind === "signature") return 30;
  if (kind === "header" || kind === "footer") return 12;
  return 14;
}

function resolvePadding(object: StudioCanvasObject, kind: TextKind): CSSProperties["padding"] {
  const stylePadding = object.style?.padding;
  if (typeof stylePadding === "number" || typeof stylePadding === "string") return stylePadding;

  if (kind === "heading") return "10px 12px";
  if (kind === "quote") return "12px 14px 12px 30px";
  if (kind === "header" || kind === "footer") return "6px 10px";
  if (kind === "frame" || kind === "column") return 10;
  return 8;
}

function mergeNumber(value: CSSProperties["paddingLeft"], fallback: number) {
  if (typeof value === "number") return Math.max(value, fallback);
  return fallback;
}

function resolveNumber(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stringFromStyle(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function horizontalToFlex(align?: StudioHorizontalAlign): CSSProperties["justifyContent"] {
  if (align === "center") return "center";
  if (align === "right") return "flex-end";
  if (align === "justify") return "space-between";
  return "flex-start";
}

function verticalToFlex(align?: StudioVerticalAlign): CSSProperties["alignItems"] {
  if (align === "bottom") return "flex-end";
  if (align === "middle") return "center";
  return "flex-start";
}

function toTextDecorationLine(textStyle?: StudioTextStyle): CSSProperties["textDecorationLine"] {
  if (textStyle?.textDecoration === "underline") return "underline";
  if (textStyle?.textDecoration === "line-through") return "line-through";
  return undefined;
}

function effectsToFilter(effects?: StudioObjectEffects | null) {
  if (!effects) return undefined;

  const filters: string[] = [];
  if (typeof effects.blur === "number") filters.push(`blur(${effects.blur}px)`);
  if (typeof effects.brightness === "number") filters.push(`brightness(${effects.brightness})`);
  if (typeof effects.contrast === "number") filters.push(`contrast(${effects.contrast})`);
  if (typeof effects.grayscale === "number") filters.push(`grayscale(${effects.grayscale})`);

  return filters.length ? filters.join(" ") : undefined;
}

function effectShadow(effects?: StudioObjectEffects | null) {
  const shadow = effects?.shadow;
  if (!shadow) return undefined;
  return `${shadow.x}px ${shadow.y}px ${shadow.blur}px ${shadow.spread ?? 0}px ${shadow.color}`;
}

function defaultFill(kind: TextKind) {
  if (kind === "quote") return "#fffbeb";
  if (kind === "header" || kind === "footer") return "rgba(248, 250, 252, 0.78)";
  return "transparent";
}

function defaultBorderWidth(kind: TextKind) {
  if (kind === "quote" || kind === "frame" || kind === "column") return 1;
  return 0;
}

function defaultBorderStyle(kind: TextKind): CSSProperties["borderStyle"] {
  if (kind === "frame" || kind === "column") return "dashed";
  if (kind === "quote") return "solid";
  return "none";
}

function defaultBorderColor(kind: TextKind) {
  if (kind === "quote") return "#fde68a";
  if (kind === "frame" || kind === "column") return "rgba(148, 163, 184, 0.7)";
  return "transparent";
}

function defaultRadius(kind: TextKind) {
  if (kind === "quote") return 10;
  if (kind === "frame" || kind === "column") return 8;
  return 0;
}

function defaultColor(kind: TextKind) {
  if (kind === "quote") return "#78350f";
  return "#111827";
}

function defaultFontFamily(kind: TextKind) {
  if (kind === "equation") return "Cambria Math, Georgia, serif";
  if (kind === "quote") return "Georgia, serif";
  if (kind === "signature") return "cursive";
  return FALLBACK_FONT;
}

function defaultFontWeight(kind: TextKind): CSSProperties["fontWeight"] {
  if (kind === "heading") return 900;
  if (kind === "quote") return 700;
  if (kind === "header" || kind === "footer") return 800;
  return 500;
}

function defaultLineHeight(kind: TextKind) {
  if (kind === "heading") return 1.12;
  if (kind === "quote") return 1.45;
  return 1.35;
}

function defaultTextAlign(kind: TextKind): StudioHorizontalAlign {
  if (kind === "heading") return "left";
  if (kind === "header" || kind === "footer") return "center";
  return "left";
}

export function isTextRendererKind(kind: StudioObjectKind): kind is TextKind {
  return [
    "text",
    "richText",
    "heading",
    "paragraph",
    "list",
    "quote",
    "equation",
    "signature",
    "pageBreak",
    "sectionBreak",
    "header",
    "footer",
    "column",
    "frame",
  ].includes(kind);
}

export default TextRenderer;
