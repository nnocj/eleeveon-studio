"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type { StudioAsset, StudioCanvasObject, StudioCodeLanguage, StudioIdeAssetData, StudioIdeFile, StudioScene } from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioIdePanelProps {
  projectId: string;
  scene?: StudioScene | null;
  object?: StudioCanvasObject | null;
  onChanged?: () => void;
}

const LANGUAGES: StudioCodeLanguage[] = ["html", "css", "javascript", "typescript", "python", "java", "cpp", "csharp", "sql", "json", "markdown", "text"];

const s: Record<string, CSSProperties> = {
  grid: { display: "grid", gap: 10 },
  card: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 14, background: "#fff", padding: 10, display: "grid", gap: 8 },
  title: { fontSize: 12, fontWeight: 950, color: "#111827" },
  sub: { fontSize: 10, fontWeight: 800, color: "#94a3b8" },
  input: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box" },
  textarea: { width: "100%", minHeight: 96, borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: 8, fontSize: 11, fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace", boxSizing: "border-box" },
  select: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box", background: "#fff" },
  code: { margin: 0, padding: 8, borderRadius: 10, background: "#0f172a", color: "#e2e8f0", overflow: "hidden", whiteSpace: "pre-wrap", fontSize: 10, maxHeight: 140 },
};

export function StudioIdePanel({ projectId, object, onChanged }: StudioIdePanelProps) {
  const [title, setTitle] = useState("Code Lab");
  const [language, setLanguage] = useState<StudioCodeLanguage>("javascript");
  const [fileName, setFileName] = useState("script.js");
  const [code, setCode] = useState("console.log('Hello Eleeveon Studio');");

  const ideAssets = useLiveQuery<StudioAsset[]>(
    async () => (await studioDb.assets.where("projectId").equals(projectId).toArray()).filter((asset) => !asset.isDeleted && asset.kind === "ide"),
    [projectId],
  ) ?? [];

  async function createIdeAsset() {
    const now = Date.now();
    const file: StudioIdeFile = { id: uid("file"), name: fileName.trim() || defaultFileName(language), language, content: code, orderIndex: 0 };
    const ideData: StudioIdeAssetData = {
      mode: "playground",
      runMode: language === "html" ? "browser" : language === "javascript" ? "javascript" : "none",
      title: title.trim() || "Code Lab",
      instructions: "Edit this code lab from the IDE panel.",
      starterFiles: [file],
      activeFileId: file.id,
      allowRun: true,
      allowReset: true,
    };
    const asset: StudioAsset = {
      localId: uid("asset"),
      projectId,
      kind: "ide",
      name: title.trim() || "Code Lab",
      mimeType: "application/x-eleeveon-ide",
      sizeBytes: code.length,
      dataUrl: "",
      ideData,
      createdAt: now,
      updatedAt: now,
    };
    await studioDb.assets.add(asset);
    if (object?.localId) await studioDb.canvasObjects.update(object.localId, { assetId: asset.localId, kind: "ide", updatedAt: now });
    onChanged?.();
  }

  async function attachAsset(assetId: string) {
    if (!object?.localId) return;
    await studioDb.canvasObjects.update(object.localId, { kind: "ide", assetId, updatedAt: Date.now() });
    onChanged?.();
  }

  async function runPreview(asset: StudioAsset) {
    if (!asset.ideData) return;
    await studioDb.assets.update(asset.localId, {
      ideData: {
        ...asset.ideData,
        runtime: {
          status: "success",
          lastRunAt: Date.now(),
          consoleEntries: [{ id: uid("log"), level: "result", message: "Preview run completed locally.", createdAt: Date.now() }],
          previewHtml: buildPreview(asset.ideData.starterFiles),
        },
      },
      updatedAt: Date.now(),
    });
  }

  return (
    <Panel title="IDE / Code Lab" subtitle={object?.kind === "ide" ? "Selected IDE object" : "Create or attach IDE assets"} bodyStyle={s.grid}>
      <section style={s.card}>
        <div style={s.title}>Create IDE asset</div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} style={s.input} />
        <Row>
          <select value={language} onChange={(e) => { const next = e.target.value as StudioCodeLanguage; setLanguage(next); setFileName(defaultFileName(next)); }} style={s.select}>
            {LANGUAGES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <input value={fileName} onChange={(e) => setFileName(e.target.value)} style={s.input} />
        </Row>
        <textarea value={code} onChange={(e) => setCode(e.target.value)} style={s.textarea} />
        <StudioButton tone="dark" onClick={createIdeAsset}>Create and attach</StudioButton>
      </section>

      <section style={s.card}>
        <div style={s.title}>IDE assets</div>
        {ideAssets.length ? ideAssets.map((asset) => (
          <div key={asset.localId} style={s.card}>
            <Row><strong style={{ fontSize: 11 }}>{asset.name}</strong><span style={s.sub}>{asset.ideData?.runMode ?? "ide"}</span></Row>
            <pre style={s.code}>{asset.ideData?.starterFiles[0]?.content ?? "No starter file"}</pre>
            <Row>
              <StudioButton tone="tiny" onClick={() => attachAsset(asset.localId)} disabled={!object}>Attach</StudioButton>
              <StudioButton tone="tiny" onClick={() => runPreview(asset)}>Run preview</StudioButton>
            </Row>
          </div>
        )) : <div style={s.sub}>No IDE assets yet.</div>}
      </section>
    </Panel>
  );
}

function buildPreview(files: StudioIdeFile[]) {
  const html = files.find((file) => file.language === "html")?.content ?? "<main id='app'></main>";
  const css = files.find((file) => file.language === "css")?.content;
  const js = files.find((file) => file.language === "javascript")?.content;
  return `<!doctype html><html><head>${css ? `<style>${css}</style>` : ""}</head><body>${html}${js ? `<script>${js}</script>` : ""}</body></html>`;
}

function defaultFileName(language: StudioCodeLanguage) {
  if (language === "html") return "index.html";
  if (language === "css") return "style.css";
  if (language === "python") return "main.py";
  if (language === "typescript") return "main.ts";
  if (language === "json") return "data.json";
  if (language === "markdown") return "README.md";
  return "script.js";
}

function uid(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(16).slice(2)}`}`;
}

export default StudioIdePanel;
