import { studioDb } from "../db";
import type {
  StudioAIRevision,
  StudioAnimation,
  StudioArtboard,
  StudioAsset,
  StudioCanvasObject,
  StudioComponentDefinition,
  StudioExportJob,
  StudioHistoryEntry,
  StudioImportJob,
  StudioInteraction,
  StudioKeyframe,
  StudioLayer,
  StudioMasterPage,
  StudioNamedStyle,
  StudioPlugin,
  StudioProject,
  StudioProjectKind,
  StudioScene,
  StudioTemplate,
  StudioTheme,
  StudioTimelineItem,
  StudioTimelineTrack,
  StudioVariable,
} from "../types";
import { addHistory } from "./history";
import { base, now } from "./helpers";
import { createProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Templates
 * =============================================================================
 *
 * Template utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating reusable templates from complete projects.
 * - Creating lightweight custom templates from supplied project snapshots.
 * - Listing, searching, updating, soft-deleting and restoring templates.
 * - Instantiating a template into a brand-new local project.
 * - Exporting/importing template records as serializable JSON.
 *
 * IMPORTANT
 * - Templates store snapshots, not live references.
 * - A project created from a template receives fresh localIds for all supported
 *   records so it does not mutate or collide with the source project.
 * - Scene/page/slide/level-specific template insertion can later be added on top
 *   of this same snapshot format.
 * - Heavy gallery/marketplace logic should stay outside this local module.
 * =============================================================================
 */

export interface StudioProjectTemplateSnapshot {
  version: 1;
  kind: "project";
  capturedAt: number;
  project: StudioProject;
  themes: StudioTheme[];
  scenes: StudioScene[];
  artboards: StudioArtboard[];
  layers: StudioLayer[];
  namedStyles: StudioNamedStyle[];
  masterPages: StudioMasterPage[];
  components: StudioComponentDefinition[];
  canvasObjects: StudioCanvasObject[];
  assets: StudioAsset[];
  timelineTracks: StudioTimelineTrack[];
  timelineItems: StudioTimelineItem[];
  keyframes: StudioKeyframe[];
  animations: StudioAnimation[];
  interactions: StudioInteraction[];
  variables: StudioVariable[];
  importJobs?: StudioImportJob[];
  exportJobs?: StudioExportJob[];
  plugins?: StudioPlugin[];
  aiRevisions?: StudioAIRevision[];
  historyEntries?: StudioHistoryEntry[];
}

export interface CreateTemplateInput {
  name: string;
  kind: StudioProjectKind;
  description?: string | null;
  thumbnailDataUrl?: string | null;
  projectSnapshot: unknown;
  tags?: string[];
}

export interface CreateTemplateFromProjectOptions {
  name?: string;
  description?: string | null;
  thumbnailDataUrl?: string | null;
  tags?: string[];
  includeAssets?: boolean;
  includeHistory?: boolean;
  includeJobs?: boolean;
  includeAiRevisions?: boolean;
  includePlugins?: boolean;
}

export interface UpdateTemplateInput {
  name?: string;
  kind?: StudioProjectKind;
  description?: string | null;
  thumbnailDataUrl?: string | null;
  projectSnapshot?: unknown;
  tags?: string[];
}

export interface InstantiateTemplateOptions {
  name?: string;
  description?: string | null;
  thumbnailDataUrl?: string | null;
  openFirstScene?: boolean;
}

type CloneableProjectRow = {
  localId: string;
  projectId?: string | null;
  sceneId?: string | null;
  artboardId?: string | null;
  layerId?: string | null;
  objectId?: string | null;
  assetId?: string | null;
  trackId?: string | null;
  masterId?: string | null;
  componentId?: string | null;
  componentInstanceId?: string | null;
  sourceObjectId?: string | null;
  parentLayerId?: string | null;
  parentObjectId?: string | null;
  targetSceneId?: string | null;
  targetObjectId?: string | null;
  activeSceneId?: string | null;
  activeArtboardId?: string | null;
  activeThemeId?: string | null;
  keyframeIds?: string[];
  motionPathObjectId?: string | null;
  outputAssetId?: string | null;
  generatedObjectIds?: string[];
  createdAt: number;
  updatedAt: number;
  isDeleted?: boolean;
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizeTags(tags: string[] = []) {
  return Array.from(
    new Set(
      tags
        .map((tag) => tag.trim())
        .filter(Boolean)
        .map((tag) => tag.toLowerCase())
    )
  );
}

function isProjectTemplateSnapshot(value: unknown): value is StudioProjectTemplateSnapshot {
  const snapshot = value as Partial<StudioProjectTemplateSnapshot> | null;
  return Boolean(
    snapshot &&
      snapshot.version === 1 &&
      snapshot.kind === "project" &&
      snapshot.project &&
      Array.isArray(snapshot.scenes) &&
      Array.isArray(snapshot.canvasObjects)
  );
}

function newLocalId(prefix: string, oldId: string, idMap: Map<string, string>) {
  const existing = idMap.get(oldId);
  if (existing) return existing;

  const next = base(prefix).localId;
  idMap.set(oldId, next);
  return next;
}

function remapId(value: string | null | undefined, idMap: Map<string, string>) {
  if (!value) return value ?? null;
  return idMap.get(value) ?? value;
}

function remapIds(values: string[] | undefined, idMap: Map<string, string>) {
  return values?.map((value) => remapId(value, idMap)).filter(Boolean) as string[] | undefined;
}

function cloneProjectRow<T extends CloneableProjectRow>(
  row: T,
  input: {
    projectId: string;
    idMap: Map<string, string>;
    prefix: string;
    timestamp: number;
  }
): T {
  const localId = newLocalId(input.prefix, row.localId, input.idMap);

  return {
    ...clone(row),
    localId,
    projectId: input.projectId,
    sceneId: remapId(row.sceneId, input.idMap),
    artboardId: remapId(row.artboardId, input.idMap),
    layerId: remapId(row.layerId, input.idMap),
    objectId: remapId(row.objectId, input.idMap),
    assetId: remapId(row.assetId, input.idMap),
    trackId: remapId(row.trackId, input.idMap),
    masterId: remapId(row.masterId, input.idMap),
    componentId: remapId(row.componentId, input.idMap),
    componentInstanceId: remapId(row.componentInstanceId, input.idMap),
    sourceObjectId: remapId(row.sourceObjectId, input.idMap),
    parentLayerId: remapId(row.parentLayerId, input.idMap),
    parentObjectId: remapId(row.parentObjectId, input.idMap),
    targetSceneId: remapId(row.targetSceneId, input.idMap),
    targetObjectId: remapId(row.targetObjectId, input.idMap),
    activeSceneId: remapId(row.activeSceneId, input.idMap),
    activeArtboardId: remapId(row.activeArtboardId, input.idMap),
    activeThemeId: remapId(row.activeThemeId, input.idMap),
    keyframeIds: remapIds(row.keyframeIds, input.idMap),
    motionPathObjectId: remapId(row.motionPathObjectId, input.idMap),
    outputAssetId: remapId(row.outputAssetId, input.idMap),
    generatedObjectIds: remapIds(row.generatedObjectIds, input.idMap),
    createdAt: input.timestamp,
    updatedAt: input.timestamp,
    isDeleted: false,
  } as T;
}

/**
 * Creates one template from an already prepared project snapshot.
 */
export async function createTemplate(input: CreateTemplateInput) {
  const template: StudioTemplate = {
    ...base("template"),
    name: input.name.trim() || "Untitled Template",
    kind: input.kind,
    description: input.description ?? null,
    thumbnailDataUrl: input.thumbnailDataUrl ?? null,
    projectSnapshot: input.projectSnapshot,
    tags: normalizeTags(input.tags),
  };

  await studioDb.templates.put(template);
  return template;
}

/**
 * Reads all local records needed to turn a project into a reusable template.
 */
export async function buildProjectTemplateSnapshot(
  projectId: string,
  options: CreateTemplateFromProjectOptions = {}
): Promise<StudioProjectTemplateSnapshot | null> {
  const project = await studioDb.projects.get(projectId);
  if (!project || project.isDeleted) return null;

  const [
    themes,
    scenes,
    artboards,
    layers,
    namedStyles,
    masterPages,
    components,
    canvasObjects,
    assets,
    timelineTracks,
    timelineItems,
    keyframes,
    animations,
    interactions,
    variables,
    importJobs,
    exportJobs,
    plugins,
    aiRevisions,
    historyEntries,
  ] = await Promise.all([
    studioDb.themes.where("projectId").equals(projectId).toArray(),
    studioDb.scenes.where("projectId").equals(projectId).toArray(),
    studioDb.artboards.where("projectId").equals(projectId).toArray(),
    studioDb.layers.where("projectId").equals(projectId).toArray(),
    studioDb.namedStyles.where("projectId").equals(projectId).toArray(),
    studioDb.masterPages.where("projectId").equals(projectId).toArray(),
    studioDb.components.where("projectId").equals(projectId).toArray(),
    studioDb.canvasObjects.where("projectId").equals(projectId).toArray(),
    options.includeAssets === false
      ? Promise.resolve([] as StudioAsset[])
      : studioDb.assets.where("projectId").equals(projectId).toArray(),
    studioDb.timelineTracks.where("projectId").equals(projectId).toArray(),
    studioDb.timelineItems.where("projectId").equals(projectId).toArray(),
    studioDb.keyframes.where("projectId").equals(projectId).toArray(),
    studioDb.animations.where("projectId").equals(projectId).toArray(),
    studioDb.interactions.where("projectId").equals(projectId).toArray(),
    studioDb.variables.where("projectId").equals(projectId).toArray(),
    options.includeJobs
      ? studioDb.importJobs.where("projectId").equals(projectId).toArray()
      : Promise.resolve([] as StudioImportJob[]),
    options.includeJobs
      ? studioDb.exportJobs.where("projectId").equals(projectId).toArray()
      : Promise.resolve([] as StudioExportJob[]),
    options.includePlugins
      ? studioDb.plugins.where("projectId").equals(projectId).toArray()
      : Promise.resolve([] as StudioPlugin[]),
    options.includeAiRevisions
      ? studioDb.aiRevisions.where("projectId").equals(projectId).toArray()
      : Promise.resolve([] as StudioAIRevision[]),
    options.includeHistory
      ? studioDb.historyEntries.where("projectId").equals(projectId).toArray()
      : Promise.resolve([] as StudioHistoryEntry[]),
  ]);

  return {
    version: 1,
    kind: "project",
    capturedAt: now(),
    project: clone(project),
    themes: themes.filter((row) => !row.isDeleted).map(clone),
    scenes: scenes.filter((row) => !row.isDeleted).map(clone),
    artboards: artboards.filter((row) => !row.isDeleted).map(clone),
    layers: layers.filter((row) => !row.isDeleted).map(clone),
    namedStyles: namedStyles.filter((row) => !row.isDeleted).map(clone),
    masterPages: masterPages.filter((row) => !row.isDeleted).map(clone),
    components: components.filter((row) => !row.isDeleted).map(clone),
    canvasObjects: canvasObjects.filter((row) => !row.isDeleted).map(clone),
    assets: assets.filter((row) => !row.isDeleted).map(clone),
    timelineTracks: timelineTracks.filter((row) => !row.isDeleted).map(clone),
    timelineItems: timelineItems.filter((row) => !row.isDeleted).map(clone),
    keyframes: keyframes.filter((row) => !row.isDeleted).map(clone),
    animations: animations.filter((row) => !row.isDeleted).map(clone),
    interactions: interactions.filter((row) => !row.isDeleted).map(clone),
    variables: variables.filter((row) => !row.isDeleted).map(clone),
    importJobs: importJobs.filter((row) => !row.isDeleted).map(clone),
    exportJobs: exportJobs.filter((row) => !row.isDeleted).map(clone),
    plugins: plugins.filter((row) => !row.isDeleted).map(clone),
    aiRevisions: aiRevisions.filter((row) => !row.isDeleted).map(clone),
    historyEntries: historyEntries.filter((row) => !row.isDeleted).map(clone),
  };
}

/**
 * Saves a complete project as a reusable local template.
 */
export async function createTemplateFromProject(
  projectId: string,
  options: CreateTemplateFromProjectOptions = {}
) {
  const snapshot = await buildProjectTemplateSnapshot(projectId, options);
  if (!snapshot) return null;

  const template = await createTemplate({
    name: options.name?.trim() || `${snapshot.project.name} Template`,
    kind: snapshot.project.kind,
    description: options.description ?? snapshot.project.description ?? null,
    thumbnailDataUrl: options.thumbnailDataUrl ?? snapshot.project.thumbnailDataUrl ?? null,
    projectSnapshot: snapshot,
    tags: options.tags ?? [snapshot.project.kind],
  });

  await addHistory({
    projectId,
    sceneId: snapshot.project.activeSceneId ?? null,
    operation: "create",
    label: `Saved template ${template.name}`,
    after: template,
  });

  return template;
}

/**
 * Gets one active template by local id.
 */
export async function getTemplate(templateId: string) {
  const template = await studioDb.templates.get(templateId);
  return template && !template.isDeleted ? template : null;
}

/**
 * Gets one template even when it is soft-deleted.
 */
export async function getTemplateIncludingDeleted(templateId: string) {
  return (await studioDb.templates.get(templateId)) ?? null;
}

/**
 * Lists active templates, newest first.
 */
export async function listTemplates(kind?: StudioProjectKind) {
  const rows = kind
    ? await studioDb.templates.where("kind").equals(kind).toArray()
    : await studioDb.templates.toArray();

  return rows
    .filter((template) => !template.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Lists templates that have been soft-deleted.
 */
export async function listDeletedTemplates() {
  const rows = await studioDb.templates.toArray();

  return rows
    .filter((template) => template.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Searches active templates by name, kind, description or tag.
 */
export async function searchTemplates(query: string, kind?: StudioProjectKind) {
  const normalized = query.trim().toLowerCase();
  const templates = await listTemplates(kind);
  if (!normalized) return templates;

  return templates.filter((template) => {
    return (
      template.name.toLowerCase().includes(normalized) ||
      template.kind.toLowerCase().includes(normalized) ||
      template.description?.toLowerCase().includes(normalized) ||
      template.tags?.some((tag) => tag.toLowerCase().includes(normalized))
    );
  });
}

/**
 * Updates template metadata or replaces its stored snapshot.
 */
export async function updateTemplate(templateId: string, updates: UpdateTemplateInput) {
  const before = await getTemplate(templateId);
  if (!before) return null;

  const next: StudioTemplate = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    description: updates.description ?? before.description ?? null,
    thumbnailDataUrl: updates.thumbnailDataUrl ?? before.thumbnailDataUrl ?? null,
    tags: updates.tags ? normalizeTags(updates.tags) : before.tags,
    updatedAt: now(),
  };

  await studioDb.templates.put(next);
  return next;
}

/**
 * Soft-deletes one template while keeping it restorable.
 */
export async function softDeleteTemplate(templateId: string) {
  const before = await getTemplate(templateId);
  if (!before) return null;

  const next: StudioTemplate = {
    ...before,
    isDeleted: true,
    updatedAt: now(),
  };

  await studioDb.templates.put(next);
  return next;
}

/**
 * Restores a soft-deleted template.
 */
export async function restoreTemplate(templateId: string) {
  const before = await getTemplateIncludingDeleted(templateId);
  if (!before) return null;

  const next: StudioTemplate = {
    ...before,
    isDeleted: false,
    updatedAt: now(),
  };

  await studioDb.templates.put(next);
  return next;
}

/**
 * Permanently removes one template from local IndexedDB.
 */
export async function deleteTemplatePermanently(templateId: string) {
  await studioDb.templates.delete(templateId);
  return { deleted: true, templateId };
}

/**
 * Creates a new local project from a saved project template.
 */
export async function createProjectFromTemplate(
  templateId: string,
  options: InstantiateTemplateOptions = {}
) {
  const template = await getTemplate(templateId);
  if (!template) return null;

  const snapshot = template.projectSnapshot;

  if (!isProjectTemplateSnapshot(snapshot)) {
    const starter = await createProject({
      name: options.name?.trim() || template.name,
      kind: template.kind,
      description: options.description ?? template.description ?? null,
      thumbnailDataUrl: options.thumbnailDataUrl ?? template.thumbnailDataUrl ?? null,
      settings: { templateId },
    });

    return starter.project;
  }

  const timestamp = now();
  const idMap = new Map<string, string>();
  const projectId = newLocalId("project", snapshot.project.localId, idMap);

  const project: StudioProject = {
    ...clone(snapshot.project),
    localId: projectId,
    name: options.name?.trim() || snapshot.project.name || template.name,
    description: options.description ?? snapshot.project.description ?? template.description ?? null,
    thumbnailDataUrl:
      options.thumbnailDataUrl ?? snapshot.project.thumbnailDataUrl ?? template.thumbnailDataUrl ?? null,
    activeSceneId: remapId(snapshot.project.activeSceneId, idMap),
    activeArtboardId: remapId(snapshot.project.activeArtboardId, idMap),
    activeThemeId: remapId(snapshot.project.activeThemeId, idMap),
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
    settings: {
      ...(snapshot.project.settings ?? {}),
      createdFromTemplateId: template.localId,
      createdFromTemplateName: template.name,
    },
  };

  const cloneInput = { projectId, idMap, timestamp };

  const themes = snapshot.themes.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "theme" }));
  const scenes = snapshot.scenes.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "scene" }));
  const artboards = snapshot.artboards.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "artboard" }));
  const layers = snapshot.layers.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "layer" }));
  const namedStyles = snapshot.namedStyles.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "style" }));
  const masterPages = snapshot.masterPages.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "master" }));
  const components = snapshot.components.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "component" }));
  const assets = snapshot.assets.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "asset" }));
  const objects = snapshot.canvasObjects.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "object" }));
  const tracks = snapshot.timelineTracks.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "track" }));
  const items = snapshot.timelineItems.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "timeline" }));
  const keyframes = snapshot.keyframes.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "keyframe" }));
  const animations = snapshot.animations.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "animation" }));
  const interactions = snapshot.interactions.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "interaction" }));
  const variables = snapshot.variables.map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "variable" }));
  const importJobs = (snapshot.importJobs ?? []).map((row) =>
    cloneProjectRow(row, { ...cloneInput, prefix: "import" })
  );
  const exportJobs = (snapshot.exportJobs ?? []).map((row) =>
    cloneProjectRow(row, { ...cloneInput, prefix: "export" })
  );
  const plugins = (snapshot.plugins ?? []).map((row) => cloneProjectRow(row, { ...cloneInput, prefix: "plugin" }));
  const aiRevisions = (snapshot.aiRevisions ?? []).map((row) =>
    cloneProjectRow(row, { ...cloneInput, prefix: "ai" })
  );

  project.activeSceneId = remapId(snapshot.project.activeSceneId, idMap);
  project.activeArtboardId = remapId(snapshot.project.activeArtboardId, idMap);
  project.activeThemeId = remapId(snapshot.project.activeThemeId, idMap);

  if (options.openFirstScene && scenes[0]) {
    project.activeSceneId = scenes[0].localId;
    project.activeArtboardId = artboards.find((artboard) => artboard.sceneId === scenes[0].localId)?.localId ?? null;
  }

  await studioDb.transaction(
    "rw",
    [
      studioDb.projects,
      studioDb.themes,
      studioDb.scenes,
      studioDb.artboards,
      studioDb.layers,
      studioDb.namedStyles,
      studioDb.masterPages,
      studioDb.components,
      studioDb.assets,
      studioDb.canvasObjects,
      studioDb.timelineTracks,
      studioDb.timelineItems,
      studioDb.keyframes,
      studioDb.animations,
      studioDb.interactions,
      studioDb.variables,
      studioDb.importJobs,
      studioDb.exportJobs,
      studioDb.plugins,
      studioDb.aiRevisions,
    ],
    async () => {
      await studioDb.projects.put(project);
      await studioDb.themes.bulkPut(themes);
      await studioDb.scenes.bulkPut(scenes);
      await studioDb.artboards.bulkPut(artboards);
      await studioDb.layers.bulkPut(layers);
      await studioDb.namedStyles.bulkPut(namedStyles);
      await studioDb.masterPages.bulkPut(masterPages);
      await studioDb.components.bulkPut(components);
      await studioDb.assets.bulkPut(assets);
      await studioDb.canvasObjects.bulkPut(objects);
      await studioDb.timelineTracks.bulkPut(tracks);
      await studioDb.timelineItems.bulkPut(items);
      await studioDb.keyframes.bulkPut(keyframes);
      await studioDb.animations.bulkPut(animations);
      await studioDb.interactions.bulkPut(interactions);
      await studioDb.variables.bulkPut(variables);
      await studioDb.importJobs.bulkPut(importJobs);
      await studioDb.exportJobs.bulkPut(exportJobs);
      await studioDb.plugins.bulkPut(plugins);
      await studioDb.aiRevisions.bulkPut(aiRevisions);
    }
  );

  await addHistory({
    projectId: project.localId,
    sceneId: project.activeSceneId ?? null,
    operation: "create",
    label: `Created project from template ${template.name}`,
    after: project,
    metadata: { templateId: template.localId },
  });

  return project;
}

/**
 * Exports a template as JSON-safe data for download or sharing.
 */
export async function exportTemplateJson(templateId: string) {
  const template = await getTemplate(templateId);
  if (!template) return null;

  return {
    format: "eleeveon-studio-template",
    version: 1,
    exportedAt: now(),
    template: clone(template),
  };
}

/**
 * Imports a previously exported template JSON payload.
 */
export async function importTemplateJson(payload: unknown) {
  const data = payload as {
    format?: string;
    version?: number;
    template?: StudioTemplate;
  };

  if (data.format !== "eleeveon-studio-template" || !data.template) {
    throw new Error("Invalid Eleeveon Studio template payload.");
  }

  const template: StudioTemplate = {
    ...clone(data.template),
    localId: base("template").localId,
    createdAt: now(),
    updatedAt: now(),
    isDeleted: false,
    tags: normalizeTags(data.template.tags),
  };

  await studioDb.templates.put(template);
  return template;
}

/**
 * Creates a small template gallery summary for dashboards and side panels.
 */
export async function templateGallerySummary(kind?: StudioProjectKind) {
  const templates = await listTemplates(kind);

  return {
    total: templates.length,
    byKind: templates.reduce<Record<string, number>>((acc, template) => {
      acc[template.kind] = (acc[template.kind] ?? 0) + 1;
      return acc;
    }, {}),
    recent: templates.slice(0, 12),
  };
}
