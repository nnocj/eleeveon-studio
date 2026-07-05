"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type { StudioHistoryEntry, StudioHistoryOperation } from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioHistoryPanelProps {
  projectId: string;
  sceneId?: string | null;
  objectId?: string | null;
}

const OPS: StudioHistoryOperation[] = [
  "create", "update", "delete", "duplicate", "move", "resize", "style", "import", "export", "run", "command",
];

const s: Record<string, CSSProperties> = {
  grid: { display: "grid", gap: 10 },
  card: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 14, background: "#ffffff", padding: 10, display: "grid", gap: 8 },
  title: { fontSize: 12, fontWeight: 950, color: "#111827" },
  sub: { fontSize: 10, fontWeight: 800, color: "#94a3b8" },
  input: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box" },
  select: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box", background: "#ffffff" },
  badge: { borderRadius: 999, padding: "3px 7px", background: "#f1f5f9", color: "#64748b", fontSize: 9, fontWeight: 950 },
};

export function StudioHistoryPanel({ projectId, sceneId, objectId }: StudioHistoryPanelProps) {
  const [label, setLabel] = useState("Manual checkpoint");
  const [operation, setOperation] = useState<StudioHistoryOperation>("command");

  const entries = useLiveQuery<StudioHistoryEntry[]>(
    async () => {
      const rows = await studioDb.historyEntries.where("projectId").equals(projectId).toArray();
      return rows
        .filter((entry) => !entry.isDeleted)
        .filter((entry) => !sceneId || !entry.sceneId || entry.sceneId === sceneId)
        .filter((entry) => !objectId || !entry.objectId || entry.objectId === objectId)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },
    [projectId, sceneId, objectId],
  ) ?? [];

  async function addCheckpoint() {
    const now = Date.now();
    await studioDb.historyEntries.add({
      localId: uid("history"),
      projectId,
      sceneId: sceneId ?? null,
      objectId: objectId ?? null,
      operation,
      label: label.trim() || "Manual checkpoint",
      before: null,
      after: null,
      groupId: null,
      metadata: { source: "StudioHistoryPanel" },
      createdAt: now,
      updatedAt: now,
    });
  }

  async function clearEntry(entry: StudioHistoryEntry) {
    await studioDb.historyEntries.update(entry.localId, { isDeleted: true, updatedAt: Date.now() });
  }

  async function clearAll() {
    await studioDb.transaction("rw", studioDb.historyEntries, async () => {
      await Promise.all(entries.map((entry) => studioDb.historyEntries.update(entry.localId, { isDeleted: true, updatedAt: Date.now() })));
    });
  }

  return (
    <Panel title="History" subtitle={`${entries.length} entries`} bodyStyle={s.grid} actions={<StudioButton tone="tiny" onClick={clearAll}>Clear</StudioButton>}>
      <section style={s.card}>
        <div style={s.title}>Add checkpoint</div>
        <select value={operation} onChange={(e) => setOperation(e.target.value as StudioHistoryOperation)} style={s.select}>
          {OPS.map((op) => <option key={op} value={op}>{op}</option>)}
        </select>
        <input value={label} onChange={(e) => setLabel(e.target.value)} style={s.input} />
        <StudioButton tone="dark" onClick={addCheckpoint}>Save checkpoint</StudioButton>
      </section>

      {entries.map((entry) => (
        <section key={entry.localId} style={s.card}>
          <Row>
            <div>
              <div style={s.title}>{entry.label}</div>
              <div style={s.sub}>{new Date(entry.updatedAt).toLocaleString()}</div>
            </div>
            <span style={s.badge}>{entry.operation}</span>
          </Row>
          <Row>
            <span style={s.sub}>{entry.objectId ? "object scoped" : entry.sceneId ? "scene scoped" : "project scoped"}</span>
            <StudioButton tone="tiny" onClick={() => clearEntry(entry)}>Remove</StudioButton>
          </Row>
        </section>
      ))}
    </Panel>
  );
}

function uid(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(16).slice(2)}`}`;
}

export default StudioHistoryPanel;
