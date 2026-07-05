import { studioDb } from "../db";
import type {
  StudioAsset,
  StudioCanvasObject,
  StudioCodeLanguage,
  StudioIdeAssetData,
  StudioIdeConsoleEntry,
  StudioIdeFile,
  StudioIdeMode,
  StudioIdeRunMode,
  StudioIdeRuntimeData,
  StudioIdeRunStatus,
  StudioIdeTest,
} from "../types";
import { createAsset, updateAsset } from "./assets";
import { addHistory } from "./history";
import { base, defaultObjectSize, id, now } from "./helpers";
import { createObject, updateObject } from "./objects";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local IDE
 * =============================================================================
 *
 * IDE/code-lab utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating local IDE/code-lab assets.
 * - Managing IDE starter files, solution files and tests.
 * - Creating IDE, browser preview and console canvas objects.
 * - Updating local run/reset state for the lightweight browser preview.
 * - Capturing console entries, errors and run status.
 * - Keeping all IDE changes local-first and history-aware.
 *
 * IMPORTANT
 * - This file may import studioDb.
 * - Do NOT execute unsafe arbitrary server code here.
 * - Browser preview generation is local string composition only.
 * - Future Python/server runners should be added behind this same run-state API.
 * - The IDE source of truth is StudioAsset.ideData; canvas objects reference the
 *   asset through assetId and may store display-only metadata.
 * =============================================================================
 */

export interface CreateIdeAssetInput {
  projectId: string;
  title: string;
  mode?: StudioIdeMode;
  runMode?: StudioIdeRunMode;
  instructions?: string | null;
  starterFiles?: Array<Partial<StudioIdeFile> & { name: string; content?: string }>;
  solutionFiles?: StudioIdeFile[];
  tests?: StudioIdeTest[];
  activeFileId?: string | null;
  allowRun?: boolean;
  allowReset?: boolean;
  allowSolutionReveal?: boolean;
  metadata?: Record<string, unknown>;
}

export interface PlaceIdeObjectInput {
  projectId: string;
  sceneId: string;
  assetId: string;
  artboardId?: string | null;
  layerId?: string | null;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
}

export interface UpdateIdeAssetDataInput {
  title?: string;
  mode?: StudioIdeMode;
  runMode?: StudioIdeRunMode;
  instructions?: string | null;
  starterFiles?: StudioIdeFile[];
  solutionFiles?: StudioIdeFile[];
  tests?: StudioIdeTest[];
  activeFileId?: string | null;
  consoleOutput?: string | null;
  previewHtml?: string | null;
  runtime?: StudioIdeAssetData["runtime"];
  allowRun?: boolean;
  allowReset?: boolean;
  allowSolutionReveal?: boolean;
  metadata?: Record<string, unknown>;
}

export interface AddIdeFileInput {
  name: string;
  language?: StudioCodeLanguage;
  content?: string;
  orderIndex?: number;
  readonly?: boolean;
  hidden?: boolean;
}

export interface UpdateIdeFileInput {
  name?: string;
  language?: StudioCodeLanguage;
  content?: string;
  orderIndex?: number;
  readonly?: boolean;
  hidden?: boolean;
}

export interface RunIdeOptions {
  clearConsole?: boolean;
  appendConsole?: boolean;
}

function defaultFiles(): StudioIdeFile[] {
  return [
    {
      id: id("ide_file"),
      name: "index.html",
      language: "html",
      content: "<h1>Hello Eleeveon</h1>\n<p>Edit this code and run it.</p>",
      orderIndex: 0,
    },
    {
      id: id("ide_file"),
      name: "style.css",
      language: "css",
      content: "body { font-family: system-ui; padding: 24px; }\nh1 { color: #f59e0b; }",
      orderIndex: 1,
    },
    {
      id: id("ide_file"),
      name: "script.js",
      language: "javascript",
      content: "console.log('Eleeveon Studio IDE ready');",
      orderIndex: 2,
    },
  ];
}

function inferLanguageFromName(name: string): StudioCodeLanguage {
  const lower = name.toLowerCase();
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (lower.endsWith(".css")) return "css";
  if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "javascript";
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "typescript";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".java")) return "java";
  if (lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".cxx")) return "cpp";
  if (lower.endsWith(".cs")) return "csharp";
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".md")) return "markdown";
  return "text";
}

function normalizeIdeFile(
  file: Partial<StudioIdeFile> & { name: string; content?: string },
  orderIndex: number
): StudioIdeFile {
  return {
    id: file.id ?? id("ide_file"),
    name: file.name.trim() || `file-${orderIndex + 1}.txt`,
    language: file.language ?? inferLanguageFromName(file.name),
    content: file.content ?? "",
    orderIndex: file.orderIndex ?? orderIndex,
    readonly: file.readonly ?? false,
    hidden: file.hidden ?? false,
  };
}

function createRuntime(status: StudioIdeRunStatus = "idle"): StudioIdeRuntimeData {
  return {
    status,
    previewHtml: null,
    previewUrl: null,
    consoleEntries: [],
    lastRunAt: null,
    lastError: null,
    allowDomPreview: true,
    allowConsoleCapture: true,
  };
}

function normalizeIdeData(input: CreateIdeAssetInput): StudioIdeAssetData {
  const starterFiles = (input.starterFiles?.length ? input.starterFiles : defaultFiles()).map(
    (file, index) => normalizeIdeFile(file, index)
  );

  return {
    mode: input.mode ?? "lesson",
    runMode: input.runMode ?? "browser",
    title: input.title.trim() || "Untitled Code Lab",
    instructions: input.instructions ?? null,
    starterFiles,
    solutionFiles: input.solutionFiles ?? [],
    tests: input.tests ?? [],
    activeFileId: input.activeFileId ?? starterFiles[0]?.id ?? null,
    consoleOutput: null,
    previewHtml: null,
    runtime: createRuntime("idle"),
    allowRun: input.allowRun ?? true,
    allowReset: input.allowReset ?? true,
    allowSolutionReveal: input.allowSolutionReveal ?? false,
    metadata: input.metadata ?? {},
  };
}

function ideDataUrl(ideData: StudioIdeAssetData) {
  return `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(ideData))}`;
}

function cloneIdeData(data: StudioIdeAssetData): StudioIdeAssetData {
  return JSON.parse(JSON.stringify(data)) as StudioIdeAssetData;
}

function getFileByName(files: StudioIdeFile[], names: string[]) {
  const lowered = names.map((name) => name.toLowerCase());
  return files.find((file) => lowered.includes(file.name.toLowerCase())) ?? null;
}

function composeBrowserPreview(files: StudioIdeFile[]) {
  const htmlFile = getFileByName(files, ["index.html", "index.htm"]);
  const cssFiles = files.filter((file) => file.language === "css" && !file.hidden);
  const jsFiles = files.filter(
    (file) => (file.language === "javascript" || file.name.endsWith(".js")) && !file.hidden
  );

  const baseHtml = htmlFile?.content || "<main><h1>Preview</h1><p>No index.html file found.</p></main>";
  const css = cssFiles.map((file) => `/* ${file.name} */\n${file.content}`).join("\n\n");
  const js = jsFiles.map((file) => `// ${file.name}\n${file.content}`).join("\n\n");

  if (/<\/body>/i.test(baseHtml)) {
    return baseHtml
      .replace(/<\/head>/i, `<style>\n${css}\n</style>\n</head>`)
      .replace(/<\/body>/i, `<script>\n${js}\n</script>\n</body>`);
  }

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
${css}
</style>
</head>
<body>
${baseHtml}
<script>
${js}
</script>
</body>
</html>`;
}

function consoleEntry(level: StudioIdeConsoleEntry["level"], message: string): StudioIdeConsoleEntry {
  return {
    id: id("console"),
    level,
    message,
    createdAt: now(),
  };
}

async function getIdeAsset(assetId: string) {
  const asset = await studioDb.assets.get(assetId);
  return asset && !asset.isDeleted && asset.kind === "ide" && asset.ideData ? asset : null;
}

async function saveIdeAsset(asset: StudioAsset, ideData: StudioIdeAssetData, label: string, before?: unknown) {
  const next = await updateAsset(asset.localId, {
    ideData,
    dataUrl: ideDataUrl(ideData),
    sizeBytes: JSON.stringify(ideData).length,
    metadata: {
      ...(asset.metadata ?? {}),
      title: ideData.title,
      mode: ideData.mode,
      runMode: ideData.runMode,
    },
  });

  if (next) {
    await addHistory({
      projectId: next.projectId,
      operation: "update",
      label,
      before: before ?? asset,
      after: next,
      metadata: { assetId: next.localId, feature: "ide" },
    });
  }

  return next;
}

/**
 * Creates an IDE/code-lab asset.
 */
export async function createIdeAsset(input: CreateIdeAssetInput) {
  const ideData = normalizeIdeData(input);

  return createAsset({
    projectId: input.projectId,
    kind: "ide",
    name: ideData.title,
    mimeType: "application/vnd.eleeveon.ide+json",
    sizeBytes: JSON.stringify(ideData).length,
    dataUrl: ideDataUrl(ideData),
    ideData,
    metadata: {
      title: ideData.title,
      mode: ideData.mode,
      runMode: ideData.runMode,
      ...(input.metadata ?? {}),
    },
  });
}

/**
 * Gets one IDE asset with ideData.
 */
export async function getIdeAssetData(assetId: string) {
  const asset = await getIdeAsset(assetId);
  return asset?.ideData ?? null;
}

/**
 * Lists all active IDE assets for a project.
 */
export async function listIdeAssets(projectId: string) {
  const rows = await studioDb.assets.where("projectId").equals(projectId).toArray();
  return rows
    .filter((asset) => !asset.isDeleted && asset.kind === "ide" && asset.ideData)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Updates IDE asset data while preserving unspecified fields.
 */
export async function updateIdeAssetData(assetId: string, updates: UpdateIdeAssetDataInput) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const before = cloneIdeData(asset.ideData);
  const nextData: StudioIdeAssetData = {
    ...before,
    ...updates,
    title: updates.title?.trim() || before.title,
    instructions: updates.instructions !== undefined ? updates.instructions : before.instructions,
    starterFiles: updates.starterFiles ?? before.starterFiles,
    solutionFiles: updates.solutionFiles ?? before.solutionFiles,
    tests: updates.tests ?? before.tests,
    activeFileId: updates.activeFileId !== undefined ? updates.activeFileId : before.activeFileId,
    runtime: updates.runtime ?? before.runtime ?? createRuntime("idle"),
    metadata: {
      ...(before.metadata ?? {}),
      ...(updates.metadata ?? {}),
    },
  };

  return saveIdeAsset(asset, nextData, `Updated IDE ${nextData.title}`, before);
}

/**
 * Places an IDE/code-lab canvas object from an IDE asset.
 */
export async function placeIdeObject(input: PlaceIdeObjectInput) {
  const asset = await getIdeAsset(input.assetId);
  if (!asset || !asset.ideData) return null;

  const size = defaultObjectSize("ide");

  return createObject({
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    kind: "ide",
    name: input.name?.trim() || asset.ideData.title || asset.name,
    x: input.x ?? 80,
    y: input.y ?? 80,
    width: input.width ?? size.width,
    height: input.height ?? size.height,
    assetId: asset.localId,
    metadata: {
      ideAssetId: asset.localId,
      mode: asset.ideData.mode,
      runMode: asset.ideData.runMode,
    },
  });
}

/**
 * Creates a browser preview object linked to an IDE asset.
 */
export async function placeBrowserPreviewObject(input: PlaceIdeObjectInput) {
  const asset = await getIdeAsset(input.assetId);
  if (!asset || !asset.ideData) return null;

  return createObject({
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    kind: "browserPreview",
    name: input.name?.trim() || `${asset.ideData.title} Preview`,
    x: input.x ?? 120,
    y: input.y ?? 120,
    width: input.width ?? 640,
    height: input.height ?? 360,
    assetId: asset.localId,
    metadata: {
      ideAssetId: asset.localId,
      previewHtml: asset.ideData.previewHtml ?? asset.ideData.runtime?.previewHtml ?? null,
    },
  });
}

/**
 * Creates a console object linked to an IDE asset.
 */
export async function placeConsoleObject(input: PlaceIdeObjectInput) {
  const asset = await getIdeAsset(input.assetId);
  if (!asset || !asset.ideData) return null;

  return createObject({
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    kind: "console",
    name: input.name?.trim() || `${asset.ideData.title} Console`,
    x: input.x ?? 120,
    y: input.y ?? 520,
    width: input.width ?? 640,
    height: input.height ?? 180,
    assetId: asset.localId,
    metadata: {
      ideAssetId: asset.localId,
      consoleEntries: asset.ideData.runtime?.consoleEntries ?? [],
    },
  });
}

/**
 * Adds a starter file to an IDE asset.
 */
export async function addIdeFile(assetId: string, input: AddIdeFileInput) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const file = normalizeIdeFile(input, input.orderIndex ?? data.starterFiles.length);
  data.starterFiles = [...data.starterFiles, file].sort((a, b) => a.orderIndex - b.orderIndex);
  data.activeFileId = data.activeFileId ?? file.id;

  return saveIdeAsset(asset, data, `Added IDE file ${file.name}`, asset.ideData);
}

/**
 * Updates one starter file inside an IDE asset.
 */
export async function updateIdeFile(assetId: string, fileId: string, updates: UpdateIdeFileInput) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const file = data.starterFiles.find((item) => item.id === fileId);
  if (!file || file.readonly) return null;

  Object.assign(file, {
    ...updates,
    name: updates.name?.trim() || file.name,
    language: updates.language ?? (updates.name ? inferLanguageFromName(updates.name) : file.language),
  });

  data.starterFiles = data.starterFiles.sort((a, b) => a.orderIndex - b.orderIndex);
  return saveIdeAsset(asset, data, `Updated IDE file ${file.name}`, asset.ideData);
}

/**
 * Deletes one starter file from an IDE asset.
 */
export async function deleteIdeFile(assetId: string, fileId: string) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const file = data.starterFiles.find((item) => item.id === fileId);
  if (!file || file.readonly) return null;

  data.starterFiles = data.starterFiles.filter((item) => item.id !== fileId);
  if (data.activeFileId === fileId) data.activeFileId = data.starterFiles[0]?.id ?? null;

  return saveIdeAsset(asset, data, `Deleted IDE file ${file.name}`, asset.ideData);
}

/**
 * Reorders IDE files and normalizes orderIndex.
 */
export async function reorderIdeFiles(assetId: string, orderedFileIds: string[]) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const order = new Map(orderedFileIds.map((fileId, index) => [fileId, index]));

  data.starterFiles = data.starterFiles
    .map((file, index) => ({
      ...file,
      orderIndex: order.get(file.id) ?? orderedFileIds.length + index,
    }))
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((file, index) => ({ ...file, orderIndex: index }));

  return saveIdeAsset(asset, data, "Reordered IDE files", asset.ideData);
}

/**
 * Sets the active editor file.
 */
export async function setActiveIdeFile(assetId: string, fileId: string | null) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  if (fileId && !data.starterFiles.some((file) => file.id === fileId)) return null;
  data.activeFileId = fileId;

  return saveIdeAsset(asset, data, "Changed active IDE file", asset.ideData);
}

/**
 * Adds a test case to an IDE asset.
 */
export async function addIdeTest(assetId: string, test: Omit<StudioIdeTest, "id"> & { id?: string }) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const nextTest: StudioIdeTest = {
    id: test.id ?? id("ide_test"),
    label: test.label,
    description: test.description ?? null,
    expectedOutput: test.expectedOutput ?? null,
    testCode: test.testCode ?? null,
    points: test.points ?? 1,
  };

  data.tests = [...(data.tests ?? []), nextTest];
  return saveIdeAsset(asset, data, `Added IDE test ${nextTest.label}`, asset.ideData);
}

/**
 * Removes a test case from an IDE asset.
 */
export async function deleteIdeTest(assetId: string, testId: string) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  data.tests = (data.tests ?? []).filter((test) => test.id !== testId);

  return saveIdeAsset(asset, data, "Deleted IDE test", asset.ideData);
}

/**
 * Runs the lightweight local browser preview.
 *
 * This does not execute code inside this module. It only composes preview HTML
 * from HTML/CSS/JS files so the renderer can load it safely in its own sandbox.
 */
export async function runIdePreview(assetId: string, options: RunIdeOptions = {}) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const runtime = data.runtime ?? createRuntime("idle");
  const previewHtml = composeBrowserPreview(data.starterFiles);
  const entries = options.clearConsole ? [] : runtime.consoleEntries ?? [];

  const nextRuntime: StudioIdeRuntimeData = {
    ...runtime,
    status: "success",
    previewHtml,
    lastRunAt: now(),
    lastError: null,
    consoleEntries: [
      ...entries,
      consoleEntry("info", `Preview generated for ${data.title}`),
    ],
  };

  data.previewHtml = previewHtml;
  data.consoleOutput = nextRuntime.consoleEntries?.map((entry) => entry.message).join("\n") ?? "";
  data.runtime = nextRuntime;

  const next = await saveIdeAsset(asset, data, `Ran IDE preview ${data.title}`, asset.ideData);
  await syncIdeLinkedObjects(asset.localId, data);
  return next;
}

/**
 * Marks an IDE run as failed and stores the error message.
 */
export async function failIdeRun(assetId: string, errorMessage: string) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const runtime = data.runtime ?? createRuntime("idle");

  data.runtime = {
    ...runtime,
    status: "failed",
    lastRunAt: now(),
    lastError: errorMessage,
    consoleEntries: [
      ...(runtime.consoleEntries ?? []),
      consoleEntry("error", errorMessage),
    ],
  };
  data.consoleOutput = data.runtime.consoleEntries?.map((entry) => entry.message).join("\n") ?? "";

  const next = await saveIdeAsset(asset, data, `IDE run failed ${data.title}`, asset.ideData);
  await syncIdeLinkedObjects(asset.localId, data);
  return next;
}

/**
 * Appends one console entry to an IDE asset.
 */
export async function appendIdeConsoleEntry(
  assetId: string,
  level: StudioIdeConsoleEntry["level"],
  message: string
) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const runtime = data.runtime ?? createRuntime("idle");
  const entries = [...(runtime.consoleEntries ?? []), consoleEntry(level, message)];

  data.runtime = {
    ...runtime,
    consoleEntries: entries,
  };
  data.consoleOutput = entries.map((entry) => entry.message).join("\n");

  const next = await saveIdeAsset(asset, data, "Updated IDE console", asset.ideData);
  await syncIdeLinkedObjects(asset.localId, data);
  return next;
}

/**
 * Clears IDE console output.
 */
export async function clearIdeConsole(assetId: string) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  const runtime = data.runtime ?? createRuntime("idle");

  data.runtime = {
    ...runtime,
    consoleEntries: [],
    lastError: null,
  };
  data.consoleOutput = "";

  const next = await saveIdeAsset(asset, data, "Cleared IDE console", asset.ideData);
  await syncIdeLinkedObjects(asset.localId, data);
  return next;
}

/**
 * Resets runtime output while keeping source files unchanged.
 */
export async function resetIdeRuntime(assetId: string) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData) return null;

  const data = cloneIdeData(asset.ideData);
  data.runtime = createRuntime("idle");
  data.consoleOutput = "";
  data.previewHtml = null;

  const next = await saveIdeAsset(asset, data, `Reset IDE ${data.title}`, asset.ideData);
  await syncIdeLinkedObjects(asset.localId, data);
  return next;
}

/**
 * Resets starter files back to solution files when allowed.
 */
export async function resetIdeToSolution(assetId: string) {
  const asset = await getIdeAsset(assetId);
  if (!asset || !asset.ideData?.allowSolutionReveal || !asset.ideData.solutionFiles?.length) return null;

  const data = cloneIdeData(asset.ideData);
  const solutionFiles = data.solutionFiles ?? [];

  data.starterFiles = solutionFiles.map((file, index) => ({...file, id: id("ide_file"), orderIndex: index,}));
  data.activeFileId = data.starterFiles[0]?.id ?? null;
  data.runtime = createRuntime("idle");
  data.consoleOutput = "";
  data.previewHtml = null;

  return saveIdeAsset(asset, data, `Reset IDE files ${data.title}`, asset.ideData);
}

/**
 * Finds IDE objects linked to an IDE asset.
 */
export async function listIdeLinkedObjects(assetId: string) {
  const rows = await studioDb.canvasObjects.where("assetId").equals(assetId).toArray();
  return rows.filter(
    (object) =>
      !object.isDeleted &&
      (object.kind === "ide" || object.kind === "browserPreview" || object.kind === "console")
  );
}

/**
 * Synchronizes display metadata on IDE, preview and console objects.
 */
export async function syncIdeLinkedObjects(assetId: string, ideData?: StudioIdeAssetData) {
  const asset = await getIdeAsset(assetId);
  const data = ideData ?? asset?.ideData;
  if (!asset || !data) return 0;

  const objects = await listIdeLinkedObjects(assetId);
  const timestamp = now();

  await studioDb.transaction("rw", [studioDb.canvasObjects], async () => {
    await Promise.all(
      objects.map((object) =>
        studioDb.canvasObjects.update(object.localId, {
          updatedAt: timestamp,
          metadata: {
            ...(object.metadata ?? {}),
            ideAssetId: assetId,
            mode: data.mode,
            runMode: data.runMode,
            previewHtml: data.previewHtml ?? data.runtime?.previewHtml ?? null,
            consoleEntries: data.runtime?.consoleEntries ?? [],
            runStatus: data.runtime?.status ?? "idle",
            lastError: data.runtime?.lastError ?? null,
          },
        })
      )
    );
  });

  await touchProject(asset.projectId);
  return objects.length;
}

/**
 * Updates display options for an IDE canvas object only.
 */
export async function updateIdeObjectDisplay(
  objectId: string,
  updates: Pick<StudioCanvasObject, "name" | "width" | "height" | "x" | "y" | "hidden" | "locked"> & {
    metadata?: Record<string, unknown>;
  }
) {
  return updateObject(objectId, updates);
}

/**
 * Returns a compact IDE dashboard summary for a project.
 */
export async function getIdeSummary(projectId: string) {
  const assets = await listIdeAssets(projectId);
  const assetIds = new Set(assets.map((asset) => asset.localId));
  const objects = (await studioDb.canvasObjects.where("projectId").equals(projectId).toArray()).filter(
    (object) => !object.isDeleted && object.assetId && assetIds.has(object.assetId)
  );

  const byStatus = assets.reduce<Record<string, number>>((acc, asset) => {
    const status = asset.ideData?.runtime?.status ?? "idle";
    acc[status] = (acc[status] ?? 0) + 1;
    return acc;
  }, {});

  return {
    assets: assets.length,
    objects: objects.length,
    running: byStatus.running ?? 0,
    success: byStatus.success ?? 0,
    failed: byStatus.failed ?? 0,
    idle: byStatus.idle ?? 0,
  };
}
