import { studioDb } from "../db";
import type {
  StudioAsset,
  StudioCanvasObject,
  StudioExportFormat,
  StudioExportJob,
  StudioJobStatus,
  StudioProject,
  StudioScene,
} from "../types";
import { addHistory } from "./history";
import { base, now } from "./helpers";
import { touchProject } from "./projects";
import {
  renderSceneSnapshot,
  serializeRenderSnapshot,
  type RenderSceneSnapshot,
} from "./renderer";

/**
 * =============================================================================
 * Eleeveon Studio Local Exports
 * =============================================================================
 *
 * Export utilities for Studio Engine v2.
 *
 * This file is the export ORCHESTRATOR for the local-first Studio engine. It is
 * intentionally shaped to match imports.ts so a project package exported here can
 * be imported back safely through importProjectPackage/importJson.
 *
 * This module knows about the full local Studio architecture:
 * - projects, scenes, artboards, layers and canvas objects.
 * - assets, IDE/code assets, tables, spreadsheets, formulas and charts.
 * - animations, interactions, variables, components, themes and templates.
 * - simulations/games stored on object/runtime metadata.
 * - import/export jobs, plugins, AI revisions and optional history.
 *
 * What this file owns:
 * - Creating and managing export jobs.
 * - Building complete Eleeveon Studio project packages.
 * - Exporting render snapshots as JSON/HTML/SVG preview payloads.
 * - Exporting table/spreadsheet-like objects as CSV.
 * - Exporting assets directly when the requested format matches an asset.
 * - Creating ready-with-warning jobs for heavy formats whose writers are not yet
 *   connected, instead of pretending the format is fully rendered.
 *
 * IMPORTANT
 * - This file does not directly render React DOM/canvas.
 * - Renderer preparation belongs in renderer.ts.
 * - Format-specific writers can later plug in behind these public functions.
 * - Large binary exports should eventually move to workers/background jobs.
 * =============================================================================
 */

export interface CreateExportJobInput {
  projectId: string;
  format: StudioExportFormat;
  sceneId?: string | null;
  artboardId?: string | null;
  assetId?: string | null;
  objectId?: string | null;
  name?: string | null;
  metadata?: Record<string, unknown>;
}

export interface UpdateExportJobInput {
  status?: StudioJobStatus;
  progress?: number;
  outputDataUrl?: string | null;
  outputAssetId?: string | null;
  message?: string | null;
  warnings?: string[];
  errors?: string[];
  metadata?: Record<string, unknown>;
}

export interface ExportProjectPackageOptions {
  includeDeleted?: boolean;
  includeHistory?: boolean;
  includeJobs?: boolean;
  includeAssets?: boolean;
  includeTemplates?: boolean;
  includeRuntimeMetadata?: boolean;
}

export interface ExportSceneOptions {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
  includeHidden?: boolean;
  includeLocked?: boolean;
}

export interface ExportProjectInput {
  projectId: string;
  format: StudioExportFormat;
  sceneId?: string | null;
  artboardId?: string | null;
  assetId?: string | null;
  objectId?: string | null;
  options?: ExportProjectPackageOptions & ExportSceneOptions;
}

export interface ExportValidationResult {
  ok: boolean;
  format: StudioExportFormat;
  errors: string[];
  warnings: string[];
}

export interface StudioProjectExportPackage {
  kind: "eleeveon-studio-project-package";
  version: 1;
  exportedAt: number;
  project: StudioProject;
  scenes: unknown[];
  artboards: unknown[];
  layers: unknown[];
  objects: StudioCanvasObject[];
  assets: unknown[];
  themes: unknown[];
  namedStyles: unknown[];
  masterPages: unknown[];
  components: unknown[];
  timelineTracks: unknown[];
  timelineItems: unknown[];
  interactions: unknown[];
  variables: unknown[];
  keyframes: unknown[];
  animations: unknown[];
  plugins: unknown[];
  aiRevisions: unknown[];
  templates?: unknown[];
  historyEntries?: unknown[];
  importJobs?: unknown[];
  exportJobs?: unknown[];
  metadata?: Record<string, unknown>;
}

const HEAVY_WRITER_FORMATS = new Set<StudioExportFormat>([
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "presentation",
  "video",
  "gif",
  "zip",
  "codePackage",
]);

const ASSET_EXPORT_FORMATS = new Set<StudioExportFormat>(["png", "jpg", "svg", "pdf", "docx", "xlsx", "pptx", "video", "gif"]);

function clampProgress(value = 0) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function isActive(row: { isDeleted?: boolean }, includeDeleted = false) {
  return includeDeleted || !row.isDeleted;
}

function extensionForFormat(format: StudioExportFormat) {
  if (format === "codePackage") return "zip";
  if (format === "presentation") return "html";
  return format;
}

function mimeTypeForFormat(format: StudioExportFormat) {
  switch (format) {
    case "png":
      return "image/png";
    case "jpg":
      return "image/jpeg";
    case "svg":
      return "image/svg+xml";
    case "pdf":
      return "application/pdf";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "pptx":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case "csv":
      return "text/csv";
    case "html":
    case "presentation":
      return "text/html";
    case "json":
      return "application/json";
    case "video":
      return "video/mp4";
    case "gif":
      return "image/gif";
    case "zip":
    case "codePackage":
      return "application/zip";
    default:
      return "application/octet-stream";
  }
}

function dataUrlFromText(value: string, mimeType = "text/plain") {
  return `data:${mimeType};charset=utf-8,${encodeURIComponent(value)}`;
}

function jsonDataUrl(value: unknown) {
  return dataUrlFromText(JSON.stringify(value, null, 2), "application/json");
}

function csvEscape(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function safeFileBaseName(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "eleeveon-studio-export"
  );
}

function unsupportedFormatMessage(format: StudioExportFormat) {
  return `${format.toUpperCase()} export needs a dedicated writer. The export job API is ready, but the format writer is not connected yet.`;
}

function writerPendingWarning(format: StudioExportFormat) {
  return `${format.toUpperCase()} writer is not connected yet. A traceable export job was created so the UI can show this clearly.`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function objectTextForHtml(object: StudioCanvasObject) {
  if (object.text) return object.text;
  if (object.kind === "table") return object.tableData?.caption ?? object.name;
  if (object.kind === "spreadsheet") return object.workbookData?.sheets?.[0]?.name ?? object.name;
  if (object.kind === "chart") return object.chartData?.title ?? object.name;
  return object.name;
}

function sceneSnapshotToHtml(snapshot: RenderSceneSnapshot) {
  const serialized = serializeRenderSnapshot(snapshot);
  const firstArtboard = snapshot.artboards[0];
  const width = firstArtboard?.width ?? snapshot.scene.width;
  const height = firstArtboard?.height ?? snapshot.scene.height;
  const background = firstArtboard?.background ?? snapshot.scene.background ?? "#ffffff";

  const objects = snapshot.objects
    .filter((object) => !object.renderHidden)
    .map((object) => {
      const text = objectTextForHtml(object)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

      return `<div class="studio-object studio-object-${object.kind}" style="left:${object.renderX}px;top:${object.renderY}px;width:${object.renderWidth}px;height:${object.renderHeight}px;transform:rotate(${object.renderRotation}deg) scale(${object.renderScaleX}, ${object.renderScaleY});opacity:${object.renderOpacity};z-index:${object.zIndex};background:${object.fill ?? "transparent"};border:${object.strokeWidth ?? 0}px solid ${object.stroke ?? "transparent"};border-radius:${object.borderRadius ?? object.radius ?? 0}px;font-size:${object.fontSize ?? object.computedTextStyle?.fontSize ?? 16}px;font-family:${object.fontFamily ?? object.computedTextStyle?.fontFamily ?? "system-ui"};font-weight:${object.fontWeight ?? object.computedTextStyle?.fontWeight ?? "400"};text-align:${object.textAlign ?? object.computedTextStyle?.textAlign ?? "left"};">${text}</div>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${snapshot.project.name} - ${snapshot.scene.name}</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f5f5f5; }
    .studio-stage { position: relative; width: ${width}px; height: ${height}px; margin: 24px auto; background: ${background}; overflow: hidden; box-shadow: 0 18px 50px rgba(0,0,0,.16); }
    .studio-object { position: absolute; box-sizing: border-box; overflow: hidden; padding: 8px; white-space: pre-wrap; transform-origin: center; }
    script[type="application/json"] { display: none; }
  </style>
</head>
<body>
  <main class="studio-stage" aria-label="${snapshot.scene.name}">
${objects}
  </main>
  <script id="eleeveon-studio-snapshot" type="application/json">${JSON.stringify(serialized).replace(/</g, "\\u003c")}</script>
</body>
</html>`;
}

function sceneSnapshotToSvg(snapshot: RenderSceneSnapshot) {
  const firstArtboard = snapshot.artboards[0];
  const width = firstArtboard?.width ?? snapshot.scene.width;
  const height = firstArtboard?.height ?? snapshot.scene.height;
  const background = firstArtboard?.background ?? snapshot.scene.background ?? "#ffffff";

  const objects = snapshot.objects
    .filter((object) => !object.renderHidden)
    .map((object) => {
      const text = objectTextForHtml(object)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      const fill = object.fill ?? "transparent";
      const stroke = object.stroke ?? "transparent";
      const strokeWidth = object.strokeWidth ?? 0;
      const radius = object.borderRadius ?? object.radius ?? 0;
      const fontSize = object.fontSize ?? object.computedTextStyle?.fontSize ?? 16;
      const fontFamily = object.fontFamily ?? object.computedTextStyle?.fontFamily ?? "system-ui";
      const transform = `rotate(${object.renderRotation} ${object.renderX + object.renderWidth / 2} ${object.renderY + object.renderHeight / 2}) scale(${object.renderScaleX} ${object.renderScaleY})`;

      return `<g opacity="${object.renderOpacity}" transform="${transform}">
  <rect x="${object.renderX}" y="${object.renderY}" width="${object.renderWidth}" height="${object.renderHeight}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />
  <text x="${object.renderX + 8}" y="${object.renderY + fontSize + 8}" font-size="${fontSize}" font-family="${fontFamily}" fill="${object.stroke ?? "#111111"}">${text}</text>
</g>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="${background}" />
${objects}
</svg>`;
}

function tableDataToCsv(data: NonNullable<StudioCanvasObject["tableData"]>) {
  const rows = data.rows.slice();
  const columns = data.columns.slice();

  return rows
    .map((_, rowIndex) =>
      columns
        .map((_, columnIndex) => {
          const cell = data.cells.find((item) => item.rowIndex === rowIndex && item.columnIndex === columnIndex);
          return csvEscape(cell?.calculatedValue ?? cell?.value ?? cell?.rawValue ?? "");
        })
        .join(",")
    )
    .join("\n");
}

function workbookDataToCsv(data: NonNullable<StudioCanvasObject["workbookData"]>) {
  const activeSheet = data.sheets.find((sheet) => sheet.id === data.activeSheetId) ?? data.sheets[0];
  return activeSheet ? tableDataToCsv(activeSheet.data) : "";
}

async function exportableObject(input: { projectId: string; objectId?: string | null; sceneId?: string | null }) {
  if (input.objectId) {
    const object = await studioDb.canvasObjects.get(input.objectId);
    return object && !object.isDeleted ? object : null;
  }

  if (!input.sceneId) return null;
  const objects = await studioDb.canvasObjects.where("sceneId").equals(input.sceneId).toArray();
  return objects.find((object) => !object.isDeleted && (object.tableData || object.workbookData || object.sheetData)) ?? null;
}

/**
 * Validates that an export request can at least be represented by an export job.
 */
export async function validateExport(input: CreateExportJobInput): Promise<ExportValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const project = await studioDb.projects.get(input.projectId);

  if (!project || project.isDeleted) errors.push("Project was not found.");
  if (HEAVY_WRITER_FORMATS.has(input.format)) warnings.push(writerPendingWarning(input.format));

  return {
    ok: errors.length === 0,
    format: input.format,
    errors,
    warnings,
  };
}

/**
 * Creates a local export job.
 */
export async function createExportJob(input: CreateExportJobInput) {
  const validation = await validateExport(input);
  if (!validation.ok) return null;

  const project = await studioDb.projects.get(input.projectId);
  if (!project || project.isDeleted) return null;

  const job: StudioExportJob = {
    ...base("export"),
    projectId: input.projectId,
    format: input.format,
    status: "queued",
    progress: 0,
    outputDataUrl: null,
    outputAssetId: null,
    message: input.name ?? `Export ${project.name}`,
    warnings: validation.warnings,
    errors: [],
    metadata: {
      sceneId: input.sceneId ?? null,
      artboardId: input.artboardId ?? null,
      assetId: input.assetId ?? null,
      objectId: input.objectId ?? null,
      ...input.metadata,
    },
  };

  await studioDb.exportJobs.put(job);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId ?? null,
    objectId: input.objectId ?? null,
    operation: "export",
    label: `Created ${input.format.toUpperCase()} export job`,
    after: job,
  });

  return job;
}

export async function getExportJob(jobId: string) {
  const job = await studioDb.exportJobs.get(jobId);
  return job && !job.isDeleted ? job : null;
}

export async function listExportJobs(projectId: string, status?: StudioJobStatus, includeDeleted = false) {
  const rows = await studioDb.exportJobs.where("projectId").equals(projectId).toArray();

  return rows
    .filter((job) => isActive(job, includeDeleted))
    .filter((job) => !status || job.status === status)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function updateExportJob(jobId: string, updates: UpdateExportJobInput) {
  const before = await getExportJob(jobId);
  if (!before) return null;

  const next: StudioExportJob = {
    ...before,
    ...updates,
    progress: updates.progress === undefined ? before.progress : clampProgress(updates.progress),
    warnings: updates.warnings ?? before.warnings ?? [],
    errors: updates.errors ?? before.errors ?? [],
    metadata: {
      ...(before.metadata ?? {}),
      ...(updates.metadata ?? {}),
    },
    updatedAt: now(),
  };

  await studioDb.exportJobs.put(next);
  await touchProject(next.projectId);
  return next;
}

export async function startExportJob(jobId: string) {
  return updateExportJob(jobId, {
    status: "running",
    progress: 5,
    message: "Preparing export source",
  });
}

export async function updateExportProgress(jobId: string, progress: number, message?: string | null) {
  return updateExportJob(jobId, {
    status: progress >= 100 ? "ready" : "running",
    progress,
    message: message ?? undefined,
  });
}

export async function finishExportJob(
  jobId: string,
  outputDataUrl: string | null,
  message = "Export ready",
  metadata: Record<string, unknown> = {}
) {
  return updateExportJob(jobId, {
    status: "ready",
    progress: 100,
    outputDataUrl,
    message,
    metadata,
  });
}

export async function failExportJob(jobId: string, error: string, warnings: string[] = []) {
  const before = await getExportJob(jobId);

  return updateExportJob(jobId, {
    status: "failed",
    progress: before?.progress ?? 0,
    message: error,
    errors: [...(before?.errors ?? []), error],
    warnings: [...(before?.warnings ?? []), ...warnings],
  });
}

export async function cancelExportJob(jobId: string) {
  return updateExportJob(jobId, {
    status: "cancelled",
    message: "Export cancelled",
  });
}

export async function retryExportJob(jobId: string) {
  return updateExportJob(jobId, {
    status: "queued",
    progress: 0,
    message: "Export queued for retry",
    errors: [],
  });
}

export async function softDeleteExportJob(jobId: string) {
  const job = await getExportJob(jobId);
  if (!job) return null;

  const next: StudioExportJob = {
    ...job,
    isDeleted: true,
    updatedAt: now(),
  };

  await studioDb.exportJobs.put(next);
  await touchProject(next.projectId);
  return next;
}

export async function deleteExportJobPermanently(jobId: string) {
  const job = await studioDb.exportJobs.get(jobId);
  if (!job) return false;

  await studioDb.exportJobs.delete(jobId);
  await touchProject(job.projectId);
  return true;
}

/**
 * Builds a complete local project JSON package that imports.ts can read back.
 */
export async function buildProjectExportPackage(
  projectId: string,
  options: ExportProjectPackageOptions = {}
): Promise<StudioProjectExportPackage | null> {
  const project = await studioDb.projects.get(projectId);
  if (!project || (!options.includeDeleted && project.isDeleted)) return null;

  const [
    scenes,
    artboards,
    layers,
    objects,
    assets,
    themes,
    namedStyles,
    masterPages,
    components,
    timelineTracks,
    timelineItems,
    interactions,
    variables,
    keyframes,
    animations,
    plugins,
    aiRevisions,
    templates,
    historyEntries,
    importJobs,
    exportJobs,
  ] = await Promise.all([
    studioDb.scenes.where("projectId").equals(projectId).toArray(),
    studioDb.artboards.where("projectId").equals(projectId).toArray(),
    studioDb.layers.where("projectId").equals(projectId).toArray(),
    studioDb.canvasObjects.where("projectId").equals(projectId).toArray(),
    studioDb.assets.where("projectId").equals(projectId).toArray(),
    studioDb.themes.where("projectId").equals(projectId).toArray(),
    studioDb.namedStyles.where("projectId").equals(projectId).toArray(),
    studioDb.masterPages.where("projectId").equals(projectId).toArray(),
    studioDb.components.where("projectId").equals(projectId).toArray(),
    studioDb.timelineTracks.where("projectId").equals(projectId).toArray(),
    studioDb.timelineItems.where("projectId").equals(projectId).toArray(),
    studioDb.interactions.where("projectId").equals(projectId).toArray(),
    studioDb.variables.where("projectId").equals(projectId).toArray(),
    studioDb.keyframes.where("projectId").equals(projectId).toArray(),
    studioDb.animations.where("projectId").equals(projectId).toArray(),
    studioDb.plugins.where("projectId").equals(projectId).toArray(),
    studioDb.aiRevisions.where("projectId").equals(projectId).toArray(),
    studioDb.templates.toArray(),
    studioDb.historyEntries.where("projectId").equals(projectId).toArray(),
    studioDb.importJobs.where("projectId").equals(projectId).toArray(),
    studioDb.exportJobs.where("projectId").equals(projectId).toArray(),
  ]);

  const includeDeleted = Boolean(options.includeDeleted);
  const includeAssets = options.includeAssets ?? true;

  return {
    kind: "eleeveon-studio-project-package",
    version: 1,
    exportedAt: now(),
    project: clone(project),
    scenes: scenes.filter((row) => isActive(row, includeDeleted)).map(clone),
    artboards: artboards.filter((row) => isActive(row, includeDeleted)).map(clone),
    layers: layers.filter((row) => isActive(row, includeDeleted)).map(clone),
    objects: objects.filter((row) => isActive(row, includeDeleted)).map(clone),
    assets: includeAssets ? assets.filter((row) => isActive(row, includeDeleted)).map(clone) : [],
    themes: themes.filter((row) => isActive(row, includeDeleted)).map(clone),
    namedStyles: namedStyles.filter((row) => isActive(row, includeDeleted)).map(clone),
    masterPages: masterPages.filter((row) => isActive(row, includeDeleted)).map(clone),
    components: components.filter((row) => isActive(row, includeDeleted)).map(clone),
    timelineTracks: timelineTracks.filter((row) => isActive(row, includeDeleted)).map(clone),
    timelineItems: timelineItems.filter((row) => isActive(row, includeDeleted)).map(clone),
    interactions: interactions.filter((row) => isActive(row, includeDeleted)).map(clone),
    variables: variables.filter((row) => isActive(row, includeDeleted)).map(clone),
    keyframes: keyframes.filter((row) => isActive(row, includeDeleted)).map(clone),
    animations: animations.filter((row) => isActive(row, includeDeleted)).map(clone),
    plugins: plugins.filter((row) => isActive(row, includeDeleted)).map(clone),
    aiRevisions: aiRevisions.filter((row) => isActive(row, includeDeleted)).map(clone),
    templates: options.includeTemplates ? templates.filter((row) => isActive(row, includeDeleted)).map(clone) : undefined,
    historyEntries: options.includeHistory
      ? historyEntries.filter((row) => isActive(row, includeDeleted)).map(clone)
      : undefined,
    importJobs: options.includeJobs ? importJobs.filter((row) => isActive(row, includeDeleted)).map(clone) : undefined,
    exportJobs: options.includeJobs ? exportJobs.filter((row) => isActive(row, includeDeleted)).map(clone) : undefined,
    metadata: {
      includeDeleted,
      includeHistory: Boolean(options.includeHistory),
      includeJobs: Boolean(options.includeJobs),
      includeAssets,
      includeTemplates: Boolean(options.includeTemplates),
      includeRuntimeMetadata: Boolean(options.includeRuntimeMetadata),
      exportedBy: "eleeveon-studio-local-exports",
    },
  };
}

export async function exportProjectAsJson(projectId: string, options: ExportProjectPackageOptions = {}) {
  const job = await createExportJob({
    projectId,
    format: "json",
    name: "Project package export",
    metadata: options as Record<string, unknown>,
  });
  if (!job) return null;

  await startExportJob(job.localId);

  try {
    const pack = await buildProjectExportPackage(projectId, options);
    if (!pack) return failExportJob(job.localId, "Project could not be exported.");

    return finishExportJob(job.localId, jsonDataUrl(pack), "Project package export ready", {
      packageKind: pack.kind,
      recordCounts: {
        scenes: pack.scenes.length,
        artboards: pack.artboards.length,
        layers: pack.layers.length,
        objects: pack.objects.length,
        assets: pack.assets.length,
      },
    });
  } catch (error) {
    return failExportJob(job.localId, error instanceof Error ? error.message : "Project export failed.");
  }
}

export async function exportSceneSnapshotAsJson(options: ExportSceneOptions) {
  const job = await createExportJob({
    projectId: options.projectId,
    format: "json",
    sceneId: options.sceneId,
    artboardId: options.artboardId,
    name: "Scene snapshot export",
  });
  if (!job) return null;

  await startExportJob(job.localId);

  try {
    const snapshot = await renderSceneSnapshot(options);
    if (!snapshot) return failExportJob(job.localId, "Scene could not be rendered for export.");

    return finishExportJob(job.localId, jsonDataUrl(serializeRenderSnapshot(snapshot)), "Scene snapshot export ready");
  } catch (error) {
    return failExportJob(job.localId, error instanceof Error ? error.message : "Scene export failed.");
  }
}

export async function buildSceneExportSnapshot(options: ExportSceneOptions): Promise<RenderSceneSnapshot | null> {
  const snapshot = await renderSceneSnapshot(options);
  return snapshot ? serializeRenderSnapshot(snapshot) : null;
}

export async function exportSceneAsHtml(options: ExportSceneOptions) {
  const job = await createExportJob({
    projectId: options.projectId,
    format: "html",
    sceneId: options.sceneId,
    artboardId: options.artboardId,
    name: "HTML scene export",
  });
  if (!job) return null;

  await startExportJob(job.localId);

  try {
    const snapshot = await renderSceneSnapshot(options);
    if (!snapshot) return failExportJob(job.localId, "Scene could not be rendered for HTML export.");
    return finishExportJob(job.localId, dataUrlFromText(sceneSnapshotToHtml(snapshot), "text/html"), "HTML scene export ready");
  } catch (error) {
    return failExportJob(job.localId, error instanceof Error ? error.message : "HTML export failed.");
  }
}

export async function exportSceneAsSvg(options: ExportSceneOptions) {
  const job = await createExportJob({
    projectId: options.projectId,
    format: "svg",
    sceneId: options.sceneId,
    artboardId: options.artboardId,
    name: "SVG scene export",
  });
  if (!job) return null;

  await startExportJob(job.localId);

  try {
    const snapshot = await renderSceneSnapshot(options);
    if (!snapshot) return failExportJob(job.localId, "Scene could not be rendered for SVG export.");
    return finishExportJob(job.localId, dataUrlFromText(sceneSnapshotToSvg(snapshot), "image/svg+xml"), "SVG scene export ready");
  } catch (error) {
    return failExportJob(job.localId, error instanceof Error ? error.message : "SVG export failed.");
  }
}

export async function exportObjectAsCsv(input: { projectId: string; objectId?: string | null; sceneId?: string | null }) {
  const job = await createExportJob({
    projectId: input.projectId,
    format: "csv",
    sceneId: input.sceneId,
    objectId: input.objectId,
    name: "CSV export",
  });
  if (!job) return null;

  await startExportJob(job.localId);

  try {
    const object = await exportableObject(input);
    if (!object) return failExportJob(job.localId, "No table or spreadsheet object was found for CSV export.");

    const csv = object.workbookData
      ? workbookDataToCsv(object.workbookData)
      : object.sheetData
        ? tableDataToCsv(object.sheetData)
        : object.tableData
          ? tableDataToCsv(object.tableData)
          : "";

    return finishExportJob(job.localId, dataUrlFromText(csv, "text/csv"), `CSV export ready: ${object.name}`, {
      objectId: object.localId,
      objectKind: object.kind,
    });
  } catch (error) {
    return failExportJob(job.localId, error instanceof Error ? error.message : "CSV export failed.");
  }
}

export async function exportAsset(input: { projectId: string; assetId: string; format?: StudioExportFormat | null }) {
  const asset = await studioDb.assets.get(input.assetId);
  const format = input.format ?? ((asset?.kind === "image" ? "png" : asset?.kind) as StudioExportFormat | undefined) ?? "json";
  const job = await createExportJob({
    projectId: input.projectId,
    format,
    assetId: input.assetId,
    name: "Asset export",
  });
  if (!job) return null;

  await startExportJob(job.localId);

  if (!asset || asset.isDeleted || asset.projectId !== input.projectId) {
    return failExportJob(job.localId, "Asset was not found for export.");
  }

  return finishExportJob(job.localId, asset.dataUrl, `Asset export ready: ${asset.name}`, {
    assetId: asset.localId,
    assetKind: asset.kind,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
  });
}

export async function exportTextData(input: {
  projectId: string;
  text: string;
  format?: StudioExportFormat;
  mimeType?: string;
  name?: string;
}) {
  const job = await createExportJob({
    projectId: input.projectId,
    format: input.format ?? "html",
    name: input.name ?? "Text export",
  });
  if (!job) return null;

  await startExportJob(job.localId);
  return finishExportJob(job.localId, dataUrlFromText(input.text, input.mimeType ?? "text/plain"), "Text export ready");
}

export async function createUnsupportedFormatExport(input: CreateExportJobInput) {
  const job = await createExportJob(input);
  if (!job) return null;

  return failExportJob(job.localId, unsupportedFormatMessage(input.format), [writerPendingWarning(input.format)]);
}

export async function createReadyWithWarningExport(input: CreateExportJobInput) {
  const job = await createExportJob(input);
  if (!job) return null;

  const warning = writerPendingWarning(input.format);
  return updateExportJob(job.localId, {
    status: "ready",
    progress: 100,
    message: warning,
    warnings: [...(job.warnings ?? []), warning],
  });
}

/**
 * Main export dispatcher used by toolbar buttons and export panels.
 */
export async function exportProject(input: ExportProjectInput) {
  switch (input.format) {
    case "json":
      return exportProjectAsJson(input.projectId, input.options ?? {});

    case "html":
      return exportSceneAsHtml({
        projectId: input.projectId,
        sceneId: input.sceneId,
        artboardId: input.artboardId,
        includeHidden: input.options?.includeHidden,
        includeLocked: input.options?.includeLocked,
      });

    case "svg":
      if (input.assetId && ASSET_EXPORT_FORMATS.has(input.format)) {
        return exportAsset({ projectId: input.projectId, assetId: input.assetId, format: input.format });
      }
      return exportSceneAsSvg({
        projectId: input.projectId,
        sceneId: input.sceneId,
        artboardId: input.artboardId,
        includeHidden: input.options?.includeHidden,
        includeLocked: input.options?.includeLocked,
      });

    case "csv":
      return exportObjectAsCsv({
        projectId: input.projectId,
        sceneId: input.sceneId,
        objectId: input.objectId,
      });

    case "png":
    case "jpg":
    case "pdf":
    case "docx":
    case "xlsx":
    case "pptx":
    case "video":
    case "gif":
      if (input.assetId && ASSET_EXPORT_FORMATS.has(input.format)) {
        return exportAsset({ projectId: input.projectId, assetId: input.assetId, format: input.format });
      }

      return createUnsupportedFormatExport({
        projectId: input.projectId,
        format: input.format,
        sceneId: input.sceneId,
        artboardId: input.artboardId,
        assetId: input.assetId,
        objectId: input.objectId,
      });

    case "presentation":
    case "zip":
    case "codePackage":
      return createUnsupportedFormatExport({
        projectId: input.projectId,
        format: input.format,
        sceneId: input.sceneId,
        artboardId: input.artboardId,
        assetId: input.assetId,
        objectId: input.objectId,
      });

    default: {
      const exhaustiveCheck: never = input.format;
      return createUnsupportedFormatExport({
        projectId: input.projectId,
        format: exhaustiveCheck,
        sceneId: input.sceneId,
        artboardId: input.artboardId,
      });
    }
  }
}

export function exportFileName(input: {
  project?: Pick<StudioProject, "name"> | null;
  scene?: Pick<StudioScene, "name"> | null;
  asset?: Pick<StudioAsset, "name"> | null;
  format: StudioExportFormat;
}) {
  const name = [input.project?.name, input.scene?.name, input.asset?.name]
    .filter(Boolean)
    .join("-")
    .trim();

  return `${safeFileBaseName(name || "eleeveon-studio-export")}.${extensionForFormat(input.format)}`;
}

export function exportMimeType(format: StudioExportFormat) {
  return mimeTypeForFormat(format);
}

export async function getExportDownloadInfo(jobId: string) {
  const job = await getExportJob(jobId);
  if (!job || job.status !== "ready" || !job.outputDataUrl) return null;

  const [project, scene, asset] = await Promise.all([
    studioDb.projects.get(job.projectId),
    typeof job.metadata?.sceneId === "string" ? studioDb.scenes.get(job.metadata.sceneId) : Promise.resolve(null),
    typeof job.metadata?.assetId === "string" ? studioDb.assets.get(job.metadata.assetId) : Promise.resolve(null),
  ]);

  return {
    dataUrl: job.outputDataUrl,
    fileName: exportFileName({
      project: project ?? null,
      scene: scene ?? null,
      asset: asset ?? null,
      format: job.format,
    }),
    mimeType: exportMimeType(job.format),
    job,
  };
}

export async function getExportSummary(projectId: string) {
  const jobs = await listExportJobs(projectId, undefined, true);

  return {
    total: jobs.length,
    queued: jobs.filter((job) => job.status === "queued").length,
    running: jobs.filter((job) => job.status === "running").length,
    ready: jobs.filter((job) => job.status === "ready").length,
    failed: jobs.filter((job) => job.status === "failed").length,
    cancelled: jobs.filter((job) => job.status === "cancelled").length,
    deleted: jobs.filter((job) => job.isDeleted).length,
    latest: jobs[0] ?? null,
  };
}
