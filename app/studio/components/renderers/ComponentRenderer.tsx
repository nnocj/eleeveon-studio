"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type {
  StudioCanvasObject,
  StudioComponentDefinition,
} from "../../../../lib/studio/types";

export interface ComponentRendererProps {
  object: StudioCanvasObject;
}

const s: Record<string, CSSProperties> = {
  shell: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    background: "rgba(248, 250, 252, 0.88)",
    color: "#334155",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(148, 163, 184, 0.8)",
    fontFamily:
      "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
  },
  header: {
    flex: "0 0 auto",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: "6px 8px",
    background: "rgba(255, 255, 255, 0.82)",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "rgba(226, 232, 240, 0.9)",
    minWidth: 0,
  },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: 11,
    fontWeight: 950,
    color: "#0f172a",
  },
  badge: {
    flex: "0 0 auto",
    borderRadius: 999,
    padding: "3px 7px",
    background: "rgba(245, 158, 11, 0.14)",
    color: "#92400e",
    fontSize: 9,
    fontWeight: 950,
    whiteSpace: "nowrap",
    textTransform: "uppercase",
  },
  body: {
    flex: "1 1 auto",
    minHeight: 0,
    position: "relative",
    overflow: "hidden",
    display: "grid",
    placeItems: "center",
    padding: 10,
    boxSizing: "border-box",
  },
  preview: {
    width: "78%",
    height: "58%",
    minWidth: 52,
    minHeight: 36,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(148, 163, 184, 0.48)",
    background: "linear-gradient(135deg, rgba(255,255,255,0.95), rgba(241,245,249,0.95))",
    boxShadow: "0 18px 40px rgba(15, 23, 42, 0.10)",
    display: "grid",
    placeItems: "center",
    color: "#64748b",
    fontSize: 22,
    fontWeight: 950,
    position: "relative",
    overflow: "hidden",
  },
  miniLayer: {
    position: "absolute",
    borderRadius: 8,
    background: "rgba(245, 158, 11, 0.18)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(245, 158, 11, 0.34)",
  },
  meta: {
    position: "absolute",
    left: 8,
    right: 8,
    bottom: 8,
    display: "flex",
    gap: 5,
    flexWrap: "wrap",
    pointerEvents: "none",
  },
  chip: {
    maxWidth: 120,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    borderRadius: 999,
    padding: "3px 6px",
    background: "rgba(255, 255, 255, 0.88)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(226, 232, 240, 0.92)",
    color: "#475569",
    fontSize: 9,
    fontWeight: 900,
  },
  empty: {
    width: "100%",
    height: "100%",
    display: "grid",
    placeItems: "center",
    padding: 12,
    boxSizing: "border-box",
    background: "#f8fafc",
    color: "#94a3b8",
    textAlign: "center",
    fontSize: 12,
    fontWeight: 900,
  },
};

export function ComponentRenderer({ object }: ComponentRendererProps) {
  const component = useLiveQuery<StudioComponentDefinition | null>(async () => {
    const componentId =
      object.componentId ??
      object.componentInstanceId ??
      (typeof object.metadata?.componentDefinitionId === "string"
        ? object.metadata.componentDefinitionId
        : null);

    if (!componentId) return null;

    return (await studioDb.components.get(componentId)) ?? null;
  }, [object.componentId, object.componentInstanceId, object.metadata?.componentDefinitionId]);

  if (object.kind === "group") {
    return <GroupPreview object={object} />;
  }

  if (component === undefined) {
    return <EmptyComponent title={object.name || object.kind} subtitle="Loading component..." />;
  }

  return <ComponentPreview object={object} component={component} />;
}

function ComponentPreview({
  object,
  component,
}: {
  object: StudioCanvasObject;
  component: StudioComponentDefinition | null;
}) {
  const snapshotInfo = useMemo(() => inspectSnapshot(component?.objectSnapshot), [component]);
  const props = component?.props ?? [];
  const tags = component?.tags ?? [];

  return (
    <ComponentShell
      object={object}
      title={component?.name || object.name || labelForKind(object.kind)}
      badge={object.kind}
      chips={[
        component ? "linked" : "unlinked",
        snapshotInfo.label,
        props.length ? `${props.length} prop${props.length === 1 ? "" : "s"}` : null,
        tags[0] ? `#${tags[0]}` : null,
      ]}
    >
      <div style={s.preview}>
        {snapshotInfo.kind === "count" ? (
          <MiniObjectLayers count={snapshotInfo.count} />
        ) : snapshotInfo.kind === "text" ? (
          <span style={{ fontSize: 13, padding: 8, textAlign: "center" }}>{snapshotInfo.text}</span>
        ) : (
          componentIcon(object.kind)
        )}
      </div>
    </ComponentShell>
  );
}

function GroupPreview({ object }: { object: StudioCanvasObject }) {
  const children = useLiveQuery<StudioCanvasObject[]>(async () => {
    if (!object.localId) return [];
    const rows = await studioDb.canvasObjects
      .where("parentObjectId")
      .equals(object.localId)
      .toArray();

    return rows.filter((row) => !row.isDeleted);
  }, [object.localId]);

  const childCount = children?.length ?? 0;

  return (
    <ComponentShell
      object={object}
      title={object.name || "Group"}
      badge="group"
      chips={[
        `${childCount} child${childCount === 1 ? "" : "ren"}`,
        object.locked ? "locked" : null,
        object.hidden ? "hidden" : null,
      ]}
    >
      <div style={s.preview}>
        <MiniObjectLayers count={Math.max(1, childCount)} />
      </div>
    </ComponentShell>
  );
}

function ComponentShell({
  object,
  title,
  badge,
  chips,
  children,
}: {
  object: StudioCanvasObject;
  title: string;
  badge: string;
  chips?: Array<string | null | false | undefined>;
  children: React.ReactNode;
}) {
  const activeChips = (chips ?? []).filter(Boolean) as string[];

  return (
    <div
      style={{
        ...s.shell,
        background: object.fill ?? s.shell.background,
        borderColor: object.stroke ?? s.shell.borderColor,
        borderWidth: object.stroke ? object.strokeWidth ?? 1 : s.shell.borderWidth,
        borderRadius: object.borderRadius ?? object.radius ?? 0,
      }}
    >
      <div style={s.header}>
        <div style={s.title}>{title}</div>
        <div style={s.badge}>{badge}</div>
      </div>

      <div style={s.body}>
        {children}

        {activeChips.length ? (
          <div style={s.meta}>
            {activeChips.slice(0, 5).map((chip, index) => (
              <span key={`${chip}-${index}`} style={s.chip} title={chip}>
                {chip}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function MiniObjectLayers({ count }: { count: number }) {
  const safeCount = Math.min(6, Math.max(1, count));

  return (
    <>
      {Array.from({ length: safeCount }).map((_, index) => (
        <span
          key={index}
          style={{
            ...s.miniLayer,
            left: `${14 + index * 8}%`,
            top: `${16 + index * 6}%`,
            width: `${52 - index * 3}%`,
            height: `${34 - index * 2}%`,
            opacity: 1 - index * 0.08,
          }}
        />
      ))}
      <span style={{ position: "relative", zIndex: 2 }}>◇</span>
    </>
  );
}

function EmptyComponent({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={s.empty}>
      <div>
        <div style={{ color: "#64748b", fontWeight: 950 }}>{title}</div>
        <div style={{ marginTop: 5, fontSize: 10 }}>{subtitle}</div>
      </div>
    </div>
  );
}

function inspectSnapshot(snapshot: unknown):
  | { kind: "none"; label: string }
  | { kind: "count"; label: string; count: number }
  | { kind: "text"; label: string; text: string } {
  if (!snapshot) return { kind: "none", label: "no snapshot" };

  if (Array.isArray(snapshot)) {
    return {
      kind: "count",
      count: snapshot.length,
      label: `${snapshot.length} object${snapshot.length === 1 ? "" : "s"}`,
    };
  }

  if (typeof snapshot === "string") {
    return {
      kind: "text",
      text: snapshot.slice(0, 80),
      label: "text snapshot",
    };
  }

  if (typeof snapshot === "object") {
    const record = snapshot as Record<string, unknown>;

    if (Array.isArray(record.objects)) {
      return {
        kind: "count",
        count: record.objects.length,
        label: `${record.objects.length} object${record.objects.length === 1 ? "" : "s"}`,
      };
    }

    if (typeof record.kind === "string") {
      return {
        kind: "text",
        text: String(record.name ?? record.kind),
        label: `${record.kind} snapshot`,
      };
    }

    return { kind: "text", text: "Reusable component snapshot", label: "object snapshot" };
  }

  return { kind: "none", label: "snapshot" };
}

function componentIcon(kind: StudioCanvasObject["kind"]) {
  if (kind === "symbol") return "◆";
  if (kind === "group") return "▦";
  if (kind === "frame") return "▣";
  return "◇";
}

function labelForKind(kind: StudioCanvasObject["kind"]) {
  if (kind === "symbol") return "Symbol";
  if (kind === "group") return "Group";
  if (kind === "frame") return "Frame";
  return "Component";
}

export default ComponentRenderer;
