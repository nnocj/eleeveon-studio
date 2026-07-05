"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type { StudioCanvasObject, StudioComponentDefinition } from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioComponentsPanelProps {
  projectId: string;
  selectedObject?: StudioCanvasObject | null;
  onChanged?: () => void;
}

const s: Record<string, CSSProperties> = {
  grid: { display: "grid", gap: 10 },
  card: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 14, background: "#ffffff", padding: 10, display: "grid", gap: 8 },
  title: { fontSize: 12, fontWeight: 950, color: "#111827" },
  sub: { fontSize: 10, fontWeight: 800, color: "#94a3b8" },
  input: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box" },
};

export function StudioComponentsPanel({ projectId, selectedObject, onChanged }: StudioComponentsPanelProps) {
  const [name, setName] = useState("Component");
  const [propName, setPropName] = useState("label");

  const components = useLiveQuery<StudioComponentDefinition[]>(
    async () => {
      const rows = await studioDb.components.where("projectId").equals(projectId).toArray();
      return rows.filter((component) => !component.isDeleted).sort((a, b) => b.updatedAt - a.updatedAt);
    },
    [projectId],
  ) ?? [];

  async function createComponent() {
    if (!selectedObject) return;
    const now = Date.now();
    const component: StudioComponentDefinition = {
      localId: uid("component"),
      projectId,
      name: name.trim() || selectedObject.name || "Component",
      sourceObjectId: selectedObject.localId,
      description: `Created from ${selectedObject.kind}`,
      objectSnapshot: selectedObject,
      props: propName.trim()
        ? [{ name: propName.trim(), kind: "text", defaultValue: selectedObject.text ?? selectedObject.name }]
        : [],
      tags: [selectedObject.kind],
      createdAt: now,
      updatedAt: now,
    };
    await studioDb.components.add(component);
    await studioDb.canvasObjects.update(selectedObject.localId, {
      kind: "component",
      componentId: component.localId,
      updatedAt: now,
    });
    onChanged?.();
  }

  async function attach(component: StudioComponentDefinition) {
    if (!selectedObject) return;
    await studioDb.canvasObjects.update(selectedObject.localId, {
      kind: "component",
      componentId: component.localId,
      componentInstanceId: selectedObject.localId,
      updatedAt: Date.now(),
    });
    onChanged?.();
  }

  async function remove(component: StudioComponentDefinition) {
    await studioDb.components.update(component.localId, { isDeleted: true, updatedAt: Date.now() });
  }

  return (
    <Panel title="Components" subtitle={`${components.length} reusable definitions`} bodyStyle={s.grid}>
      <section style={s.card}>
        <div style={s.title}>Create from selected object</div>
        <div style={s.sub}>{selectedObject ? `${selectedObject.kind}: ${selectedObject.name}` : "Select an object first."}</div>
        <input value={name} onChange={(e) => setName(e.target.value)} style={s.input} placeholder="Component name" />
        <input value={propName} onChange={(e) => setPropName(e.target.value)} style={s.input} placeholder="First prop name" />
        <StudioButton tone="dark" onClick={createComponent} disabled={!selectedObject}>Create component</StudioButton>
      </section>

      {components.map((component) => (
        <section key={component.localId} style={s.card}>
          <Row>
            <div>
              <div style={s.title}>{component.name}</div>
              <div style={s.sub}>{component.props?.length ?? 0} props · {component.tags?.join(", ") || "no tags"}</div>
            </div>
            <StudioButton tone="tiny" onClick={() => remove(component)}>Delete</StudioButton>
          </Row>
          <Row>
            <StudioButton tone="tiny" onClick={() => attach(component)} disabled={!selectedObject}>Attach</StudioButton>
            <span style={s.sub}>{component.sourceObjectId ? "source linked" : "snapshot only"}</span>
          </Row>
        </section>
      ))}
    </Panel>
  );
}

function uid(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(16).slice(2)}`}`;
}

export default StudioComponentsPanel;
