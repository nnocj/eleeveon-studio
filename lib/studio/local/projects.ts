import { studioDb } from "../db";
import type {
  StudioArtboard,
  StudioLayer,
  StudioProject,
  StudioProjectKind,
  StudioScene,
  StudioTheme,
} from "../types";
import { addHistory } from "./history";
import { base, defaultLayout, now } from "./helpers";
import { defaultsForKind, singleSceneLabelForKind } from "../modules";

/**
 * =============================================================================
 * Eleeveon Studio Local Projects
 * =============================================================================
 *
 * Project utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating local projects.
 * - Creating the starter scene, artboard, base layer and default theme.
 * - Opening and updating projects.
 * - Listing active/deleted projects.
 * - Soft-deleting, restoring and permanently deleting projects.
 * - Duplicating a project with its main local records.
 *
 * IMPORTANT
 * - This file may import studioDb.
 * - Keep object/table/spreadsheet/chart-specific creation in their own modules.
 * - Project creation should stay lightweight and only create the minimum records
 *   needed to open a useful workspace.
 * =============================================================================
 */

export interface CreateProjectInput {
  name: string;
  kind: StudioProjectKind;
  description?: string | null;
  width?: number;
  height?: number;
  fps?: number;
  durationMs?: number;
  background?: string;
  thumbnailDataUrl?: string | null;
  settings?: Record<string, unknown>;
}

export interface UpdateProjectInput {
  name?: string;
  kind?: StudioProjectKind;
  description?: string | null;
  thumbnailDataUrl?: string | null;
  activeSceneId?: string | null;
  activeArtboardId?: string | null;
  activeThemeId?: string | null;
  width?: number;
  height?: number;
  fps?: number;
  durationMs?: number;
  layout?: StudioProject["layout"];
  runtimeVariables?: StudioProject["runtimeVariables"];
  importData?: StudioProject["importData"];
  settings?: Record<string, unknown>;
}

export interface DuplicateProjectOptions {
  name?: string;
  includeHistory?: boolean;
  includeJobs?: boolean;
}

function defaultTheme(projectId: string): StudioTheme {
  return {
    ...base("theme"),
    projectId,
    name: "Default Theme",
    fontHeading: "Inter",
    fontBody: "Inter",
    colors: [
      { id: "primary", name: "Primary", value: "#f59e0b" },
      { id: "text", name: "Text", value: "#111827" },
      { id: "background", name: "Background", value: "#ffffff" },
    ],
    defaultTextStyle: {
      fontFamily: "Inter",
      fontSize: 16,
      color: "#111827",
      lineHeight: 1.5,
    },
  };
}

function starterScene(project: StudioProject, orderIndex = 0): StudioScene {
  const label = singleSceneLabelForKind(project.kind) || "Scene";

  return {
    ...base("scene"),
    projectId: project.localId,
    name: `${label} ${orderIndex + 1}`,
    orderIndex,
    width: project.width,
    height: project.height,
    durationMs: project.durationMs,
    background: "#ffffff",
    layout: project.layout,
    runtimeVariables: [],
    notes: null,
    settings: {},
  };
}

function starterArtboard(project: StudioProject, scene: StudioScene): StudioArtboard {
  return {
    ...base("artboard"),
    projectId: project.localId,
    sceneId: scene.localId,
    name: scene.name,
    orderIndex: 0,
    x: 0,
    y: 0,
    width: scene.width,
    height: scene.height,
    background: scene.background,
    layout: scene.layout,
    masterId: null,
    thumbnailDataUrl: null,
  };
}

function starterLayer(
  project: StudioProject,
  scene: StudioScene,
  artboard: StudioArtboard
): StudioLayer {
  return {
    ...base("layer"),
    projectId: project.localId,
    sceneId: scene.localId,
    artboardId: artboard.localId,
    parentLayerId: null,
    name: "Layer 1",
    orderIndex: 0,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: "normal",
    color: null,
  };
}

/**
 * Creates a complete starter project that can be opened immediately.
 */
export async function createProject(input: CreateProjectInput) {
  const defaults = defaultsForKind(input.kind);
  const width = input.width ?? defaults.width;
  const height = input.height ?? defaults.height;

  const project: StudioProject = {
    ...base("project"),
    name: input.name.trim() || `Untitled ${defaults.label}`,
    kind: input.kind,
    description: input.description ?? null,
    thumbnailDataUrl: input.thumbnailDataUrl ?? null,
    activeSceneId: null,
    activeArtboardId: null,
    activeThemeId: null,
    width,
    height,
    fps: input.fps ?? defaults.fps,
    durationMs: input.durationMs ?? defaults.durationMs,
    layout: defaultLayout(width, height),
    runtimeVariables: [],
    importData: null,
    settings: {
      suggestedExports: defaults.suggestedExports,
      starterObjects: defaults.starterObjects,
      recommendedAssets: defaults.recommendedAssets,
      ...input.settings,
    },
  };

  const theme = defaultTheme(project.localId);
  const scene = starterScene(project);
  const artboard = starterArtboard(project, scene);
  const layer = starterLayer(project, scene, artboard);

  project.activeSceneId = scene.localId;
  project.activeArtboardId = artboard.localId;
  project.activeThemeId = theme.localId;

  await studioDb.transaction(
    "rw",
    studioDb.projects,
    studioDb.themes,
    studioDb.scenes,
    studioDb.artboards,
    studioDb.layers,
    async () => {
      await studioDb.projects.put(project);
      await studioDb.themes.put(theme);
      await studioDb.scenes.put(scene);
      await studioDb.artboards.put(artboard);
      await studioDb.layers.put(layer);
    }
  );

  await addHistory({
    projectId: project.localId,
    sceneId: scene.localId,
    operation: "create",
    label: `Created project ${project.name}`,
    after: project,
  });

  return { project, theme, scene, artboard, layer };
}

/**
 * Gets one active project by local id.
 */
export async function getProject(projectId: string) {
  const project = await studioDb.projects.get(projectId);
  return project && !project.isDeleted ? project : null;
}

/**
 * Gets one project even when it is soft-deleted.
 */
export async function getProjectIncludingDeleted(projectId: string) {
  return (await studioDb.projects.get(projectId)) ?? null;
}

/**
 * Lists active projects, newest first.
 */
export async function listProjects(kind?: StudioProjectKind) {
  const rows = kind
    ? await studioDb.projects.where("kind").equals(kind).toArray()
    : await studioDb.projects.toArray();

  return rows
    .filter((project) => !project.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Lists soft-deleted projects, newest first.
 */
export async function listDeletedProjects() {
  const rows = await studioDb.projects.toArray();

  return rows
    .filter((project) => project.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Searches active projects by name, description or kind.
 */
export async function searchProjects(query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return listProjects();

  const rows = await listProjects();

  return rows.filter((project) => {
    return (
      project.name.toLowerCase().includes(normalized) ||
      project.kind.toLowerCase().includes(normalized) ||
      project.description?.toLowerCase().includes(normalized)
    );
  });
}

/**
 * Updates one project and records history.
 */
export async function updateProject(
  projectId: string,
  updates: UpdateProjectInput
) {
  const before = await getProject(projectId);
  if (!before) return null;

  const timestamp = now();
  const next: StudioProject = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    updatedAt: timestamp,
  };

  await studioDb.projects.put(next);

  await addHistory({
    projectId,
    sceneId: next.activeSceneId ?? null,
    operation: "update",
    label: `Updated project ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Sets the currently active scene/artboard/theme for the editor workspace.
 */
export async function setActiveProjectWorkspace(input: {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
  themeId?: string | null;
}) {
  return updateProject(input.projectId, {
    activeSceneId: input.sceneId,
    activeArtboardId: input.artboardId,
    activeThemeId: input.themeId,
  });
}

/**
 * Touches a project after child-record edits so dashboards sort correctly.
 */
export async function touchProject(projectId: string) {
  const timestamp = now();

  await studioDb.projects.update(projectId, {
    updatedAt: timestamp,
  });

  return timestamp;
}

/**
 * Soft-deletes a project.
 *
 * Child rows are kept active for sync/audit and can be restored with the project.
 * Use deleteProjectPermanently for full local cleanup.
 */
export async function softDeleteProject(projectId: string) {
  const project = await getProject(projectId);
  if (!project) return null;

  const timestamp = now();
  const next: StudioProject = {
    ...project,
    isDeleted: true,
    updatedAt: timestamp,
  };

  await studioDb.projects.put(next);

  await addHistory({
    projectId,
    sceneId: project.activeSceneId ?? null,
    operation: "delete",
    label: `Deleted project ${project.name}`,
    before: project,
    after: next,
  });

  return next;
}

/**
 * Restores a soft-deleted project.
 */
export async function restoreProject(projectId: string) {
  const project = await getProjectIncludingDeleted(projectId);
  if (!project) return null;

  const timestamp = now();
  const next: StudioProject = {
    ...project,
    isDeleted: false,
    updatedAt: timestamp,
  };

  await studioDb.projects.put(next);

  await addHistory({
    projectId,
    sceneId: project.activeSceneId ?? null,
    operation: "update",
    label: `Restored project ${project.name}`,
    before: project,
    after: next,
  });

  return next;
}

function cloneRow<T extends { localId: string; projectId?: string; updatedAt: number; createdAt: number }>(
  row: T,
  projectId: string,
  idMap: Map<string, string>,
  prefix: string
): T {
  const timestamp = now();
  const localId = base(prefix).localId;
  idMap.set(row.localId, localId);

  return {
    ...row,
    localId,
    projectId,
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
  } as T;
}

function remapId(idValue: string | null | undefined, idMap: Map<string, string>) {
  return idValue ? idMap.get(idValue) ?? idValue : idValue ?? null;
}

/**
 * Duplicates a project and its main local records.
 */
export async function duplicateProject(
  projectId: string,
  options: DuplicateProjectOptions = {}
) {
  const source = await getProject(projectId);
  if (!source) return null;

  const idMap = new Map<string, string>();
  const timestamp = now();
  const nextProjectId = base("project").localId;
  idMap.set(source.localId, nextProjectId);

  const project: StudioProject = {
    ...source,
    localId: nextProjectId,
    name: options.name?.trim() || `${source.name} Copy`,
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
  };

  const [themes, scenes, artboards, layers, objects, assets, tracks, items, interactions, variables] =
    await Promise.all([
      studioDb.themes.where("projectId").equals(projectId).toArray(),
      studioDb.scenes.where("projectId").equals(projectId).toArray(),
      studioDb.artboards.where("projectId").equals(projectId).toArray(),
      studioDb.layers.where("projectId").equals(projectId).toArray(),
      studioDb.canvasObjects.where("projectId").equals(projectId).toArray(),
      studioDb.assets.where("projectId").equals(projectId).toArray(),
      studioDb.timelineTracks.where("projectId").equals(projectId).toArray(),
      studioDb.timelineItems.where("projectId").equals(projectId).toArray(),
      studioDb.interactions.where("projectId").equals(projectId).toArray(),
      studioDb.variables.where("projectId").equals(projectId).toArray(),
    ]);

  const clonedThemes = themes.map((row) => cloneRow(row, nextProjectId, idMap, "theme"));
  const clonedScenes = scenes.map((row) => cloneRow(row, nextProjectId, idMap, "scene"));
  const clonedArtboards = artboards.map((row) => cloneRow(row, nextProjectId, idMap, "artboard"));
  const clonedLayers = layers.map((row) => cloneRow(row, nextProjectId, idMap, "layer"));
  const clonedObjects = objects.map((row) => cloneRow(row, nextProjectId, idMap, "object"));
  const clonedAssets = assets.map((row) => cloneRow(row, nextProjectId, idMap, "asset"));
  const clonedTracks = tracks.map((row) => cloneRow(row, nextProjectId, idMap, "track"));
  const clonedItems = items.map((row) => cloneRow(row, nextProjectId, idMap, "timeline"));
  const clonedInteractions = interactions.map((row) => cloneRow(row, nextProjectId, idMap, "interaction"));
  const clonedVariables = variables.map((row) => cloneRow(row, nextProjectId, idMap, "variable"));

  project.activeSceneId = remapId(source.activeSceneId, idMap);
  project.activeArtboardId = remapId(source.activeArtboardId, idMap);
  project.activeThemeId = remapId(source.activeThemeId, idMap);

  clonedArtboards.forEach((row) => {
    row.sceneId = remapId(row.sceneId, idMap) ?? row.sceneId;
    row.masterId = remapId(row.masterId, idMap);
  });

  clonedLayers.forEach((row) => {
    row.sceneId = remapId(row.sceneId, idMap);
    row.artboardId = remapId(row.artboardId, idMap);
    row.parentLayerId = remapId(row.parentLayerId, idMap);
  });

  clonedObjects.forEach((row) => {
    row.sceneId = remapId(row.sceneId, idMap) ?? row.sceneId;
    row.artboardId = remapId(row.artboardId, idMap);
    row.layerId = remapId(row.layerId, idMap);
    row.masterId = remapId(row.masterId, idMap);
    row.componentId = remapId(row.componentId, idMap);
    row.componentInstanceId = remapId(row.componentInstanceId, idMap);
    row.assetId = remapId(row.assetId, idMap);
    row.parentObjectId = remapId(row.parentObjectId, idMap);
  });

  clonedTracks.forEach((row) => {
    row.sceneId = remapId(row.sceneId, idMap) ?? row.sceneId;
    row.artboardId = remapId(row.artboardId, idMap);
  });

  clonedItems.forEach((row) => {
    row.sceneId = remapId(row.sceneId, idMap) ?? row.sceneId;
    row.trackId = remapId(row.trackId, idMap) ?? row.trackId;
    row.objectId = remapId(row.objectId, idMap);
  });

  clonedInteractions.forEach((row) => {
    row.sceneId = remapId(row.sceneId, idMap) ?? row.sceneId;
    row.objectId = remapId(row.objectId, idMap);
    row.targetSceneId = remapId(row.targetSceneId, idMap);
    row.targetObjectId = remapId(row.targetObjectId, idMap);
  });

  clonedVariables.forEach((row) => {
    row.sceneId = remapId(row.sceneId, idMap);
  });

  await studioDb.transaction(
    "rw",
    [studioDb.projects,
    studioDb.themes,
    studioDb.scenes,
    studioDb.artboards,
    studioDb.layers,
    studioDb.canvasObjects,
    studioDb.assets,
    studioDb.timelineTracks,
    studioDb.timelineItems,
    studioDb.interactions,
    studioDb.variables],
    async () => {
      await studioDb.projects.put(project);
      await studioDb.themes.bulkPut(clonedThemes);
      await studioDb.scenes.bulkPut(clonedScenes);
      await studioDb.artboards.bulkPut(clonedArtboards);
      await studioDb.layers.bulkPut(clonedLayers);
      await studioDb.canvasObjects.bulkPut(clonedObjects);
      await studioDb.assets.bulkPut(clonedAssets);
      await studioDb.timelineTracks.bulkPut(clonedTracks);
      await studioDb.timelineItems.bulkPut(clonedItems);
      await studioDb.interactions.bulkPut(clonedInteractions);
      await studioDb.variables.bulkPut(clonedVariables);
    }
  );

  await addHistory({
    projectId: project.localId,
    sceneId: project.activeSceneId ?? null,
    operation: "duplicate",
    label: `Duplicated project from ${source.name}`,
    before: source,
    after: project,
    metadata: { sourceProjectId: source.localId },
  });

  return project;
}

/**
 * Permanently deletes a project and all local child records owned by it.
 */
export async function deleteProjectPermanently(projectId: string) {
  const [
    themes,
    scenes,
    artboards,
    layers,
    objects,
    assets,
    tracks,
    items,
    interactions,
    variables,
    namedStyles,
    masterPages,
    components,
    exportJobs,
    importJobs,
    keyframes,
    animations,
    plugins,
    aiRevisions,
    historyEntries,
  ] = await Promise.all([
    studioDb.themes.where("projectId").equals(projectId).primaryKeys(),
    studioDb.scenes.where("projectId").equals(projectId).primaryKeys(),
    studioDb.artboards.where("projectId").equals(projectId).primaryKeys(),
    studioDb.layers.where("projectId").equals(projectId).primaryKeys(),
    studioDb.canvasObjects.where("projectId").equals(projectId).primaryKeys(),
    studioDb.assets.where("projectId").equals(projectId).primaryKeys(),
    studioDb.timelineTracks.where("projectId").equals(projectId).primaryKeys(),
    studioDb.timelineItems.where("projectId").equals(projectId).primaryKeys(),
    studioDb.interactions.where("projectId").equals(projectId).primaryKeys(),
    studioDb.variables.where("projectId").equals(projectId).primaryKeys(),
    studioDb.namedStyles.where("projectId").equals(projectId).primaryKeys(),
    studioDb.masterPages.where("projectId").equals(projectId).primaryKeys(),
    studioDb.components.where("projectId").equals(projectId).primaryKeys(),
    studioDb.exportJobs.where("projectId").equals(projectId).primaryKeys(),
    studioDb.importJobs.where("projectId").equals(projectId).primaryKeys(),
    studioDb.keyframes.where("projectId").equals(projectId).primaryKeys(),
    studioDb.animations.where("projectId").equals(projectId).primaryKeys(),
    studioDb.plugins.where("projectId").equals(projectId).primaryKeys(),
    studioDb.aiRevisions.where("projectId").equals(projectId).primaryKeys(),
    studioDb.historyEntries.where("projectId").equals(projectId).primaryKeys(),
  ]);

  await studioDb.transaction(
    "rw",
   [ studioDb.projects,
    studioDb.themes,
    studioDb.scenes,
    studioDb.artboards,
    studioDb.layers,
    studioDb.canvasObjects,
    studioDb.assets,
    studioDb.timelineTracks,
    studioDb.timelineItems,
    studioDb.interactions,
    studioDb.variables,
    studioDb.namedStyles,
    studioDb.masterPages,
    studioDb.components,
    studioDb.exportJobs,
    studioDb.importJobs,
    studioDb.keyframes,
    studioDb.animations,
    studioDb.plugins,
    studioDb.aiRevisions,
    studioDb.historyEntries],
    async () => {
      await studioDb.projects.delete(projectId);
      await studioDb.themes.bulkDelete(themes as string[]);
      await studioDb.scenes.bulkDelete(scenes as string[]);
      await studioDb.artboards.bulkDelete(artboards as string[]);
      await studioDb.layers.bulkDelete(layers as string[]);
      await studioDb.canvasObjects.bulkDelete(objects as string[]);
      await studioDb.assets.bulkDelete(assets as string[]);
      await studioDb.timelineTracks.bulkDelete(tracks as string[]);
      await studioDb.timelineItems.bulkDelete(items as string[]);
      await studioDb.interactions.bulkDelete(interactions as string[]);
      await studioDb.variables.bulkDelete(variables as string[]);
      await studioDb.namedStyles.bulkDelete(namedStyles as string[]);
      await studioDb.masterPages.bulkDelete(masterPages as string[]);
      await studioDb.components.bulkDelete(components as string[]);
      await studioDb.exportJobs.bulkDelete(exportJobs as string[]);
      await studioDb.importJobs.bulkDelete(importJobs as string[]);
      await studioDb.keyframes.bulkDelete(keyframes as string[]);
      await studioDb.animations.bulkDelete(animations as string[]);
      await studioDb.plugins.bulkDelete(plugins as string[]);
      await studioDb.aiRevisions.bulkDelete(aiRevisions as string[]);
      await studioDb.historyEntries.bulkDelete(historyEntries as string[]);
    }
  );

  return {
    deleted: true,
    projectId,
    counts: {
      themes: themes.length,
      scenes: scenes.length,
      artboards: artboards.length,
      layers: layers.length,
      objects: objects.length,
      assets: assets.length,
      tracks: tracks.length,
      items: items.length,
      interactions: interactions.length,
      variables: variables.length,
      namedStyles: namedStyles.length,
      masterPages: masterPages.length,
      components: components.length,
      exportJobs: exportJobs.length,
      importJobs: importJobs.length,
      keyframes: keyframes.length,
      animations: animations.length,
      plugins: plugins.length,
      aiRevisions: aiRevisions.length,
      historyEntries: historyEntries.length,
    },
  };
}

/**
 * Returns a small dashboard summary for one project.
 */
export async function getProjectSummary(projectId: string) {
  const project = await getProject(projectId);
  if (!project) return null;

  const [scenes, artboards, layers, objects, assets, exportJobs] = await Promise.all([
    studioDb.scenes.where("projectId").equals(projectId).count(),
    studioDb.artboards.where("projectId").equals(projectId).count(),
    studioDb.layers.where("projectId").equals(projectId).count(),
    studioDb.canvasObjects.where("projectId").equals(projectId).count(),
    studioDb.assets.where("projectId").equals(projectId).count(),
    studioDb.exportJobs.where("projectId").equals(projectId).count(),
  ]);

  return {
    project,
    counts: {
      scenes,
      artboards,
      layers,
      objects,
      assets,
      exportJobs,
    },
  };
}
