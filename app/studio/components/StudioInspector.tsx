"use client";

import type { CSSProperties } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  bringObjectToFront,
  duplicateObject,
  rotateObject,
  sendObjectToBack,
  setObjectHidden,
  setObjectLayer,
  setObjectLocked,
  softDeleteObject,
  updateArtboard,
  updateObject,
  updateObjectStyle,
  updateObjectText,
  updateScene,
} from "../../../lib/studio/local";
import type { StudioArtboard, StudioCanvasObject, StudioLayer, StudioProject, StudioScene } from "../../../lib/studio/types";
import { Panel, Row, StudioButton, NumberField, TextField, SelectField, TwoColumnFields, SmallText } from "./panels/StudioPanels";

export interface StudioInspectorProps {
  project?: StudioProject;
  scene: StudioScene;
  artboard?: StudioArtboard | null;
  layer?: StudioLayer | null;
  object: StudioCanvasObject | null;
  onObjectDeleted?: () => void;
  onChanged?: () => void | Promise<void>;
}

type InspectorTab = "object" | "style" | "text" | "data" | "scene";

const s: Record<string, CSSProperties> = { grid: { display: "grid", gap: 10 }, tabs: { display: "flex", gap: 6, overflowX: "auto" }, input: { width: "100%", boxSizing: "border-box", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 9px", fontSize: 12 }, color: { width: "100%", height: 34, borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: 3, background: "#fff" }, card: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 14, padding: 10, background: "#fff", display: "grid", gap: 8 }, label: { fontSize: 10, color: "#64748b", fontWeight: 900, textTransform: "uppercase" } };

export function StudioInspector({ scene, artboard, layer, object, onObjectDeleted, onChanged }: StudioInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>(object ? "object" : "scene");
  const [name, setName] = useState(object?.name ?? artboard?.name ?? scene.name);
  const [text, setText] = useState(object?.text ?? "");

  useEffect(() => { setName(object?.name ?? artboard?.name ?? scene.name); setText(object?.text ?? ""); setTab(object ? "object" : "scene"); }, [object?.localId, artboard?.localId, scene.localId, object?.text, object?.name, artboard?.name, scene.name]);

  async function changed() { await onChanged?.(); }
  async function patchObject(updates: Partial<StudioCanvasObject>) { if (!object) return; await updateObject(object.localId, updates); await changed(); }
  async function patchStyle(updates: Partial<StudioCanvasObject>) { if (!object) return; await updateObjectStyle(object.localId, updates); await changed(); }
  async function saveName() { if (object) await patchObject({ name }); else if (artboard) { await updateArtboard(artboard.localId, { name }); await changed(); } else { await updateScene(scene.localId, { name }); await changed(); } }
  async function saveText() { if (!object) return; await updateObjectText(object.localId, text); await changed(); }
  async function deleteObject() { if (!object) return; await softDeleteObject(object.localId); onObjectDeleted?.(); await changed(); }

  const kindGroup = useMemo(() => getKindGroup(object?.kind), [object?.kind]);

  if (!object) {
    return <Panel title="Inspector" subtitle="Scene / artboard context" bodyStyle={s.grid}>
      <section style={s.card}><TextField label="Name" value={name} onChange={setName} /><StudioButton tone="dark" onClick={saveName}>Save name</StudioButton></section>
      <section style={s.card}><div style={s.label}>Scene</div><TwoColumnFields><NumberField label="Width" value={scene.width} onChange={(v) => updateScene(scene.localId, { width: v }).then(changed)} /><NumberField label="Height" value={scene.height} onChange={(v) => updateScene(scene.localId, { height: v }).then(changed)} /></TwoColumnFields></section>
      {artboard ? <section style={s.card}><div style={s.label}>Active artboard</div><TwoColumnFields><NumberField label="Width" value={artboard.width} onChange={(v) => updateArtboard(artboard.localId, { width: v }).then(changed)} /><NumberField label="Height" value={artboard.height} onChange={(v) => updateArtboard(artboard.localId, { height: v }).then(changed)} /></TwoColumnFields></section> : null}
    </Panel>;
  }

  return <Panel title="Inspector" subtitle={`${object.kind} · ${kindGroup}`} bodyStyle={s.grid}>
    <div style={s.tabs}>{(["object", "style", "text", "data", "scene"] as InspectorTab[]).map((item) => <StudioButton key={item} tone={tab === item ? "dark" : "mini"} onClick={() => setTab(item)}>{item}</StudioButton>)}</div>

    {tab === "object" ? <section style={s.card}>
      <TextField label="Name" value={name} onChange={setName} /><StudioButton tone="dark" onClick={saveName}>Save name</StudioButton>
      <TwoColumnFields><NumberField label="X" value={object.x} onChange={(v) => patchObject({ x: v })} /><NumberField label="Y" value={object.y} onChange={(v) => patchObject({ y: v })} /><NumberField label="Width" value={object.width} onChange={(v) => patchObject({ width: v })} /><NumberField label="Height" value={object.height} onChange={(v) => patchObject({ height: v })} /><NumberField label="Rotation" value={object.rotation ?? 0} onChange={(v) => rotateObject(object.localId, v).then(changed)} /><NumberField label="Opacity" value={Math.round((object.opacity ?? 1) * 100)} min={0} max={100} onChange={(v) => patchObject({ opacity: v / 100 })} /></TwoColumnFields>
      <Row><StudioButton tone="tiny" onClick={() => setObjectLocked(object.localId, !object.locked).then(changed)}>{object.locked ? "Unlock" : "Lock"}</StudioButton><StudioButton tone="tiny" onClick={() => setObjectHidden(object.localId, !object.hidden).then(changed)}>{object.hidden ? "Show" : "Hide"}</StudioButton><StudioButton tone="tiny" onClick={() => duplicateObject(object.localId).then((copy) => { void changed(); return copy; })}>Duplicate</StudioButton></Row>
      <Row><StudioButton tone="tiny" onClick={() => bringObjectToFront(object.localId).then(changed)}>Front</StudioButton><StudioButton tone="tiny" onClick={() => sendObjectToBack(object.localId).then(changed)}>Back</StudioButton><StudioButton tone="tiny" onClick={deleteObject}>Delete</StudioButton></Row>
      {layer ? <SmallText>Layer: {layer.name}</SmallText> : null}
    </section> : null}

    {tab === "style" ? <section style={s.card}>
      <TwoColumnFields><ColorField label="Fill" value={object.fill ?? "#ffffff"} onChange={(fill) => patchStyle({ fill })} /><ColorField label="Stroke" value={object.stroke ?? "#111827"} onChange={(stroke) => patchStyle({ stroke })} /><NumberField label="Stroke" value={object.strokeWidth ?? 0} onChange={(v) => patchStyle({ strokeWidth: v })} /><NumberField label="Radius" value={object.borderRadius ?? object.radius ?? 0} onChange={(v) => patchStyle({ borderRadius: v, radius: v })} /></TwoColumnFields>
      <SelectField label="Blend" value={(object.blendMode ?? "normal") as string} onChange={(v) => patchStyle({ blendMode: v as StudioCanvasObject["blendMode"] })} options={["normal", "multiply", "screen", "overlay", "darken", "lighten", "colorDodge", "colorBurn", "difference", "exclusion"].map((v) => ({ value: v, label: v }))} />
    </section> : null}

    {tab === "text" ? <section style={s.card}>
      <textarea value={text} onChange={(e) => setText(e.currentTarget.value)} style={{ ...s.input, minHeight: 100, resize: "vertical" }} />
      <StudioButton tone="dark" onClick={saveText}>Save text</StudioButton>
      <TwoColumnFields><NumberField label="Font size" value={object.fontSize ?? object.textStyle?.fontSize ?? 16} onChange={(v) => patchStyle({ fontSize: v, textStyle: { ...object.textStyle, fontSize: v } })} /><SelectField label="Align" value={(object.textAlign ?? "left") as string} onChange={(v) => patchStyle({ textAlign: v as StudioCanvasObject["textAlign"] })} options={["left", "center", "right", "justify"].map((v) => ({ value: v, label: v }))} /></TwoColumnFields>
    </section> : null}

    {tab === "data" ? <section style={s.card}><div style={s.label}>Kind-specific data</div><SmallText>{dataSummary(object)}</SmallText><Row><StudioButton tone="tiny" onClick={() => patchObject({ layerId: null })}>Clear layer</StudioButton>{layer ? <StudioButton tone="tiny" onClick={() => setObjectLayer(object.localId, layer.localId).then(changed)}>Move to selected layer</StudioButton> : null}</Row></section> : null}
    {tab === "scene" ? <section style={s.card}><SmallText>Scene: {scene.name}</SmallText><SmallText>Artboard: {artboard?.name ?? "none"}</SmallText><SmallText>Object ID: {object.localId}</SmallText></section> : null}
  </Panel>;
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 800, color: "#64748b" }}>{label}<input type="color" value={cssColor(value)} onChange={(e) => onChange(e.currentTarget.value)} style={s.color} /></label>; }
function cssColor(value: string) { return /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff"; }
function getKindGroup(kind?: string) { if (!kind) return "none"; if (["text", "richText", "heading", "paragraph", "list", "quote"].includes(kind)) return "text"; if (["table", "spreadsheet", "chart", "pivotTable"].includes(kind)) return "data"; if (["ide", "console", "browserPreview"].includes(kind)) return "ide"; if (["entity", "particle", "physicsBody", "sensor", "controller"].includes(kind)) return "game"; return "object"; }
function dataSummary(object: StudioCanvasObject) { if (object.tableData) return `${object.tableData.rows.length} rows · ${object.tableData.columns.length} columns`; if (object.chartData) return `${object.chartData.chartKind} chart · ${object.chartData.series?.length ?? 0} series`; if (object.assetId) return `Asset: ${object.assetId}`; if (object.gameData) return `Game entity: ${object.gameData.entityType ?? object.kind}`; return "No advanced data attached."; }

export default StudioInspector;
