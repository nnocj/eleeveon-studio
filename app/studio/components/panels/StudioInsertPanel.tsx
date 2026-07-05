"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import {
  defaultsForKind,
  STUDIO_OBJECT_KIND_LABELS,
} from "../../../../lib/studio/modules";
import {
  createChartObject,
  createObject,
  createTableData,
  createTableObject,
  type CreateObjectInput,
} from "../../../../lib/studio/local";
import type {
  StudioGameData,
  StudioLineKind,
  StudioObjectKind,
  StudioProject,
  StudioScene,
} from "../../../../lib/studio/types";
import { Panel, StudioButton } from "./StudioPanels";

export interface StudioInsertPanelProps {
  project: StudioProject;
  scene: StudioScene;
  artboardId?: string | null;
  layerId?: string | null;
  onInserted?: (objectId: string) => void;
}

type GroupKey =
  | "recommended"
  | "text"
  | "shape"
  | "line"
  | "media"
  | "data"
  | "interactive"
  | "game"
  | "advanced";

const GROUPS: Array<{
  key: GroupKey;
  label: string;
  kinds: StudioObjectKind[];
}> = [
  { key: "recommended", label: "Recommended", kinds: [] },
  {
    key: "text",
    label: "Text / Document",
    kinds: [
      "text",
      "richText",
      "heading",
      "paragraph",
      "list",
      "quote",
      "equation",
      "signature",
      "header",
      "footer",
      "pageBreak",
      "sectionBreak",
      "column",
      "frame",
    ],
  },
  {
    key: "shape",
    label: "Shapes",
    kinds: ["rect", "circle", "shape", "path", "icon"],
  },
  {
    key: "line",
    label: "Lines",
    kinds: ["line", "arrow", "connector", "freehand", "pen", "highlighter"],
  },
  {
    key: "media",
    label: "Media / Embed",
    kinds: [
      "image",
      "video",
      "audio",
      "sprite",
      "embed",
      "link",
      "qrCode",
      "model3d",
    ],
  },
  {
    key: "data",
    label: "Tables / Charts",
    kinds: ["table", "spreadsheet", "pivotTable", "chart"],
  },
  {
    key: "interactive",
    label: "Learning / Runtime",
    kinds: ["button", "quiz", "ide", "console", "browserPreview"],
  },
  {
    key: "game",
    label: "Game / Simulation",
    kinds: ["entity", "particle", "physicsBody", "sensor", "controller"],
  },
  {
    key: "advanced",
    label: "Components / 3D",
    kinds: ["group", "component", "symbol", "scene3d", "camera3d", "light3d"],
  },
];

const s: Record<string, CSSProperties> = {
  grid: {
    display: "grid",
    gap: 10,
  },
  tabs: {
    display: "flex",
    gap: 6,
    overflowX: "auto",
    scrollbarWidth: "thin",
  },
  search: {
    width: "100%",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 999,
    padding: "8px 10px",
    fontSize: 12,
    boxSizing: "border-box",
    outline: "none",
  },
  toolGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2,minmax(0,1fr))",
    gap: 7,
  },
  card: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 14,
    padding: 9,
    background: "#fff",
    textAlign: "left",
    cursor: "pointer",
    minWidth: 0,
  },
  icon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    display: "grid",
    placeItems: "center",
    background: "#fff7ed",
    color: "#7c2d12",
    fontWeight: 950,
    marginBottom: 7,
  },
  title: {
    fontSize: 11,
    fontWeight: 950,
    color: "#111827",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  sub: {
    marginTop: 3,
    fontSize: 9,
    fontWeight: 800,
    color: "#94a3b8",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  note: {
    margin: 0,
    fontSize: 11,
    color: "#64748b",
    lineHeight: 1.45,
  },
};

export function StudioInsertPanel({
  project,
  scene,
  artboardId,
  layerId,
  onInserted,
}: StudioInsertPanelProps) {
  const defaults = defaultsForKind(project.kind);
  const [group, setGroup] = useState<GroupKey>("recommended");
  const [query, setQuery] = useState("");
  const [busyKind, setBusyKind] = useState<StudioObjectKind | null>(null);

  const groups = useMemo(
    () =>
      GROUPS.map((item) =>
        item.key === "recommended"
          ? { ...item, kinds: defaults.starterObjects }
          : item,
      ),
    [defaults.starterObjects],
  );

  const visibleKinds = useMemo(() => {
    const kinds = groups.find((item) => item.key === group)?.kinds ?? [];
    const q = query.trim().toLowerCase();

    return kinds.filter(
      (kind) =>
        !q ||
        label(kind).toLowerCase().includes(q) ||
        kind.toLowerCase().includes(q),
    );
  }, [group, groups, query]);

  async function insert(kind: StudioObjectKind) {
    setBusyKind(kind);

    try {
      const base = {
        projectId: project.localId,
        sceneId: scene.localId,
        artboardId: artboardId ?? null,
        layerId: layerId ?? null,
        x: 80,
        y: 80,
      };

      let created: { localId: string } | null = null;

      if (kind === "table" || kind === "pivotTable") {
        created = await createTableObject({
          ...base,
          name: label(kind),
          rows: 4,
          columns: 4,
          width: 420,
          height: 180,
        });
      } else if (kind === "spreadsheet") {
        created = await createObject({
          ...base,
          kind,
          name: label(kind),
          width: 560,
          height: 320,
          tableData: createTableData({
            rows: 8,
            columns: 6,
            caption: "Sheet",
          }),
        });
      } else if (kind === "chart") {
        created = await createChartObject({
          ...base,
          name: "Chart",
          chartKind: "bar",
          labels: ["A", "B", "C"],
          series: [{ name: "Series 1", values: [12, 24, 16] }],
        });
      } else if (kind === "ide") {
        created = await createObject({
          ...base,
          kind: "ide",
          name: "Code Lab",
          width: 360,
          height: 240,
          text: "// Attach an IDE asset from the IDE panel",
          fill: "#0f172a",
        });
      } else if (kind === "browserPreview") {
        created = await createObject({
          ...base,
          kind: "browserPreview",
          name: "Browser Preview",
          width: 420,
          height: 260,
          text: "<h1>Hello Eleeveon Studio</h1>",
          fill: "#ffffff",
        });
      } else if (kind === "console") {
        created = await createObject({
          ...base,
          kind: "console",
          name: "Console",
          width: 420,
          height: 180,
          text: "> Ready",
          fill: "#0f172a",
        });
      } else {
        created = await createObject(
          defaultObjectInput({
            projectId: project.localId,
            sceneId: scene.localId,
            artboardId: artboardId ?? null,
            layerId: layerId ?? null,
            kind,
          }),
        );
      }

      if (created?.localId) onInserted?.(created.localId);
    } finally {
      setBusyKind(null);
    }
  }

  return (
    <Panel title="Insert" subtitle={`${visibleKinds.length} tools`} bodyStyle={s.grid}>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        style={s.search}
        placeholder="Search objects, tools, media, data..."
      />

      <div style={s.tabs}>
        {groups.map((item) => (
          <StudioButton
            key={item.key}
            tone={group === item.key ? "dark" : "mini"}
            onClick={() => setGroup(item.key)}
          >
            {item.label}
          </StudioButton>
        ))}
      </div>

      <p style={s.note}>{defaults.description}</p>

      <div style={s.toolGrid}>
        {visibleKinds.map((kind) => (
          <button
            key={kind}
            type="button"
            style={s.card}
            onClick={() => void insert(kind)}
            disabled={busyKind === kind}
          >
            <div style={s.icon}>{iconForKind(kind)}</div>
            <div style={s.title}>{label(kind)}</div>
            <div style={s.sub}>{kind}</div>
          </button>
        ))}
      </div>
    </Panel>
  );
}

function defaultObjectInput({
  projectId,
  sceneId,
  artboardId,
  layerId,
  kind,
}: {
  projectId: string;
  sceneId: string;
  artboardId: string | null;
  layerId: string | null;
  kind: StudioObjectKind;
}): CreateObjectInput {
  const common = {
    projectId,
    sceneId,
    artboardId,
    layerId,
    kind,
    name: label(kind),
    x: 80,
    y: 80,
  };

  if (isTextKind(kind)) {
    return {
      ...common,
      width: 320,
      height: 90,
      text: defaultText(kind),
      fill: "transparent",
      fontSize: kind === "heading" ? 32 : 16,
    };
  }

  if (kind === "line" || kind === "arrow" || kind === "connector") {
    const lineKind: StudioLineKind =
      kind === "arrow" ? "arrow" : kind === "connector" ? "connector" : "straight";

    return {
      ...common,
      width: 260,
      height: 60,
      stroke: "#111827",
      strokeWidth: 3,
      lineData: {
        lineKind,
        points: [
          { x: 0, y: 30 },
          { x: 260, y: 30 },
        ],
        endArrow: kind === "arrow",
      },
    };
  }

  if (kind === "freehand" || kind === "pen" || kind === "highlighter") {
    return {
      ...common,
      width: 260,
      height: 120,
      stroke: kind === "highlighter" ? "#facc15" : "#111827",
      strokeWidth: kind === "highlighter" ? 10 : 3,
      opacity: kind === "highlighter" ? 0.5 : 1,
      lineData: {
        lineKind: "freeform",
        points: [
          { x: 10, y: 70 },
          { x: 80, y: 28 },
          { x: 160, y: 72 },
          { x: 250, y: 36 },
        ],
      },
    };
  }

  if (kind === "circle") {
    return {
      ...common,
      width: 140,
      height: 140,
      fill: "#fef3c7",
      stroke: "#f59e0b",
      strokeWidth: 2,
      borderRadius: 999,
    };
  }

  if (kind === "button") {
    return {
      ...common,
      width: 160,
      height: 48,
      text: "Button",
      fill: "#f59e0b",
      borderRadius: 14,
    };
  }

  if (kind === "link") {
    return {
      ...common,
      width: 220,
      height: 48,
      text: "https://example.com",
      linkData: { url: "https://example.com" },
      fill: "transparent",
    };
  }

  if (kind === "qrCode") {
    return {
      ...common,
      width: 140,
      height: 140,
      text: "QR",
    };
  }

  if (kind === "quiz") {
    return {
      ...common,
      width: 360,
      height: 140,
      text: "Question goes here",
      fill: "#fffbeb",
      stroke: "#fde68a",
    };
  }

  if (isGameKind(kind)) {
    return {
      ...common,
      width: 150,
      height: 120,
      fill: "#ecfeff",
      gameData: {
        entityType: gameEntityTypeForKind(kind),
      },
    };
  }

  return {
    ...common,
    width: 220,
    height: 140,
    fill: "#f8fafc",
    stroke: "#cbd5e1",
    strokeWidth: 1,
    borderRadius: 14,
    text: ["rect", "shape", "frame"].includes(kind) ? label(kind) : null,
  };
}

function isTextKind(kind: StudioObjectKind) {
  return [
    "text",
    "richText",
    "heading",
    "paragraph",
    "list",
    "quote",
    "equation",
    "signature",
    "header",
    "footer",
  ].includes(kind);
}

function isGameKind(kind: StudioObjectKind) {
  return ["entity", "sprite", "physicsBody", "sensor", "controller", "particle"].includes(kind);
}

function gameEntityTypeForKind(kind: StudioObjectKind): NonNullable<StudioGameData["entityType"]> {
  if (kind === "sensor") return "sensor";
  if (kind === "physicsBody") return "platform";
  if (kind === "particle") return "projectile";
  if (kind === "sprite" || kind === "entity") return "custom";
  return "custom";
}

function label(kind: StudioObjectKind) {
  return STUDIO_OBJECT_KIND_LABELS[kind] ?? kind;
}

function defaultText(kind: StudioObjectKind) {
  if (kind === "heading") return "Heading";
  if (kind === "list") return "First item\nSecond item";
  if (kind === "quote") return "Quote";
  if (kind === "equation") return "E = mc²";
  if (kind === "signature") return "Signature";
  return "Double-click to edit";
}

function iconForKind(kind: StudioObjectKind) {
  if (["text", "richText", "heading", "paragraph"].includes(kind)) return "T";
  if (["table", "spreadsheet", "pivotTable"].includes(kind)) return "▦";
  if (kind === "chart") return "◔";
  if (kind === "ide") return "</>";
  if (["image", "video", "audio"].includes(kind)) return "▣";
  if (["line", "arrow", "connector"].includes(kind)) return "↗";
  if (["entity", "sprite"].includes(kind)) return "●";
  return "+";
}

export default StudioInsertPanel;
