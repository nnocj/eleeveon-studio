import { studioDb } from "../db";
import type {
  StudioAsset,
  StudioAssetKind,
  StudioCanvasObject,
  StudioCodeLanguage,
  StudioIdeMode,
  StudioIdeRunMode,
  StudioIdeTest,
  StudioImportFormat,
  StudioImportJob,
  StudioJobStatus,
  StudioProjectKind,
  StudioTableCell,
  StudioTableColumn,
  StudioTableData,
  StudioTableRow,
  StudioWorkbookData,
} from "../types";
import { addHistory } from "./history";
import { base, cellRef, id, now } from "./helpers";
import { touchProject } from "./projects";
import { createTableObject } from "./tables";
import { createSpreadsheetObject } from "./spreadsheet";
import { createIdeAsset } from "./ide";
import {
  createProjectFromTemplate,
  createTemplate,
  importTemplateJson,
  type StudioProjectTemplateSnapshot,
} from "./templates";
import type { StudioProjectExportPackage } from "./exports";

/**
 * =============================================================================
 * Eleeveon Studio Local Imports
 * =============================================================================
 *
 * Import utilities for Studio Engine v2.
 *
 * This file is the import ORCHESTRATOR for the local-first Studio engine.
 * It should understand the full Studio architecture, but it should not become
 * a giant DOCX/PPTX/PDF/XLSX parser.
 *
 * This module now knows about the systems we added across the local engine:
 * - projects, scenes, artboards, layers and canvas objects.
 * - assets, IDE/code packages, tables, spreadsheets and formulas.
 * - charts, animations, interactions, variables, components and templates.
 * - simulations and games through object/game/runtime metadata.
 * - complete project packages exported from exports.ts.
 *
 * What this file owns:
 * - Creating and managing import jobs.
 * - Detecting file/package type from filename, MIME type, data URL and JSON shape.
 * - Importing normal assets: image, audio, video, SVG, fonts, documents and 3D.
 * - Importing CSV/JSON into table or spreadsheet objects.
 * - Importing code files and code packages into IDE assets.
 * - Importing exported Studio project packages as real new local projects.
 * - Importing exported Studio template packages into the template library.
 * - Storing heavy Office/PDF/ZIP files as traceable assets until parser plugins
 *   are connected.
 *
 * IMPORTANT
 * - Use this file from UI import panels instead of calling low-level asset/table
 *   functions directly.
 * - Format-specific parsers can later plug in behind these public functions.
 * - A heavy format without a parser should be marked ready-with-warnings, not
 *   failed, because the file was still successfully imported as an asset.
 * - This file intentionally writes importData metadata so future sync/export
 *   systems can understand where an object or asset came from.
 * =============================================================================
 */

export interface CreateImportJobInput {
  projectId: string;
  assetId?: string | null;
  sourceFormat: StudioImportFormat | StudioAssetKind;
  targetKind?: StudioProjectKind | StudioCanvasObject["kind"] | null;
  sourceName?: string;
  message?: string | null;
  metadata?: Record<string, unknown>;
}

export interface ImportAssetInput {
  projectId: string;
  name: string;
  dataUrl: string;
  mimeType?: string;
  sizeBytes?: number;
  kind?: StudioAssetKind;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  metadata?: Record<string, unknown>;
}

export interface ImportTextInput {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
  layerId?: string | null;
  name: string;
  text: string;
  mimeType?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface ImportCsvInput extends ImportTextInput {
  delimiter?: string;
  as?: "asset" | "table" | "spreadsheet";
}

export interface ImportJsonInput {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
  layerId?: string | null;
  name: string;
  json: unknown;
  as?: "asset" | "table" | "spreadsheet" | "projectPackage" | "templatePackage" | "auto";
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface ImportIdeProjectInput {
  projectId: string;
  name: string;
  files: Array<{
    name: string;
    content: string;
    language?: StudioCodeLanguage;
    readonly?: boolean;
    hidden?: boolean;
  }>;
  instructions?: string | null;
  tests?: StudioIdeTest[];
  mode?: StudioIdeMode;
  runMode?: StudioIdeRunMode;
  metadata?: Record<string, unknown>;
}

export interface ImportProjectPackageInput {
  projectId: string;
  name: string;
  packageData: StudioProjectExportPackage;
  createAsTemplateFirst?: boolean;
  openFirstScene?: boolean;
}

export interface ImportTemplatePackageInput {
  projectId: string;
  name: string;
  payload: unknown;
  instantiate?: boolean;
}

export interface ImportCodeFilesInput {
  projectId: string;
  name: string;
  files: Array<{
    name: string;
    text: string;
    language?: StudioCodeLanguage;
  }>;
  sceneId?: string | null;
  artboardId?: string | null;
  layerId?: string | null;
  placeObject?: boolean;
  x?: number;
  y?: number;
}

export interface StudioImportFileLike {
  name: string;
  type?: string;
  size?: number;
  text?: () => Promise<string>;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  slice?: Blob["slice"];
  stream?: Blob["stream"];
}

export interface StartImportInput {
  projectId: string;
  name: string;
  dataUrl: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  sceneId?: string | null;
  artboardId?: string | null;
  layerId?: string | null;
  as?: "asset" | "table" | "spreadsheet" | "projectPackage" | "templatePackage" | "auto";
}

export interface ImportValidationResult {
  ok: boolean;
  format: StudioImportFormat | StudioAssetKind | "templatePackage" | "projectPackage" | "unknown";
  errors: string[];
  warnings: string[];
}

const EXTENSION_TO_FORMAT: Record<string, StudioImportFormat | StudioAssetKind> = {
  docx: "docx",
  xlsx: "xlsx",
  pptx: "pptx",
  pdf: "pdf",
  csv: "csv",
  svg: "svg",
  html: "html",
  htm: "html",
  json: "json",
  zip: "codePackage",
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  gif: "image",
  bmp: "image",
  avif: "image",
  ico: "icon",
  mp4: "video",
  webm: "video",
  mov: "video",
  m4v: "video",
  mp3: "audio",
  wav: "audio",
  ogg: "audio",
  m4a: "audio",
  ttf: "font",
  otf: "font",
  woff: "font",
  woff2: "font",
  md: "document",
  markdown: "document",
  txt: "document",
  js: "ide",
  jsx: "ide",
  ts: "ide",
  tsx: "ide",
  css: "ide",
  py: "ide",
  java: "ide",
  cpp: "ide",
  c: "ide",
  cs: "ide",
  sql: "ide",
  xml: "document",
  gltf: "model3d",
  glb: "model3d",
  obj: "model3d",
};

const EXTENSION_TO_LANGUAGE: Record<string, StudioCodeLanguage> = {
  html: "html",
  htm: "html",
  css: "css",
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  java: "java",
  cpp: "cpp",
  c: "cpp",
  cs: "csharp",
  sql: "sql",
  json: "json",
  md: "markdown",
  markdown: "markdown",
  txt: "text",
};

const MIME_TO_FORMAT: Record<string, StudioImportFormat | StudioAssetKind> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/pdf": "pdf",
  "text/csv": "csv",
  "image/svg+xml": "svg",
  "text/html": "html",
  "application/json": "json",
  "application/zip": "codePackage",
  "application/x-zip-compressed": "codePackage",
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
  "image/gif": "image",
  "image/avif": "image",
  "video/mp4": "video",
  "video/webm": "video",
  "audio/mpeg": "audio",
  "audio/wav": "audio",
  "audio/ogg": "audio",
  "font/ttf": "font",
  "font/otf": "font",
  "font/woff": "font",
  "font/woff2": "font",
};

const HEAVY_FORMATS = new Set(["docx", "xlsx", "pptx", "pdf", "codePackage"]);

function extensionFromName(name: string) {
  const clean = name.split("?")[0].split("#")[0];
  const parts = clean.split(".");
  return parts.length > 1 ? parts.pop()?.toLowerCase() ?? "" : "";
}

function languageFromName(name: string): StudioCodeLanguage {
  return EXTENSION_TO_LANGUAGE[extensionFromName(name)] ?? "text";
}

function mimeFromDataUrl(dataUrl: string) {
  return dataUrl.match(/^data:([^;,]+)[;,]/i)?.[1]?.toLowerCase() ?? "application/octet-stream";
}

function dataUrlPayload(dataUrl: string) {
  const commaIndex = dataUrl.indexOf(",");
  return commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
}

function dataUrlIsBase64(dataUrl: string) {
  return /^data:[^,]*;base64,/i.test(dataUrl);
}

export function dataUrlToText(dataUrl: string) {
  const payload = dataUrlPayload(dataUrl);

  if (dataUrlIsBase64(dataUrl) && typeof atob === "function") {
    try {
      return decodeURIComponent(
        Array.from(atob(payload))
          .map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`)
          .join("")
      );
    } catch {
      return atob(payload);
    }
  }

  try {
    return decodeURIComponent(payload);
  } catch {
    return payload;
  }
}

function guessMimeType(name: string, dataUrl?: string | null) {
  if (dataUrl?.startsWith("data:")) return mimeFromDataUrl(dataUrl);

  switch (extensionFromName(name)) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "svg":
      return "image/svg+xml";
    case "mp4":
      return "video/mp4";
    case "mp3":
      return "audio/mpeg";
    case "csv":
      return "text/csv";
    case "html":
    case "htm":
      return "text/html";
    case "json":
      return "application/json";
    case "pdf":
      return "application/pdf";
    case "md":
    case "markdown":
      return "text/markdown";
    default:
      return "application/octet-stream";
  }
}

function assetKindFromFormat(
  format: StudioImportFormat | StudioAssetKind | "projectPackage" | "templatePackage" | "unknown"
): StudioAssetKind {
  if (format === "unknown" || format === "projectPackage" || format === "templatePackage") return "other";
  if (["docx", "xlsx", "pptx", "pdf", "csv", "svg", "html", "json", "codePackage"].includes(format)) {
    return format as StudioAssetKind;
  }
  return format as StudioAssetKind;
}

function importFormatForData(
  format: StudioImportFormat | StudioAssetKind | "projectPackage" | "templatePackage" | "unknown"
): StudioImportFormat {
  if (["docx", "xlsx", "pptx", "pdf", "csv", "svg", "html", "json", "codePackage"].includes(format)) {
    return format as StudioImportFormat;
  }
  return "json";
}

function dataUrlFromText(text: string, mimeType = "text/plain") {
  if (typeof btoa === "function") {
    return `data:${mimeType};base64,${btoa(unescape(encodeURIComponent(text)))}`;
  }

  return `data:${mimeType};charset=utf-8,${encodeURIComponent(text)}`;
}

function parseCsvLine(line: string, delimiter: string) {
  const values: string[] = [];
  let current = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (char === '"' && next === '"') {
      current += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      quoted = !quoted;
      continue;
    }

    if (char === delimiter && !quoted) {
      values.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  values.push(current);
  return values;
}

function parseCsv(text: string, delimiter = ",") {
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => parseCsvLine(line, delimiter));
}

function tableDataFromRows(rows: string[][], caption?: string | null): StudioTableData {
  const rowCount = Math.max(1, rows.length);
  const columnCount = Math.max(1, ...rows.map((row) => row.length));

  const tableRows: StudioTableRow[] = Array.from({ length: rowCount }, (_, rowIndex) => ({
    id: id("row"),
    height: rowIndex === 0 ? 36 : 32,
    hidden: false,
    isHeader: rowIndex === 0,
  }));

  const columns: StudioTableColumn[] = Array.from({ length: columnCount }, (_, columnIndex) => ({
    id: id("col"),
    label: rows[0]?.[columnIndex] || `Column ${columnIndex + 1}`,
    width: 160,
    hidden: false,
    dataType: "text",
  }));

  const cells: StudioTableCell[] = [];
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
      const raw = rows[rowIndex]?.[columnIndex] ?? "";
      const numberValue = Number(raw);
      const value = raw !== "" && Number.isFinite(numberValue) ? numberValue : raw;
      cells.push({
        id: id("cell"),
        rowIndex,
        columnIndex,
        address: cellRef(rowIndex, columnIndex),
        value,
        rawValue: raw,
        calculatedValue: value,
        valueKind: raw === "" ? "empty" : typeof value === "number" ? "number" : "text",
      });
    }
  }

  return {
    rows: tableRows,
    columns,
    cells,
    caption: caption ?? null,
    showHeader: true,
    showGrid: true,
    frozenRows: 1,
    frozenColumns: 0,
    mergedCells: [],
    sortRules: [],
    filterRules: [],
  };
}

function workbookFromTableData(name: string, tableData: StudioTableData): StudioWorkbookData {
  const sheetId = id("sheet");

  return {
    activeSheetId: sheetId,
    sheets: [
      {
        id: sheetId,
        name: "Sheet 1",
        orderIndex: 0,
        hidden: false,
        data: {
          ...tableData,
          sheetName: "Sheet 1",
          activeCellAddress: "A1",
          selectedRange: null,
          namedRanges: [],
          formulaMode: false,
          recalculationMode: "auto",
          caption: name,
        },
      },
    ],
    namedRanges: [],
    calculationMode: "auto",
  };
}

function rowsFromJson(value: unknown) {
  const sourceRows = Array.isArray(value) ? value : [value];
  const keys = Array.from(
    sourceRows.reduce<Set<string>>((acc, row) => {
      if (row && typeof row === "object" && !Array.isArray(row)) {
        Object.keys(row as Record<string, unknown>).forEach((key) => acc.add(key));
      }
      return acc;
    }, new Set())
  );

  const headers = keys.length ? keys : ["value"];

  return [
    headers,
    ...sourceRows.map((row) =>
      headers.map((key) => {
        const cellValue =
          key === "value" && keys.length === 0
            ? row
            : row && typeof row === "object"
              ? (row as Record<string, unknown>)[key]
              : "";
        return typeof cellValue === "string" ||
          typeof cellValue === "number" ||
          typeof cellValue === "boolean"
          ? String(cellValue)
          : JSON.stringify(cellValue ?? "");
      })
    ),
  ];
}

function isProjectPackage(value: unknown): value is StudioProjectExportPackage {
  const data = value as Partial<StudioProjectExportPackage> | null;

  return Boolean(
    data &&
      data.kind === "eleeveon-studio-project-package" &&
      data.version === 1 &&
      data.project &&
      Array.isArray(data.scenes) &&
      Array.isArray(data.objects)
  );
}

function isTemplatePackage(value: unknown) {
  const data = value as { format?: string; template?: unknown } | null;
  return Boolean(data && data.format === "eleeveon-studio-template" && data.template);
}

function exportPackageToTemplateSnapshot(
  pack: StudioProjectExportPackage
): StudioProjectTemplateSnapshot {
  return {
    version: 1,
    kind: "project",
    capturedAt: pack.exportedAt ?? now(),
    project: pack.project,
    themes: (pack.themes ?? []) as StudioProjectTemplateSnapshot["themes"],
    scenes: (pack.scenes ?? []) as StudioProjectTemplateSnapshot["scenes"],
    artboards: (pack.artboards ?? []) as StudioProjectTemplateSnapshot["artboards"],
    layers: (pack.layers ?? []) as StudioProjectTemplateSnapshot["layers"],
    namedStyles: (pack.namedStyles ?? []) as StudioProjectTemplateSnapshot["namedStyles"],
    masterPages: (pack.masterPages ?? []) as StudioProjectTemplateSnapshot["masterPages"],
    components: (pack.components ?? []) as StudioProjectTemplateSnapshot["components"],
    canvasObjects: (pack.objects ?? []) as StudioProjectTemplateSnapshot["canvasObjects"],
    assets: (pack.assets ?? []) as StudioProjectTemplateSnapshot["assets"],
    timelineTracks: (pack.timelineTracks ?? []) as StudioProjectTemplateSnapshot["timelineTracks"],
    timelineItems: (pack.timelineItems ?? []) as StudioProjectTemplateSnapshot["timelineItems"],
    keyframes: (pack.keyframes ?? []) as StudioProjectTemplateSnapshot["keyframes"],
    animations: (pack.animations ?? []) as StudioProjectTemplateSnapshot["animations"],
    interactions: (pack.interactions ?? []) as StudioProjectTemplateSnapshot["interactions"],
    variables: (pack.variables ?? []) as StudioProjectTemplateSnapshot["variables"],
    importJobs: (pack.importJobs ?? []) as StudioProjectTemplateSnapshot["importJobs"],
    exportJobs: (pack.exportJobs ?? []) as StudioProjectTemplateSnapshot["exportJobs"],
    plugins: (pack.plugins ?? []) as StudioProjectTemplateSnapshot["plugins"],
    aiRevisions: (pack.aiRevisions ?? []) as StudioProjectTemplateSnapshot["aiRevisions"],
    historyEntries: (pack.historyEntries ?? []) as StudioProjectTemplateSnapshot["historyEntries"],
  };
}

function heavyFormatWarning(format: string) {
  return `${format.toUpperCase()} was imported as a local asset. Full parsing is not connected yet, but the import job and asset metadata are ready for a future parser/plugin.`;
}

async function putAsset(input: ImportAssetInput, job?: StudioImportJob | null) {
  const mimeType = input.mimeType ?? guessMimeType(input.name, input.dataUrl);
  const format = detectImportType(input.name, mimeType, input.dataUrl);

  const asset: StudioAsset = {
    ...base("asset"),
    projectId: input.projectId,
    kind: input.kind ?? assetKindFromFormat(format),
    name: input.name.trim() || "Imported Asset",
    mimeType,
    sizeBytes: input.sizeBytes ?? input.dataUrl.length,
    dataUrl: input.dataUrl,
    width: input.width ?? null,
    height: input.height ?? null,
    durationMs: input.durationMs ?? null,
    ideData: null,
    importData: {
      sourceFormat: importFormatForData(format),
      sourceName: input.name,
      importedAt: now(),
      originalMimeType: mimeType,
      originalSizeBytes: input.sizeBytes ?? input.dataUrl.length,
      warnings: format === "unknown" ? ["Unknown file type saved as a generic asset."] : [],
    },
    metadata: {
      importJobId: job?.localId ?? null,
      detectedFormat: format,
      ...(input.metadata ?? {}),
    },
  };

  await studioDb.assets.put(asset);
  await touchProject(input.projectId);

  if (job) {
    await updateImportJob(job.localId, {
      assetId: asset.localId,
      status: "ready",
      progress: 100,
      message: `Imported ${asset.name}`,
    });
  }

  await addHistory({
    projectId: input.projectId,
    operation: "import",
    label: `Imported asset ${asset.name}`,
    after: asset,
    metadata: { importJobId: job?.localId ?? null, assetKind: asset.kind },
  });

  return asset;
}

/**
 * Detects an import format from filename, MIME type and data URL.
 *
 * This is intentionally broad because Studio supports many scene types:
 * documents, workbooks, presentations, designs, videos, websites, dashboards,
 * animations, games and simulations.
 */
export function detectImportType(
  fileName = "",
  mimeType?: string | null,
  dataUrl?: string | null
): StudioImportFormat | StudioAssetKind | "unknown" {
  const cleanMime = mimeType?.toLowerCase() || (dataUrl?.startsWith("data:") ? mimeFromDataUrl(dataUrl) : "");
  if (cleanMime && MIME_TO_FORMAT[cleanMime]) return MIME_TO_FORMAT[cleanMime];
  if (cleanMime.startsWith("image/")) return cleanMime === "image/svg+xml" ? "svg" : "image";
  if (cleanMime.startsWith("video/")) return "video";
  if (cleanMime.startsWith("audio/")) return "audio";
  if (cleanMime.startsWith("font/")) return "font";
  if (cleanMime.includes("json")) return "json";
  if (cleanMime.includes("csv")) return "csv";
  if (cleanMime.includes("html")) return "html";

  return EXTENSION_TO_FORMAT[extensionFromName(fileName)] ?? "unknown";
}

/**
 * Detects a higher-level Studio JSON package after the JSON has been parsed.
 */
export function detectStudioJsonPackage(
  payload: unknown
): "projectPackage" | "templatePackage" | "json" {
  if (isProjectPackage(payload)) return "projectPackage";
  if (isTemplatePackage(payload)) return "templatePackage";
  return "json";
}

export function validateImport(input: {
  name: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  dataUrl?: string | null;
  parsedJson?: unknown;
  maxSizeBytes?: number;
}): ImportValidationResult {
  const detected =
    input.parsedJson === undefined
      ? detectImportType(input.name, input.mimeType, input.dataUrl)
      : detectStudioJsonPackage(input.parsedJson);
  const errors: string[] = [];
  const warnings: string[] = [];
  const maxSize = input.maxSizeBytes ?? 100 * 1024 * 1024;

  if (!input.name.trim()) errors.push("File name is required.");
  if (input.sizeBytes && input.sizeBytes > maxSize) {
    errors.push(`File is larger than ${Math.round(maxSize / 1024 / 1024)} MB.`);
  }
  if (detected === "unknown") warnings.push("Unknown file type. It can still be saved as a generic asset.");
  if (HEAVY_FORMATS.has(String(detected))) {
    warnings.push("This format is imported as an asset until a dedicated parser is connected.");
  }

  return { ok: errors.length === 0, format: detected, errors, warnings };
}

/**
 * Creates a local import job.
 */
export async function createImportJob(input: CreateImportJobInput) {
  const job: StudioImportJob = {
    ...base("import"),
    projectId: input.projectId,
    assetId: input.assetId ?? null,
    sourceFormat: input.sourceFormat,
    targetKind: input.targetKind ?? null,
    status: "queued",
    progress: 0,
    message: input.message ?? `Queued ${input.sourceFormat} import`,
    warnings: [],
    errors: [],
    outputObjectIds: [],
    metadata: {
      sourceName: input.sourceName ?? null,
      ...(input.metadata ?? {}),
    },
  };

  await studioDb.importJobs.put(job);
  return job;
}

export async function updateImportJob(
  importJobId: string,
  updates: Partial<Omit<StudioImportJob, "localId" | "createdAt" | "projectId">>
) {
  const before = await studioDb.importJobs.get(importJobId);
  if (!before || before.isDeleted) return null;

  const next: StudioImportJob = {
    ...before,
    ...updates,
    warnings: updates.warnings ?? before.warnings ?? [],
    errors: updates.errors ?? before.errors ?? [],
    metadata: {
      ...(before.metadata ?? {}),
      ...(updates.metadata ?? {}),
    },
    updatedAt: now(),
  };

  await studioDb.importJobs.put(next);
  return next;
}

export async function getImportJob(importJobId: string) {
  const job = await studioDb.importJobs.get(importJobId);
  return job && !job.isDeleted ? job : null;
}

export async function listImportJobs(projectId: string, status?: StudioJobStatus) {
  const rows = await studioDb.importJobs.where("projectId").equals(projectId).toArray();

  return rows
    .filter((job) => !job.isDeleted)
    .filter((job) => !status || job.status === status)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function startImportJob(importJobId: string) {
  return updateImportJob(importJobId, {
    status: "running",
    progress: 5,
    message: "Reading import source",
  });
}

export async function updateImportProgress(importJobId: string, progress: number, message?: string | null) {
  return updateImportJob(importJobId, {
    status: progress >= 100 ? "ready" : "running",
    progress: Math.max(0, Math.min(100, Math.round(progress))),
    message: message ?? undefined,
  });
}

export async function finishImportJob(
  importJobId: string,
  updates: Partial<
    Pick<
      StudioImportJob,
      | "assetId"
      | "outputProjectId"
      | "outputSceneId"
      | "outputObjectIds"
      | "message"
      | "warnings"
      | "metadata"
    >
  > = {}
) {
  return updateImportJob(importJobId, {
    ...updates,
    status: "ready",
    progress: 100,
    message: updates.message ?? "Import completed",
  });
}

export async function failImportJob(importJobId: string, error: string, warnings: string[] = []) {
  return updateImportJob(importJobId, {
    status: "failed",
    message: error,
    errors: [error],
    warnings,
  });
}

export async function cancelImportJob(importJobId: string) {
  return updateImportJob(importJobId, {
    status: "cancelled",
    message: "Import cancelled",
  });
}

export async function retryImportJob(importJobId: string) {
  return updateImportJob(importJobId, {
    status: "queued",
    progress: 0,
    message: "Import queued for retry",
    errors: [],
  });
}

export async function softDeleteImportJob(importJobId: string) {
  const job = await studioDb.importJobs.get(importJobId);
  if (!job) return null;

  const next = { ...job, isDeleted: true, updatedAt: now() };
  await studioDb.importJobs.put(next);
  return next;
}

export async function deleteImportJobPermanently(importJobId: string) {
  await studioDb.importJobs.delete(importJobId);
  return true;
}

/**
 * Imports any supported binary/data-url asset.
 */
export async function importAsset(input: ImportAssetInput) {
  const validation = validateImport({
    name: input.name,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    dataUrl: input.dataUrl,
  });
  const sourceFormat = validation.format === "unknown" ? "other" : validation.format;
  const job = await createImportJob({
    projectId: input.projectId,
    sourceFormat: sourceFormat as StudioImportFormat | StudioAssetKind,
    sourceName: input.name,
    metadata: { validation },
  });

  if (!validation.ok) {
    await failImportJob(job.localId, validation.errors.join(" "), validation.warnings);
    return null;
  }

  await startImportJob(job.localId);
  const asset = await putAsset(input, job);

  if (validation.warnings.length) {
    await updateImportJob(job.localId, {
      warnings: validation.warnings,
      message: `Imported ${asset.name} with warning(s).`,
    });
  }

  return asset;
}

export async function importImage(input: ImportAssetInput) {
  return importAsset({
    ...input,
    kind: "image",
    mimeType: input.mimeType ?? guessMimeType(input.name, input.dataUrl),
  });
}

export async function importAudio(input: ImportAssetInput) {
  return importAsset({
    ...input,
    kind: "audio",
    mimeType: input.mimeType ?? guessMimeType(input.name, input.dataUrl),
  });
}

export async function importVideo(input: ImportAssetInput) {
  return importAsset({
    ...input,
    kind: "video",
    mimeType: input.mimeType ?? guessMimeType(input.name, input.dataUrl),
  });
}

export async function importSvg(input: ImportAssetInput) {
  return importAsset({ ...input, kind: "svg", mimeType: input.mimeType ?? "image/svg+xml" });
}

export async function importFont(input: ImportAssetInput) {
  return importAsset({
    ...input,
    kind: "font",
    mimeType: input.mimeType ?? guessMimeType(input.name, input.dataUrl),
  });
}

export async function importTextAsset(input: ImportTextInput) {
  return importAsset({
    projectId: input.projectId,
    name: input.name,
    dataUrl: dataUrlFromText(input.text, input.mimeType ?? "text/plain"),
    mimeType: input.mimeType ?? "text/plain",
    sizeBytes: input.text.length,
    kind: input.mimeType?.includes("html") ? "html" : "document",
    metadata: { source: "text-import" },
  });
}

/**
 * Imports CSV as an asset, table object, or spreadsheet object.
 */
export async function importCsv(input: ImportCsvInput) {
  const as = input.as ?? "spreadsheet";
  const job = await createImportJob({
    projectId: input.projectId,
    sourceFormat: "csv",
    sourceName: input.name,
    targetKind: as === "table" ? "table" : as === "spreadsheet" ? "spreadsheet" : null,
  });

  await startImportJob(job.localId);
  const rows = parseCsv(input.text, input.delimiter ?? ",");
  const tableData = tableDataFromRows(rows, input.name);

  if (as === "asset") {
    const asset = await putAsset(
      {
        projectId: input.projectId,
        name: input.name,
        dataUrl: dataUrlFromText(input.text, "text/csv"),
        mimeType: "text/csv",
        sizeBytes: input.text.length,
        kind: "csv",
      },
      job
    );

    return { job: await getImportJob(job.localId), asset, object: null };
  }

  if (!input.sceneId) {
    await failImportJob(job.localId, "sceneId is required when importing CSV as a table or spreadsheet.");
    return null;
  }

  if (as === "table") {
    const object = await createTableObject({
      projectId: input.projectId,
      sceneId: input.sceneId,
      artboardId: input.artboardId ?? null,
      layerId: input.layerId ?? null,
      name: input.name,
      x: input.x ?? 80,
      y: input.y ?? 80,
      width: input.width ?? 640,
      height: input.height ?? 320,
      rows: tableData.rows.length,
      columns: tableData.columns.length,
      caption: input.name,
    });

    if (object) {
      object.tableData = tableData;
      object.importData = {
        sourceFormat: "csv",
        sourceName: input.name,
        importedAt: now(),
        warnings: [],
      };
      object.updatedAt = now();
      await studioDb.canvasObjects.put(object);
    }

    await finishImportJob(job.localId, {
      outputObjectIds: object ? [object.localId] : [],
      outputSceneId: input.sceneId,
      message: `Imported CSV table ${input.name}`,
    });
    return { job: await getImportJob(job.localId), asset: null, object };
  }

  const workbookData = workbookFromTableData(input.name, tableData);
  const object = await createSpreadsheetObject({
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    name: input.name,
    x: input.x ?? 80,
    y: input.y ?? 80,
    width: input.width ?? 760,
    height: input.height ?? 440,
    rows: tableData.rows.length,
    columns: tableData.columns.length,
  });

  if (object) {
    object.workbookData = workbookData;
    object.importData = {
      sourceFormat: "csv",
      sourceName: input.name,
      importedAt: now(),
      warnings: [],
    };
    object.updatedAt = now();
    await studioDb.canvasObjects.put(object);
  }

  await finishImportJob(job.localId, {
    outputObjectIds: object ? [object.localId] : [],
    outputSceneId: input.sceneId,
    message: `Imported CSV spreadsheet ${input.name}`,
  });
  return { job: await getImportJob(job.localId), asset: null, object };
}

/**
 * Imports JSON as:
 * - a normal JSON asset,
 * - a table/spreadsheet object,
 * - an exported project package,
 * - or an exported template package.
 */
export async function importJson(input: ImportJsonInput) {
  const jsonText = JSON.stringify(input.json, null, 2);
  const packageKind = detectStudioJsonPackage(input.json);
  const as =
    input.as === "auto" || !input.as
      ? packageKind === "projectPackage"
        ? "projectPackage"
        : packageKind === "templatePackage"
          ? "templatePackage"
          : "asset"
      : input.as;

  if (as === "projectPackage") {
    if (!isProjectPackage(input.json)) {
      const job = await createImportJob({
        projectId: input.projectId,
        sourceFormat: "json",
        sourceName: input.name,
        targetKind: null,
      });
      await failImportJob(job.localId, "JSON is not a valid Eleeveon Studio project package.");
      return null;
    }

    return importProjectPackage({
      projectId: input.projectId,
      name: input.name,
      packageData: input.json,
      openFirstScene: true,
    });
  }

  if (as === "templatePackage") {
    return importTemplatePackage({
      projectId: input.projectId,
      name: input.name,
      payload: input.json,
      instantiate: false,
    });
  }

  const job = await createImportJob({
    projectId: input.projectId,
    sourceFormat: "json",
    sourceName: input.name,
    targetKind: as === "table" ? "table" : as === "spreadsheet" ? "spreadsheet" : null,
    metadata: { packageKind },
  });

  await startImportJob(job.localId);

  if (as === "asset") {
    const asset = await putAsset(
      {
        projectId: input.projectId,
        name: input.name,
        dataUrl: dataUrlFromText(jsonText, "application/json"),
        mimeType: "application/json",
        sizeBytes: jsonText.length,
        kind: "json",
        metadata: { importMode: as, packageKind },
      },
      job
    );

    return { job: await getImportJob(job.localId), asset, object: null };
  }

  if (!input.sceneId) {
    await failImportJob(job.localId, "sceneId is required when importing JSON as a table or spreadsheet.");
    return null;
  }

  const tableData = tableDataFromRows(rowsFromJson(input.json), input.name);

  if (as === "table") {
    const object = await createTableObject({
      projectId: input.projectId,
      sceneId: input.sceneId,
      artboardId: input.artboardId ?? null,
      layerId: input.layerId ?? null,
      name: input.name,
      x: input.x ?? 80,
      y: input.y ?? 80,
      width: input.width ?? 640,
      height: input.height ?? 320,
      rows: tableData.rows.length,
      columns: tableData.columns.length,
      caption: input.name,
    });

    if (object) {
      object.tableData = tableData;
      object.importData = {
        sourceFormat: "json",
        sourceName: input.name,
        importedAt: now(),
        warnings: [],
      };
      object.updatedAt = now();
      await studioDb.canvasObjects.put(object);
    }

    await finishImportJob(job.localId, {
      outputObjectIds: object ? [object.localId] : [],
      outputSceneId: input.sceneId,
      message: `Imported JSON table ${input.name}`,
    });
    return { job: await getImportJob(job.localId), asset: null, object };
  }

  const workbookData = workbookFromTableData(input.name, tableData);
  const object = await createSpreadsheetObject({
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    name: input.name,
    x: input.x ?? 80,
    y: input.y ?? 80,
    width: input.width ?? 760,
    height: input.height ?? 440,
    rows: tableData.rows.length,
    columns: tableData.columns.length,
  });

  if (object) {
    object.workbookData = workbookData;
    object.importData = {
      sourceFormat: "json",
      sourceName: input.name,
      importedAt: now(),
      warnings: [],
    };
    object.updatedAt = now();
    await studioDb.canvasObjects.put(object);
  }

  await finishImportJob(job.localId, {
    outputObjectIds: object ? [object.localId] : [],
    outputSceneId: input.sceneId,
    message: `Imported JSON spreadsheet ${input.name}`,
  });
  return { job: await getImportJob(job.localId), asset: null, object };
}

/**
 * Imports one or many code files as an IDE asset.
 */
export async function importIdeProject(input: ImportIdeProjectInput) {
  const job = await createImportJob({
    projectId: input.projectId,
    sourceFormat: "codePackage",
    sourceName: input.name,
    targetKind: "ide",
  });
  await startImportJob(job.localId);

  const asset = await createIdeAsset({
    projectId: input.projectId,
    title: input.name,
    mode: input.mode ?? "project",
    runMode: input.runMode ?? "browser",
    instructions: input.instructions ?? null,
    starterFiles: input.files.map((file, orderIndex) => ({
      id: id("ide_file"),
      name: file.name,
      language: file.language ?? languageFromName(file.name),
      content: file.content,
      orderIndex,
      readonly: file.readonly ?? false,
      hidden: file.hidden ?? false,
    })),
    tests: input.tests ?? [],
    metadata: { source: "importIdeProject", importJobId: job.localId, ...(input.metadata ?? {}) },
  });

  await finishImportJob(job.localId, {
    assetId: asset.localId,
    message: `Imported IDE project ${input.name}`,
  });
  return { job: await getImportJob(job.localId), asset };
}

export async function importCodeFiles(input: ImportCodeFilesInput) {
  const result = await importIdeProject({
    projectId: input.projectId,
    name: input.name,
    files: input.files.map((file) => ({
      name: file.name,
      content: file.text,
      language: file.language ?? languageFromName(file.name),
    })),
    mode: "project",
    runMode: "browser",
    metadata: { source: "importCodeFiles" },
  });

  if (!result || !input.placeObject || !input.sceneId) return result;

  const object: StudioCanvasObject = {
    ...base("object"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    kind: "ide",
    name: input.name,
    x: input.x ?? 80,
    y: input.y ?? 80,
    width: 760,
    height: 460,
    rotation: 0,
    opacity: 1,
    zIndex: 1,
    assetId: result.asset.localId,
    fill: "#101010",
    stroke: "#d8a937",
    strokeWidth: 1,
    text: null,
    metadata: { importJobId: result.job?.localId ?? null },
  };

  await studioDb.canvasObjects.put(object);
  await touchProject(input.projectId);
  await finishImportJob(result.job?.localId ?? "", {
    outputSceneId: input.sceneId,
    outputObjectIds: [object.localId],
  });

  return { ...result, object };
}

/**
 * Imports a project package exported by exports.ts.
 *
 * It uses the template instantiation path so every imported record receives fresh
 * localIds and does not collide with the original package IDs.
 */
export async function importProjectPackage(input: ImportProjectPackageInput) {
  const job = await createImportJob({
    projectId: input.projectId,
    sourceFormat: "json",
    sourceName: input.name,
    targetKind: input.packageData.project.kind,
    metadata: {
      packageKind: input.packageData.kind,
      sourceProjectId: input.packageData.project.localId,
    },
  });

  await startImportJob(job.localId);

  const snapshot = exportPackageToTemplateSnapshot(input.packageData);
  const template = await createTemplate({
    name: `${input.packageData.project.name || input.name} Imported Template`,
    kind: input.packageData.project.kind,
    description: input.packageData.project.description ?? "Imported from an Eleeveon Studio project package.",
    thumbnailDataUrl: input.packageData.project.thumbnailDataUrl ?? null,
    projectSnapshot: snapshot,
    tags: ["imported", input.packageData.project.kind],
  });

  const project = await createProjectFromTemplate(template.localId, {
    name: input.packageData.project.name,
    openFirstScene: input.openFirstScene ?? true,
  });

  await finishImportJob(job.localId, {
    outputProjectId: project?.localId ?? null,
    message: project
      ? `Imported project package ${project.name}`
      : "Project package template was imported, but project creation failed.",
    metadata: {
      templateId: template.localId,
      importedProjectId: project?.localId ?? null,
    },
  });

  await addHistory({
    projectId: input.projectId,
    operation: "import",
    label: `Imported project package ${input.name}`,
    after: project ?? template,
    metadata: { importJobId: job.localId, templateId: template.localId },
  });

  return { job: await getImportJob(job.localId), template, project };
}

/**
 * Imports a template package exported by templates.ts.
 */
export async function importTemplatePackage(input: ImportTemplatePackageInput) {
  const job = await createImportJob({
    projectId: input.projectId,
    sourceFormat: "json",
    sourceName: input.name,
    targetKind: null,
    metadata: { packageKind: "templatePackage" },
  });

  await startImportJob(job.localId);

  try {
    const template = await importTemplateJson(input.payload);
    const project = input.instantiate
      ? await createProjectFromTemplate(template.localId, { openFirstScene: true })
      : null;

    await finishImportJob(job.localId, {
      outputProjectId: project?.localId ?? null,
      message: project
        ? `Imported template and created project ${project.name}`
        : `Imported template ${template.name}`,
      metadata: { templateId: template.localId },
    });

    return { job: await getImportJob(job.localId), template, project };
  } catch (error) {
    await failImportJob(
      job.localId,
      error instanceof Error ? error.message : "Template package import failed."
    );
    return null;
  }
}

export async function importAssets(inputs: ImportAssetInput[]) {
  const results: Array<{ input: ImportAssetInput; asset: StudioAsset | null; error?: string }> = [];

  for (const input of inputs) {
    try {
      const asset = await importAsset(input);
      results.push({ input, asset });
    } catch (error) {
      results.push({
        input,
        asset: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return results;
}

/**
 * Imports heavy formats as traceable assets with ready-with-warning jobs.
 *
 * This is a real import, not a failed import. The file is available in the asset
 * library immediately; only deep parsing is deferred to future parser plugins.
 */
async function importHeavyAsset(
  projectId: string,
  name: string,
  dataUrl: string,
  format: StudioImportFormat,
  kind: StudioAssetKind,
  targetKind: CreateImportJobInput["targetKind"]
) {
  const job = await createImportJob({ projectId, sourceFormat: format, sourceName: name, targetKind });
  await startImportJob(job.localId);

  const warning = heavyFormatWarning(format);
  const asset = await putAsset({
    projectId,
    name,
    dataUrl,
    kind,
    mimeType: guessMimeType(name, dataUrl),
    metadata: { parserStatus: "pending", warning },
  });

  await finishImportJob(job.localId, {
    assetId: asset.localId,
    message: warning,
    warnings: [warning],
  });

  return { job: await getImportJob(job.localId), asset };
}

export async function importDocx(projectId: string, name: string, dataUrl: string) {
  return importHeavyAsset(projectId, name, dataUrl, "docx", "docx", "document");
}

export async function importXlsx(projectId: string, name: string, dataUrl: string) {
  return importHeavyAsset(projectId, name, dataUrl, "xlsx", "xlsx", "spreadsheet");
}

export async function importPptx(projectId: string, name: string, dataUrl: string) {
  return importHeavyAsset(projectId, name, dataUrl, "pptx", "pptx", "presentation");
}

export async function importPdf(projectId: string, name: string, dataUrl: string) {
  return importHeavyAsset(projectId, name, dataUrl, "pdf", "pdf", "document");
}

export async function importHtml(input: ImportTextInput) {
  return importTextAsset({ ...input, mimeType: input.mimeType ?? "text/html" });
}

export async function importMarkdown(input: ImportTextInput) {
  return importTextAsset({ ...input, mimeType: input.mimeType ?? "text/markdown" });
}

export async function importZip(projectId: string, name: string, dataUrl: string) {
  return importHeavyAsset(projectId, name, dataUrl, "codePackage", "codePackage", "ide");
}

/**
 * Imports parsed text according to file type and available scene context.
 */
export async function startTextImport(input: Omit<StartImportInput, "dataUrl"> & { text: string }) {
  const format = detectImportType(input.name, input.mimeType, null);

  if (format === "csv") {
    return importCsv({
      projectId: input.projectId,
      sceneId: input.sceneId ?? null,
      artboardId: input.artboardId ?? null,
      layerId: input.layerId ?? null,
      name: input.name,
      text: input.text,
      mimeType: input.mimeType ?? "text/csv",
      as: input.as === "auto" ? "spreadsheet" : input.as === "table" || input.as === "asset" ? input.as : "spreadsheet",
    });
  }

  if (format === "json") {
    try {
      return importJson({
        projectId: input.projectId,
        sceneId: input.sceneId ?? null,
        artboardId: input.artboardId ?? null,
        layerId: input.layerId ?? null,
        name: input.name,
        json: JSON.parse(input.text),
        as: input.as ?? "auto",
      });
    } catch {
      return importTextAsset({
        projectId: input.projectId,
        name: input.name,
        text: input.text,
        mimeType: input.mimeType ?? "application/json",
      });
    }
  }

  if (format === "ide") {
    return importCodeFiles({
      projectId: input.projectId,
      name: input.name,
      files: [{ name: input.name, text: input.text, language: languageFromName(input.name) }],
      sceneId: input.sceneId ?? null,
      artboardId: input.artboardId ?? null,
      layerId: input.layerId ?? null,
      placeObject: Boolean(input.sceneId),
    });
  }

  if (format === "html") {
    return importHtml({
      projectId: input.projectId,
      sceneId: input.sceneId ?? null,
      artboardId: input.artboardId ?? null,
      layerId: input.layerId ?? null,
      name: input.name,
      text: input.text,
      mimeType: input.mimeType ?? "text/html",
    });
  }

  return importTextAsset({
    projectId: input.projectId,
    sceneId: input.sceneId ?? null,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    name: input.name,
    text: input.text,
    mimeType: input.mimeType ?? "text/plain",
  });
}

/**
 * Main data URL import dispatcher used by the Studio UI.
 */
export async function startImport(input: StartImportInput) {
  const format = detectImportType(input.name, input.mimeType, input.dataUrl);

  switch (format) {
    case "docx":
      return importDocx(input.projectId, input.name, input.dataUrl);
    case "xlsx":
      return importXlsx(input.projectId, input.name, input.dataUrl);
    case "pptx":
      return importPptx(input.projectId, input.name, input.dataUrl);
    case "pdf":
      return importPdf(input.projectId, input.name, input.dataUrl);
    case "csv":
    case "json":
    case "html":
    case "ide": {
      const text = dataUrlToText(input.dataUrl);
      return startTextImport({ ...input, text });
    }
    case "svg":
      return importSvg({
        projectId: input.projectId,
        name: input.name,
        dataUrl: input.dataUrl,
        sizeBytes: input.sizeBytes ?? undefined,
      });
    case "image":
      return importImage({
        projectId: input.projectId,
        name: input.name,
        dataUrl: input.dataUrl,
        sizeBytes: input.sizeBytes ?? undefined,
      });
    case "audio":
      return importAudio({
        projectId: input.projectId,
        name: input.name,
        dataUrl: input.dataUrl,
        sizeBytes: input.sizeBytes ?? undefined,
      });
    case "video":
      return importVideo({
        projectId: input.projectId,
        name: input.name,
        dataUrl: input.dataUrl,
        sizeBytes: input.sizeBytes ?? undefined,
      });
    case "codePackage":
      return importZip(input.projectId, input.name, input.dataUrl);
    default:
      return importAsset({
        projectId: input.projectId,
        name: input.name,
        dataUrl: input.dataUrl,
        mimeType: input.mimeType ?? guessMimeType(input.name, input.dataUrl),
        sizeBytes: input.sizeBytes ?? undefined,
      });
  }
}

/**
 * Reads a browser File-like object and imports it through the same dispatcher.
 */
export async function importFileLike(input: {
  projectId: string;
  file: StudioImportFileLike;
  sceneId?: string | null;
  artboardId?: string | null;
  layerId?: string | null;
  as?: StartImportInput["as"];
}) {
  const file = input.file;
  const format = detectImportType(file.name, file.type, null);

  if (
    (format === "csv" || format === "json" || format === "html" || format === "ide") &&
    typeof file.text === "function"
  ) {
    return startTextImport({
      projectId: input.projectId,
      name: file.name,
      text: await file.text(),
      mimeType: file.type,
      sizeBytes: file.size,
      sceneId: input.sceneId ?? null,
      artboardId: input.artboardId ?? null,
      layerId: input.layerId ?? null,
      as: input.as,
    });
  }

  if (typeof FileReader === "undefined") {
    throw new Error("FileReader is not available. Pass a dataUrl to startImport instead.");
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.readAsDataURL(file as unknown as Blob);
  });

  return startImport({
    projectId: input.projectId,
    name: file.name,
    dataUrl,
    mimeType: file.type,
    sizeBytes: file.size,
    sceneId: input.sceneId ?? null,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    as: input.as,
  });
}

export async function findDuplicateAssets(input: {
  projectId: string;
  name: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
}) {
  const rows = await studioDb.assets.where("projectId").equals(input.projectId).toArray();
  const normalizedName = input.name.trim().toLowerCase();

  return rows.filter((asset) => {
    if (asset.isDeleted) return false;
    const sameName = asset.name.trim().toLowerCase() === normalizedName;
    const sameMime = !input.mimeType || asset.mimeType === input.mimeType;
    const sameSize = !input.sizeBytes || asset.sizeBytes === input.sizeBytes;
    return sameName && sameMime && sameSize;
  });
}

/**
 * Returns a compact import summary for panels and dashboards.
 */
export async function getImportSummary(projectId: string) {
  const jobs = await listImportJobs(projectId);

  return {
    total: jobs.length,
    queued: jobs.filter((job) => job.status === "queued").length,
    running: jobs.filter((job) => job.status === "running").length,
    ready: jobs.filter((job) => job.status === "ready").length,
    failed: jobs.filter((job) => job.status === "failed").length,
    cancelled: jobs.filter((job) => job.status === "cancelled").length,
    latest: jobs[0] ?? null,
  };
}
