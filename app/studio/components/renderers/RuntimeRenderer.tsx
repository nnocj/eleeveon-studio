"use client";

import type { CSSProperties } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type {
  StudioCanvasObject,
  StudioIdeConsoleEntry,
  StudioInteraction,
  StudioInteractionAction,
  StudioInteractionTrigger,
  StudioVariable,
} from "../../../../lib/studio/types";

export interface RuntimeRendererProps {
  object: StudioCanvasObject;
}

const s: Record<string, CSSProperties> = {
  shell: {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    boxSizing: "border-box",
    background: "#020617",
    color: "#e2e8f0",
    fontFamily:
      "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
    fontSize: 11,
  },
  header: {
    flex: "0 0 auto",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: "7px 9px",
    background: "rgba(15, 23, 42, 0.94)",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "rgba(148, 163, 184, 0.18)",
    minWidth: 0,
  },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: "#f8fafc",
    fontWeight: 950,
  },
  badge: {
    flex: "0 0 auto",
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    padding: "3px 7px",
    background: "rgba(37, 99, 235, 0.18)",
    color: "#bfdbfe",
    fontSize: 10,
    fontWeight: 900,
  },
  body: {
    flex: "1 1 auto",
    minHeight: 0,
    overflow: "hidden",
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
  },
  panel: {
    minWidth: 0,
    minHeight: 0,
    overflow: "hidden",
    borderRightWidth: 1,
    borderRightStyle: "solid",
    borderRightColor: "rgba(148, 163, 184, 0.14)",
  },
  panelFull: {
    minWidth: 0,
    minHeight: 0,
    overflow: "hidden",
    gridColumn: "1 / -1",
  },
  panelTitle: {
    padding: "6px 8px",
    color: "#94a3b8",
    background: "rgba(15, 23, 42, 0.66)",
    fontSize: 9,
    fontWeight: 950,
    textTransform: "uppercase",
    letterSpacing: 0.45,
  },
  panelBody: {
    padding: 8,
    overflow: "hidden",
    color: "#cbd5e1",
    fontSize: 10,
    lineHeight: 1.35,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: 5,
  },
  item: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minWidth: 0,
    padding: "5px 7px",
    borderRadius: 8,
    background: "rgba(15, 23, 42, 0.72)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(148, 163, 184, 0.12)",
  },
  itemName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: "#e2e8f0",
    fontWeight: 850,
  },
  itemValue: {
    flex: "0 0 auto",
    maxWidth: "48%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: "#fde68a",
    fontFamily:
      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, monospace",
    fontWeight: 800,
  },
  console: {
    margin: 0,
    padding: 8,
    height: "100%",
    boxSizing: "border-box",
    overflow: "hidden",
    background: "#0f172a",
    color: "#cbd5e1",
    whiteSpace: "pre-wrap",
    fontFamily:
      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, monospace",
    fontSize: 10,
  },
  previewFrame: {
    width: "100%",
    height: "100%",
    borderWidth: 0,
    background: "#ffffff",
  },
  empty: {
    width: "100%",
    height: "100%",
    display: "grid",
    placeItems: "center",
    background: "#020617",
    color: "#94a3b8",
    textAlign: "center",
    padding: 12,
    boxSizing: "border-box",
    fontSize: 12,
    fontWeight: 900,
  },
  trigger: {
    color: "#93c5fd",
    fontWeight: 950,
  },
  action: {
    color: "#86efac",
    fontWeight: 950,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    flex: "0 0 auto",
  },
};

export function RuntimeRenderer({ object }: RuntimeRendererProps) {
  if (object.kind === "console") return <RuntimeConsole object={object} />;
  if (object.kind === "browserPreview") return <RuntimeBrowserPreview object={object} />;
  if (object.kind === "button") return <RuntimeButtonPreview object={object} />;
  if (object.kind === "sensor" || object.kind === "controller") return <RuntimeDevicePreview object={object} />;

  return <RuntimeObjectOverview object={object} />;
}

export function RuntimeObjectOverview({ object }: { object: StudioCanvasObject }) {
  const variables = useLiveQuery<StudioVariable[]>(async () => {
    if (!object.projectId) return [];
    const all = await studioDb.variables
      .where("projectId")
      .equals(object.projectId)
      .toArray();

    return all.filter(
      (item) =>
        !item.isDeleted &&
        (!item.sceneId || !object.sceneId || item.sceneId === object.sceneId),
    );
  }, [object.projectId, object.sceneId]);

  const interactions = useLiveQuery<StudioInteraction[]>(async () => {
    if (!object.localId) return [];
    return studioDb.interactions
      .where("objectId")
      .equals(object.localId)
      .toArray();
  }, [object.localId]);

  const runtimeState = getRuntimeState(object);
  const entries = getConsoleEntries(object);

  return (
    <RuntimeShell
      title={object.name || object.kind}
      badge={object.kind}
      status={runtimeState.status}
    >
      <Panel title="Variables">
        <VariableList variables={variables ?? []} />
      </Panel>

      <Panel title="Interactions" noRightBorder>
        <InteractionList interactions={interactions ?? []} />
      </Panel>

      <Panel title="Runtime state">
        <RuntimeStateView object={object} />
      </Panel>

      <Panel title="Console" noRightBorder>
        <ConsoleLines entries={entries} fallback={runtimeState.message || "Runtime ready."} />
      </Panel>
    </RuntimeShell>
  );
}

function RuntimeConsole({ object }: { object: StudioCanvasObject }) {
  const entries = getConsoleEntries(object);
  const text = object.text || object.metadata?.consoleOutput;

  return (
    <RuntimeShell title={object.name || "Console"} badge="console" status="idle">
      <Panel title="Output" full>
        <pre style={s.console}>
          {entries.length
            ? entries.map((entry) => `[${entry.level}] ${entry.message}`).join("\n")
            : typeof text === "string" && text.trim()
              ? text
              : "> Ready"}
        </pre>
      </Panel>
    </RuntimeShell>
  );
}

function RuntimeBrowserPreview({ object }: { object: StudioCanvasObject }) {
  const html =
    (typeof object.metadata?.previewHtml === "string" ? object.metadata.previewHtml : null) ??
    (typeof object.metadata?.runtimeHtml === "string" ? object.metadata.runtimeHtml : null) ??
    object.text;

  if (!html) {
    return <EmptyRuntime title={object.name || "Browser Preview"} subtitle="No preview HTML yet" />;
  }

  return (
    <RuntimeShell title={object.name || "Browser Preview"} badge="browser" status="idle">
      <Panel title="Preview" full noPadding>
        <iframe
          title={object.name || "Browser Preview"}
          srcDoc={html}
          sandbox="allow-scripts allow-same-origin"
          style={s.previewFrame}
        />
      </Panel>
    </RuntimeShell>
  );
}

function RuntimeButtonPreview({ object }: { object: StudioCanvasObject }) {
  const interactions = useLiveQuery<StudioInteraction[]>(async () => {
    if (!object.localId) return [];
    return studioDb.interactions.where("objectId").equals(object.localId).toArray();
  }, [object.localId]);

  return (
    <RuntimeShell title={object.name || "Button"} badge="interactive" status="idle">
      <Panel title="Button">
        <div
          style={{
            borderRadius: object.borderRadius ?? object.radius ?? 12,
            padding: "10px 12px",
            background: object.fill ?? "#f59e0b",
            color: object.textStyle?.color ?? "#111827",
            borderWidth: object.stroke ? object.strokeWidth ?? 1 : 0,
            borderStyle: object.stroke ? "solid" : "none",
            borderColor: object.stroke ?? "transparent",
            fontWeight: 950,
            textAlign: "center",
          }}
        >
          {object.text || object.name || "Button"}
        </div>
      </Panel>

      <Panel title="Actions" noRightBorder>
        <InteractionList interactions={interactions ?? []} />
      </Panel>
    </RuntimeShell>
  );
}

function RuntimeDevicePreview({ object }: { object: StudioCanvasObject }) {
  const gameData = object.gameData;
  const metadata = object.metadata ?? {};
  const state = getRuntimeState(object);

  return (
    <RuntimeShell
      title={object.name || object.kind}
      badge={object.kind}
      status={state.status}
    >
      <Panel title="Device">
        <div style={s.list}>
          <KeyValue label="Type" value={gameData?.entityType ?? object.kind} />
          <KeyValue label="Active" value={metadata.active ?? true} />
          <KeyValue label="Target" value={metadata.targetObjectId ?? "—"} />
          <KeyValue label="Event" value={metadata.eventName ?? "tick"} />
        </div>
      </Panel>

      <Panel title="Runtime" noRightBorder>
        <RuntimeStateView object={object} />
      </Panel>
    </RuntimeShell>
  );
}

function RuntimeShell({
  title,
  badge,
  status,
  children,
}: {
  title: string;
  badge: string;
  status?: string;
  children: React.ReactNode;
}) {
  return (
    <div style={s.shell}>
      <div style={s.header}>
        <div style={s.title}>{title}</div>
        <div style={s.badge}>
          <span style={{ ...s.dot, background: runtimeStatusColor(status) }} />
          {badge}
        </div>
      </div>

      <div style={s.body}>{children}</div>
    </div>
  );
}

function Panel({
  title,
  children,
  full,
  noRightBorder,
  noPadding,
}: {
  title: string;
  children: React.ReactNode;
  full?: boolean;
  noRightBorder?: boolean;
  noPadding?: boolean;
}) {
  return (
    <section
      style={{
        ...(full ? s.panelFull : s.panel),
        borderRightWidth: noRightBorder || full ? 0 : 1,
      }}
    >
      <div style={s.panelTitle}>{title}</div>
      <div style={noPadding ? { height: "calc(100% - 26px)" } : s.panelBody}>{children}</div>
    </section>
  );
}

function VariableList({ variables }: { variables: StudioVariable[] }) {
  if (!variables.length) return <>No runtime variables yet.</>;

  return (
    <div style={s.list}>
      {variables.slice(0, 8).map((variable) => (
        <KeyValue
          key={variable.localId}
          label={variable.name}
          value={formatUnknown(variable.value)}
        />
      ))}
    </div>
  );
}

function InteractionList({ interactions }: { interactions: StudioInteraction[] }) {
  const active = interactions.filter((item) => !item.isDeleted);

  if (!active.length) return <>No interactions connected.</>;

  return (
    <div style={s.list}>
      {active.slice(0, 8).map((interaction) => (
        <div key={interaction.localId} style={s.item}>
          <span style={s.itemName}>
            <span style={s.trigger}>{triggerLabel(interaction.trigger)}</span>
            {" → "}
            <span style={s.action}>{actionLabel(interaction.action)}</span>
          </span>
          <span style={s.itemValue}>
            {interaction.targetObjectId ??
              interaction.targetSceneId ??
              interaction.variableName ??
              interaction.commandId ??
              "action"}
          </span>
        </div>
      ))}
    </div>
  );
}

function RuntimeStateView({ object }: { object: StudioCanvasObject }) {
  const state = getRuntimeState(object);

  return (
    <div style={s.list}>
      <KeyValue label="Status" value={state.status ?? "idle"} />
      <KeyValue label="Visible" value={object.visibility === "hidden" || object.hidden ? "hidden" : "visible"} />
      <KeyValue label="Locked" value={object.locked ? "yes" : "no"} />
      <KeyValue label="Layer" value={object.layerId ?? "none"} />
      <KeyValue label="Object" value={object.localId} />
    </div>
  );
}

function ConsoleLines({
  entries,
  fallback,
}: {
  entries: StudioIdeConsoleEntry[];
  fallback: string;
}) {
  if (!entries.length) return <>{fallback}</>;

  return (
    <div style={s.list}>
      {entries.slice(-8).map((entry) => (
        <div
          key={entry.id}
          style={{
            ...s.item,
            alignItems: "flex-start",
          }}
        >
          <span style={{ ...s.itemName, color: consoleColor(entry.level) }}>
            {entry.level}
          </span>
          <span
            style={{
              ...s.itemValue,
              maxWidth: "70%",
              color: "#cbd5e1",
            }}
          >
            {entry.message}
          </span>
        </div>
      ))}
    </div>
  );
}

function KeyValue({ label, value }: { label: string; value: unknown }) {
  return (
    <div style={s.item}>
      <span style={s.itemName}>{label}</span>
      <span style={s.itemValue}>{formatUnknown(value)}</span>
    </div>
  );
}

function EmptyRuntime({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={s.empty}>
      <div>
        <div style={{ color: "#e2e8f0", fontWeight: 950 }}>{title}</div>
        <div style={{ marginTop: 5, fontSize: 10 }}>{subtitle}</div>
      </div>
    </div>
  );
}

function getRuntimeState(object: StudioCanvasObject): {
  status?: string;
  message?: string;
} {
  const metadata = object.metadata ?? {};
  const runtime = metadata.runtime;

  if (runtime && typeof runtime === "object" && !Array.isArray(runtime)) {
    const record = runtime as Record<string, unknown>;
    return {
      status: typeof record.status === "string" ? record.status : "idle",
      message: typeof record.message === "string" ? record.message : undefined,
    };
  }

  return {
    status: typeof metadata.status === "string" ? metadata.status : "idle",
    message: typeof metadata.message === "string" ? metadata.message : undefined,
  };
}

function getConsoleEntries(object: StudioCanvasObject): StudioIdeConsoleEntry[] {
  const metadata = object.metadata ?? {};
  const rawEntries = metadata.consoleEntries ?? metadata.logs;

  if (Array.isArray(rawEntries)) {
    return rawEntries.slice(-20).map((entry, index) => {
      if (typeof entry === "string") {
        return {
          id: `${object.localId}-console-${index}`,
          level: "log",
          message: entry,
          createdAt: Date.now() + index,
        };
      }

      if (entry && typeof entry === "object") {
        const record = entry as Record<string, unknown>;
        return {
          id:
            typeof record.id === "string"
              ? record.id
              : `${object.localId}-console-${index}`,
          level: safeConsoleLevel(record.level),
          message:
            typeof record.message === "string"
              ? record.message
              : JSON.stringify(record),
          createdAt:
            typeof record.createdAt === "number"
              ? record.createdAt
              : Date.now() + index,
        };
      }

      return {
        id: `${object.localId}-console-${index}`,
        level: "log",
        message: String(entry),
        createdAt: Date.now() + index,
      };
    });
  }

  const output = metadata.consoleOutput ?? object.text;
  if (typeof output === "string" && output.trim()) {
    return output.split("\n").slice(-20).map((line, index) => ({
      id: `${object.localId}-console-${index}`,
      level: "log",
      message: line,
      createdAt: Date.now() + index,
    }));
  }

  return [];
}

function safeConsoleLevel(value: unknown): StudioIdeConsoleEntry["level"] {
  if (
    value === "log" ||
    value === "info" ||
    value === "warn" ||
    value === "error" ||
    value === "result"
  ) {
    return value;
  }

  return "log";
}

function runtimeStatusColor(status?: string) {
  if (status === "running" || status === "active") return "#f59e0b";
  if (status === "success" || status === "ready") return "#22c55e";
  if (status === "failed" || status === "error") return "#ef4444";
  if (status === "stopped" || status === "disabled") return "#94a3b8";
  return "#64748b";
}

function consoleColor(level: StudioIdeConsoleEntry["level"]) {
  if (level === "error") return "#fca5a5";
  if (level === "warn") return "#fde68a";
  if (level === "result") return "#86efac";
  if (level === "info") return "#93c5fd";
  return "#cbd5e1";
}

function triggerLabel(trigger: StudioInteractionTrigger) {
  return trigger.replace(/([A-Z])/g, " $1");
}

function actionLabel(action: StudioInteractionAction) {
  return action.replace(/([A-Z])/g, " $1");
}

function formatUnknown(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export default RuntimeRenderer;
