"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type {
  StudioExportFormat,
  StudioExportJob,
  StudioImportFormat,
  StudioImportJob,
  StudioProject,
  StudioScene,
} from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioImportExportPanelProps {
  project: StudioProject;
  scene?: StudioScene | null;
}

const EXPORT_FORMATS: StudioExportFormat[] = [
  "png", "jpg", "pdf", "docx", "xlsx", "pptx", "csv", "html", "video", "gif", "json", "svg", "zip", "codePackage",
];

const IMPORT_FORMATS: StudioImportFormat[] = [
  "docx", "xlsx", "pptx", "pdf", "csv", "svg", "html", "json", "codePackage",
];

const s: Record<string, CSSProperties> = {
  grid: { display: "grid", gap: 10 },
  card: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 14, background: "#fff", padding: 10, display: "grid", gap: 8 },
  title: { fontSize: 12, fontWeight: 950, color: "#111827" },
  sub: { fontSize: 10, fontWeight: 800, color: "#94a3b8", lineHeight: 1.35 },
  input: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box" },
  select: { width: "100%", borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 10, padding: "7px 8px", fontSize: 11, boxSizing: "border-box", background: "#fff" },
  job: { borderWidth: 1, borderStyle: "solid", borderColor: "#e5e7eb", borderRadius: 12, padding: 8, background: "#f8fafc" },
  badge: { borderRadius: 999, padding: "3px 7px", background: "#e5e7eb", color: "#475569", fontSize: 9, fontWeight: 950 },
  progress: { height: 6, borderRadius: 999, background: "#e5e7eb", overflow: "hidden" },
  bar: { height: "100%", background: "#f59e0b" },
};

export function StudioImportExportPanel({ project, scene }: StudioImportExportPanelProps) {
  const [exportFormat, setExportFormat] = useState<StudioExportFormat>(
    project.kind === "spreadsheet" ? "xlsx" : project.kind === "presentation" ? "pptx" : "pdf",
  );
  const [importFormat, setImportFormat] = useState<StudioImportFormat>("json");
  const [sourceName, setSourceName] = useState("");

  const exportJobs = useLiveQuery<StudioExportJob[]>(
    async () => (await studioDb.exportJobs.where("projectId").equals(project.localId).toArray()).filter((j) => !j.isDeleted).sort((a, b) => b.updatedAt - a.updatedAt),
    [project.localId],
  ) ?? [];

  const importJobs = useLiveQuery<StudioImportJob[]>(
    async () => (await studioDb.importJobs.where("projectId").equals(project.localId).toArray()).filter((j) => !j.isDeleted).sort((a, b) => b.updatedAt - a.updatedAt),
    [project.localId],
  ) ?? [];

  async function queueExport() {
    const now = Date.now();
    await studioDb.exportJobs.add({
      localId: uid("export"),
      projectId: project.localId,
      format: exportFormat,
      status: "queued",
      progress: 0,
      message: `Queued ${exportFormat.toUpperCase()} export`,
      metadata: { sceneId: scene?.localId ?? null },
      createdAt: now,
      updatedAt: now,
    });
  }

  async function queueImport() {
    const now = Date.now();
    await studioDb.importJobs.add({
      localId: uid("import"),
      projectId: project.localId,
      sourceFormat: importFormat,
      targetKind: project.kind,
      status: "queued",
      progress: 0,
      message: sourceName.trim() || `Queued ${importFormat.toUpperCase()} import`,
      metadata: { sceneId: scene?.localId ?? null },
      createdAt: now,
      updatedAt: now,
    });
    setSourceName("");
  }

  async function updateJob(job: StudioExportJob | StudioImportJob, table: "export" | "import", status: "ready" | "cancelled") {
    const target = table === "export" ? studioDb.exportJobs : studioDb.importJobs;
    await target.update(job.localId, { status, progress: status === "ready" ? 100 : job.progress, message: status === "ready" ? "Ready" : "Cancelled", updatedAt: Date.now() });
  }

  return (
    <Panel title="Import / Export" subtitle={`${exportJobs.length} exports · ${importJobs.length} imports`} bodyStyle={s.grid}>
      <section style={s.card}>
        <div style={s.title}>Export</div>
        <select value={exportFormat} onChange={(e) => setExportFormat(e.target.value as StudioExportFormat)} style={s.select}>
          {EXPORT_FORMATS.map((format) => <option key={format} value={format}>{format}</option>)}
        </select>
        <StudioButton tone="dark" onClick={queueExport}>Queue export</StudioButton>
      </section>

      <section style={s.card}>
        <div style={s.title}>Import</div>
        <select value={importFormat} onChange={(e) => setImportFormat(e.target.value as StudioImportFormat)} style={s.select}>
          {IMPORT_FORMATS.map((format) => <option key={format} value={format}>{format}</option>)}
        </select>
        <input value={sourceName} onChange={(e) => setSourceName(e.target.value)} style={s.input} placeholder="Import note/source name" />
        <StudioButton tone="dark" onClick={queueImport}>Queue import</StudioButton>
      </section>

      <JobList title="Exports" jobs={exportJobs} table="export" onUpdate={updateJob} />
      <JobList title="Imports" jobs={importJobs} table="import" onUpdate={updateJob} />
    </Panel>
  );
}

function JobList({ title, jobs, table, onUpdate }: { title: string; jobs: Array<StudioExportJob | StudioImportJob>; table: "export" | "import"; onUpdate: (job: StudioExportJob | StudioImportJob, table: "export" | "import", status: "ready" | "cancelled") => void }) {
  return (
    <section style={s.card}>
      <div style={s.title}>{title}</div>
      {jobs.length ? jobs.slice(0, 8).map((job) => {
        const label = "format" in job ? job.format : job.sourceFormat;
        return (
          <div key={job.localId} style={s.job}>
            <Row><strong style={{ fontSize: 11 }}>{String(label).toUpperCase()}</strong><span style={s.badge}>{job.status}</span></Row>
            <div style={s.sub}>{job.message ?? "No message"}</div>
            <div style={s.progress}><div style={{ ...s.bar, width: `${job.progress ?? 0}%` }} /></div>
            <Row style={{ marginTop: 7 }}>
              <StudioButton tone="tiny" onClick={() => onUpdate(job, table, "ready")}>Ready</StudioButton>
              <StudioButton tone="tiny" onClick={() => onUpdate(job, table, "cancelled")}>Cancel</StudioButton>
            </Row>
          </div>
        );
      }) : <div style={s.sub}>No jobs yet.</div>}
    </section>
  );
}

function uid(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(16).slice(2)}`}`;
}

export default StudioImportExportPanel;
