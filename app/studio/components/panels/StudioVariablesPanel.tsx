"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type { StudioVariable } from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioVariablesPanelProps {
  projectId: string;
  sceneId?: string | null;
}

const s: Record<string, CSSProperties> = {
  grid: { display: "grid", gap: 10 },
  card: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 14, background: "#fff", padding: 10, display: "grid", gap: 8 },
  input: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box" },
  select: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box", background: "#fff" },
  name: { fontSize: 11, fontWeight: 950, color: "#111827" },
  value: { fontSize: 10, fontWeight: 900, color: "#64748b" },
};

export function StudioVariablesPanel({ projectId, sceneId }: StudioVariablesPanelProps) {
  const [name, setName] = useState("score");
  const [value, setValue] = useState("0");
  const [kind, setKind] = useState<StudioVariable["kind"]>("number");
  const [scope, setScope] = useState<StudioVariable["scope"]>("project");

  const variables = useLiveQuery<StudioVariable[]>(
    async () => {
      const rows = await studioDb.variables.where("projectId").equals(projectId).toArray();
      return rows.filter((item) => !item.isDeleted && (!sceneId || !item.sceneId || item.sceneId === sceneId));
    },
    [projectId, sceneId],
  ) ?? [];

  async function addVariable() {
    const now = Date.now();
    await studioDb.variables.add({
      localId: uid("var"),
      projectId,
      sceneId: scope === "scene" ? sceneId ?? null : null,
      name: name.trim() || "variable",
      value: parseValue(value, kind),
      kind,
      scope,
      createdAt: now,
      updatedAt: now,
    });
  }

  async function updateVariable(variable: StudioVariable, nextValue: string) {
    await studioDb.variables.update(variable.localId, { value: parseValue(nextValue, variable.kind), updatedAt: Date.now() });
  }

  async function deleteVariable(variable: StudioVariable) {
    await studioDb.variables.update(variable.localId, { isDeleted: true, updatedAt: Date.now() });
  }

  return (
    <Panel title="Variables" subtitle={`${variables.length} runtime variables`} bodyStyle={s.grid}>
      <section style={s.card}>
        <input value={name} onChange={(e) => setName(e.target.value)} style={s.input} placeholder="Variable name" />
        <Row>
          <select value={kind} onChange={(e) => setKind(e.target.value as StudioVariable["kind"])} style={s.select}>
            <option value="text">text</option><option value="number">number</option><option value="boolean">boolean</option>
          </select>
          <select value={scope} onChange={(e) => setScope(e.target.value as StudioVariable["scope"])} style={s.select}>
            <option value="project">project</option><option value="scene">scene</option>
          </select>
        </Row>
        <input value={value} onChange={(e) => setValue(e.target.value)} style={s.input} placeholder="Value" />
        <StudioButton tone="dark" onClick={addVariable}>Add variable</StudioButton>
      </section>

      {variables.map((variable) => (
        <VariableRow key={variable.localId} variable={variable} onUpdate={updateVariable} onDelete={deleteVariable} />
      ))}
    </Panel>
  );
}

function VariableRow({ variable, onUpdate, onDelete }: { variable: StudioVariable; onUpdate: (variable: StudioVariable, value: string) => void; onDelete: (variable: StudioVariable) => void }) {
  const [draft, setDraft] = useState(String(variable.value));
  return (
    <section style={s.card}>
      <Row>
        <div><div style={s.name}>{variable.name}</div><div style={s.value}>{variable.scope} · {variable.kind}</div></div>
        <StudioButton tone="tiny" onClick={() => onDelete(variable)}>Delete</StudioButton>
      </Row>
      <Row>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} style={s.input} />
        <StudioButton tone="tiny" onClick={() => onUpdate(variable, draft)}>Save</StudioButton>
      </Row>
    </section>
  );
}

function parseValue(value: string, kind: StudioVariable["kind"]) {
  if (kind === "number") return Number(value) || 0;
  if (kind === "boolean") return value === "true" || value === "1" || value.toLowerCase() === "yes";
  return value;
}

function uid(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(16).slice(2)}`}`;
}

export default StudioVariablesPanel;
