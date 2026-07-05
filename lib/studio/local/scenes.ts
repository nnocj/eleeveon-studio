import { studioDb } from "../db";
import type {
  StudioArtboard,
  StudioLayer,
  StudioProject,
  StudioScene,
} from "../types";
import { addHistory } from "./history";
import { base, defaultLayout, now } from "./helpers";
import { touchProject, updateProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Scenes
 * =============================================================================
 *
 * Scene utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating scenes/pages/slides/sheets/levels/steps/shots inside a project.
 * - Creating the starter artboard and base layer for each new scene.
 * - Opening, updating, duplicating and reordering scenes.
 * - Soft-deleting, restoring and permanently deleting scenes.
 * - Keeping project.activeSceneId / activeArtboardId correct.
 *
 * IMPORTANT
 * - This file may import studioDb.
 * - Object-specific creation belongs in objects.ts.
 * - Artboard-specific advanced operations belong in artboards.ts.
 * - Layer-specific advanced operations belong in layers.ts.
 * =============================================================================
 */

export interface CreateSceneInput {
  projectId: string;
  name?: string;
  orderIndex?: number;
  width?: number;
  height?: number;
  durationMs?: number;
  background?: string;
  thumbnailDataUrl?: string | null;
  notes?: string | null;
  settings?: Record<string, unknown>;
  makeActive?: boolean;
}

export interface UpdateSceneInput {
  name?: string;
  orderIndex?: number;
  thumbnailDataUrl?: string | null;
  width?: number;
  height?: number;
  durationMs?: number;
  background?: string;
  layout?: StudioScene["layout"];
  runtimeVariables?: StudioScene["runtimeVariables"];
  importData?: StudioScene["importData"];
  notes?: string | null;
  settings?: Record<string, unknown>;
}

export interface DuplicateSceneOptions {
  name?: string;
  orderIndex?: number;
  makeActive?: boolean;
}

async function getProjectOrThrow(projectId: string): Promise<StudioProject> {
  const project = await studioDb.projects.get(projectId);
  if (!project || project.isDeleted) {
    throw new Error("Project not found or has been deleted.");
  }
  return project;
}

async function nextSceneOrderIndex(projectId: string) {
  const scenes = await studioDb.scenes.where("projectId").equals(projectId).toArray();
  const activeScenes = scenes.filter((scene) => !scene.isDeleted);
  if (!activeScenes.length) return 0;
  return Math.max(...activeScenes.map((scene) => scene.orderIndex ?? 0)) + 1;
}

function createSceneRecord(
  project: StudioProject,
  input: CreateSceneInput,
  orderIndex: number
): StudioScene {
  const width = input.width ?? project.width;
  const height = input.height ?? project.height;

  return {
    ...base("scene"),
    projectId: project.localId,
    name: input.name?.trim() || `Scene ${orderIndex + 1}`,
    orderIndex,
    thumbnailDataUrl: input.thumbnailDataUrl ?? null,
    width,
    height,
    durationMs: input.durationMs ?? project.durationMs,
    background: input.background ?? "#ffffff",
    layout: project.layout ?? defaultLayout(width, height),
    runtimeVariables: [],
    importData: null,
    notes: input.notes ?? null,
    settings: input.settings ?? {},
  };
}

function createSceneArtboard(scene: StudioScene): StudioArtboard {
  return {
    ...base("artboard"),
    projectId: scene.projectId,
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

function createSceneLayer(scene: StudioScene, artboard: StudioArtboard): StudioLayer {
  return {
    ...base("layer"),
    projectId: scene.projectId,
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
 * Creates a scene with one artboard and one base layer.
 */
export async function createScene(input: CreateSceneInput) {
  const project = await getProjectOrThrow(input.projectId);
  const orderIndex = input.orderIndex ?? (await nextSceneOrderIndex(input.projectId));
  const scene = createSceneRecord(project, input, orderIndex);
  const artboard = createSceneArtboard(scene);
  const layer = createSceneLayer(scene, artboard);

  await studioDb.transaction(
    "rw",
    [studioDb.scenes, studioDb.artboards, studioDb.layers, studioDb.projects],
    async () => {
      await studioDb.scenes.put(scene);
      await studioDb.artboards.put(artboard);
      await studioDb.layers.put(layer);

      if (input.makeActive ?? false) {
        await studioDb.projects.update(input.projectId, {
          activeSceneId: scene.localId,
          activeArtboardId: artboard.localId,
          updatedAt: now(),
        });
      } else {
        await touchProject(input.projectId);
      }
    }
  );

  await addHistory({
    projectId: input.projectId,
    sceneId: scene.localId,
    operation: "create",
    label: `Created scene ${scene.name}`,
    after: scene,
  });

  return { scene, artboard, layer };
}

/**
 * Gets one active scene by local id.
 */
export async function getScene(sceneId: string) {
  const scene = await studioDb.scenes.get(sceneId);
  return scene && !scene.isDeleted ? scene : null;
}

/**
 * Gets one scene even when soft-deleted.
 */
export async function getSceneIncludingDeleted(sceneId: string) {
  return (await studioDb.scenes.get(sceneId)) ?? null;
}

/**
 * Lists active scenes for one project in display order.
 */
export async function listScenes(projectId: string) {
  const rows = await studioDb.scenes.where("projectId").equals(projectId).toArray();

  return rows
    .filter((scene) => !scene.isDeleted)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
}

/**
 * Lists soft-deleted scenes for one project.
 */
export async function listDeletedScenes(projectId: string) {
  const rows = await studioDb.scenes.where("projectId").equals(projectId).toArray();

  return rows
    .filter((scene) => scene.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Updates one scene and records history.
 */
export async function updateScene(sceneId: string, updates: UpdateSceneInput) {
  const before = await getScene(sceneId);
  if (!before) return null;

  const timestamp = now();
  const next: StudioScene = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    updatedAt: timestamp,
  };

  await studioDb.transaction("rw", [studioDb.scenes, studioDb.projects], async () => {
    await studioDb.scenes.put(next);
    await studioDb.projects.update(next.projectId, { updatedAt: timestamp });
  });

  await addHistory({
    projectId: next.projectId,
    sceneId: next.localId,
    operation: "update",
    label: `Updated scene ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Sets the active scene for the editor workspace.
 * If no artboard is provided, the first active artboard in that scene is used.
 */
export async function setActiveScene(sceneId: string, artboardId?: string | null) {
  const scene = await getScene(sceneId);
  if (!scene) return null;

  let nextArtboardId = artboardId ?? null;
  if (!nextArtboardId) {
    const artboards = await studioDb.artboards
      .where("sceneId")
      .equals(sceneId)
      .toArray();
    nextArtboardId =
      artboards
        .filter((artboard) => !artboard.isDeleted)
        .sort((a, b) => a.orderIndex - b.orderIndex)[0]?.localId ?? null;
  }

  return updateProject(scene.projectId, {
    activeSceneId: scene.localId,
    activeArtboardId: nextArtboardId,
  });
}

/**
 * Reorders all active scenes for a project based on an ordered id list.
 */
export async function reorderScenes(projectId: string, orderedSceneIds: string[]) {
  const scenes = await listScenes(projectId);
  const sceneMap = new Map(scenes.map((scene) => [scene.localId, scene]));
  const timestamp = now();

  const orderedUpdates = orderedSceneIds
    .map((sceneId, index) => {
      const scene = sceneMap.get(sceneId);
      if (!scene) return null;
      return { ...scene, orderIndex: index, updatedAt: timestamp };
    })
    .filter((scene): scene is StudioScene => Boolean(scene));

  const missingScenes = scenes
    .filter((scene) => !orderedSceneIds.includes(scene.localId))
    .map((scene, index) => ({
      ...scene,
      orderIndex: orderedUpdates.length + index,
      updatedAt: timestamp,
    }));

  const nextRows = [...orderedUpdates, ...missingScenes];

  await studioDb.transaction("rw", [studioDb.scenes, studioDb.projects], async () => {
    await studioDb.scenes.bulkPut(nextRows);
    await studioDb.projects.update(projectId, { updatedAt: timestamp });
  });

  await addHistory({
    projectId,
    operation: "move",
    label: "Reordered scenes",
    after: nextRows.map((scene) => ({
      localId: scene.localId,
      orderIndex: scene.orderIndex,
    })),
  });

  return nextRows.sort((a, b) => a.orderIndex - b.orderIndex);
}

function cloneRow<T extends { localId: string; projectId: string; createdAt: number; updatedAt: number }>(
  row: T,
  idMap: Map<string, string>,
  prefix: string
): T {
  const timestamp = now();
  const localId = base(prefix).localId;
  idMap.set(row.localId, localId);

  return {
    ...row,
    localId,
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
  } as T;
}

function remapId(idValue: string | null | undefined, idMap: Map<string, string>) {
  return idValue ? idMap.get(idValue) ?? idValue : idValue ?? null;
}

/**
 * Duplicates a scene with its artboards, layers, objects, timeline and interactions.
 */
export async function duplicateScene(
  sceneId: string,
  options: DuplicateSceneOptions = {}
) {
  const source = await getScene(sceneId);
  if (!source) return null;

  const idMap = new Map<string, string>();
  const timestamp = now();
  const nextSceneId = base("scene").localId;
  idMap.set(source.localId, nextSceneId);

  const nextOrderIndex = options.orderIndex ?? (await nextSceneOrderIndex(source.projectId));
  const scene: StudioScene = {
    ...source,
    localId: nextSceneId,
    name: options.name?.trim() || `${source.name} Copy`,
    orderIndex: nextOrderIndex,
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
  };

  const [artboards, layers, objects, tracks, items, interactions, variables, keyframes, animations] =
    await Promise.all([
      studioDb.artboards.where("sceneId").equals(sceneId).toArray(),
      studioDb.layers.where("sceneId").equals(sceneId).toArray(),
      studioDb.canvasObjects.where("sceneId").equals(sceneId).toArray(),
      studioDb.timelineTracks.where("sceneId").equals(sceneId).toArray(),
      studioDb.timelineItems.where("sceneId").equals(sceneId).toArray(),
      studioDb.interactions.where("sceneId").equals(sceneId).toArray(),
      studioDb.variables.where("sceneId").equals(sceneId).toArray(),
      studioDb.keyframes.where("sceneId").equals(sceneId).toArray(),
      studioDb.animations.where("sceneId").equals(sceneId).toArray(),
    ]);

  const clonedArtboards = artboards.map((row) => ({
    ...cloneRow(row, idMap, "artboard"),
    sceneId: scene.localId,
  }));
  const clonedLayers = layers.map((row) => ({
    ...cloneRow(row, idMap, "layer"),
    sceneId: scene.localId,
  }));
  const clonedObjects = objects.map((row) => ({
    ...cloneRow(row, idMap, "object"),
    sceneId: scene.localId,
  }));
  const clonedTracks = tracks.map((row) => ({
    ...cloneRow(row, idMap, "track"),
    sceneId: scene.localId,
  }));
  const clonedItems = items.map((row) => ({
    ...cloneRow(row, idMap, "timeline"),
    sceneId: scene.localId,
  }));
  const clonedInteractions = interactions.map((row) => ({
    ...cloneRow(row, idMap, "interaction"),
    sceneId: scene.localId,
  }));
  const clonedVariables = variables.map((row) => ({
    ...cloneRow(row, idMap, "variable"),
    sceneId: scene.localId,
  }));
  const clonedKeyframes = keyframes.map((row) => ({
    ...cloneRow(row, idMap, "keyframe"),
    sceneId: scene.localId,
  }));
  const clonedAnimations = animations.map((row) => ({
    ...cloneRow(row, idMap, "animation"),
    sceneId: scene.localId,
  }));

  clonedArtboards.forEach((row) => {
    row.masterId = remapId(row.masterId, idMap);
  });

  clonedLayers.forEach((row) => {
    row.artboardId = remapId(row.artboardId, idMap);
    row.parentLayerId = remapId(row.parentLayerId, idMap);
  });

  clonedObjects.forEach((row) => {
    row.artboardId = remapId(row.artboardId, idMap);
    row.layerId = remapId(row.layerId, idMap);
    row.masterId = remapId(row.masterId, idMap);
    row.componentId = remapId(row.componentId, idMap);
    row.componentInstanceId = remapId(row.componentInstanceId, idMap);
    row.parentObjectId = remapId(row.parentObjectId, idMap);
  });

  clonedTracks.forEach((row) => {
    row.artboardId = remapId(row.artboardId, idMap);
  });

  clonedItems.forEach((row) => {
    row.trackId = remapId(row.trackId, idMap) ?? row.trackId;
    row.objectId = remapId(row.objectId, idMap);
  });

  clonedInteractions.forEach((row) => {
    row.objectId = remapId(row.objectId, idMap);
    row.targetSceneId = remapId(row.targetSceneId, idMap);
    row.targetObjectId = remapId(row.targetObjectId, idMap);
  });

  clonedKeyframes.forEach((row) => {
    row.objectId = remapId(row.objectId, idMap) ?? row.objectId;
  });

  clonedAnimations.forEach((row) => {
    row.objectId = remapId(row.objectId, idMap);
    row.motionPathObjectId = remapId(row.motionPathObjectId, idMap);
    row.keyframeIds = row.keyframeIds?.map((keyframeId) => remapId(keyframeId, idMap) ?? keyframeId);
  });

  await studioDb.transaction(
    "rw",
    [
      studioDb.scenes,
      studioDb.artboards,
      studioDb.layers,
      studioDb.canvasObjects,
      studioDb.timelineTracks,
      studioDb.timelineItems,
      studioDb.interactions,
      studioDb.variables,
      studioDb.keyframes,
      studioDb.animations,
      studioDb.projects,
    ],
    async () => {
      await studioDb.scenes.put(scene);
      await studioDb.artboards.bulkPut(clonedArtboards);
      await studioDb.layers.bulkPut(clonedLayers);
      await studioDb.canvasObjects.bulkPut(clonedObjects);
      await studioDb.timelineTracks.bulkPut(clonedTracks);
      await studioDb.timelineItems.bulkPut(clonedItems);
      await studioDb.interactions.bulkPut(clonedInteractions);
      await studioDb.variables.bulkPut(clonedVariables);
      await studioDb.keyframes.bulkPut(clonedKeyframes);
      await studioDb.animations.bulkPut(clonedAnimations);

      if (options.makeActive ?? false) {
        const firstArtboardId = clonedArtboards.sort((a, b) => a.orderIndex - b.orderIndex)[0]?.localId ?? null;
        await studioDb.projects.update(scene.projectId, {
          activeSceneId: scene.localId,
          activeArtboardId: firstArtboardId,
          updatedAt: timestamp,
        });
      } else {
        await studioDb.projects.update(scene.projectId, { updatedAt: timestamp });
      }
    }
  );

  await addHistory({
    projectId: scene.projectId,
    sceneId: scene.localId,
    operation: "duplicate",
    label: `Duplicated scene from ${source.name}`,
    before: source,
    after: scene,
    metadata: { sourceSceneId: source.localId },
  });

  return scene;
}

/**
 * Soft-deletes one scene and updates the active workspace if needed.
 */
export async function softDeleteScene(sceneId: string) {
  const scene = await getScene(sceneId);
  if (!scene) return null;

  const timestamp = now();
  const next: StudioScene = {
    ...scene,
    isDeleted: true,
    updatedAt: timestamp,
  };

  const project = await studioDb.projects.get(scene.projectId);
  const remainingScenes = (await listScenes(scene.projectId)).filter(
    (row) => row.localId !== sceneId
  );
  const nextActiveScene = remainingScenes[0] ?? null;
  let nextActiveArtboardId: string | null = project?.activeArtboardId ?? null;

  if (project?.activeSceneId === sceneId) {
    if (nextActiveScene) {
      const artboards = await studioDb.artboards
        .where("sceneId")
        .equals(nextActiveScene.localId)
        .toArray();
      nextActiveArtboardId =
        artboards
          .filter((artboard) => !artboard.isDeleted)
          .sort((a, b) => a.orderIndex - b.orderIndex)[0]?.localId ?? null;
    } else {
      nextActiveArtboardId = null;
    }
  }

  await studioDb.transaction("rw", [studioDb.scenes, studioDb.projects], async () => {
    await studioDb.scenes.put(next);
    await studioDb.projects.update(scene.projectId, {
      activeSceneId: project?.activeSceneId === sceneId ? nextActiveScene?.localId ?? null : project?.activeSceneId ?? null,
      activeArtboardId: nextActiveArtboardId,
      updatedAt: timestamp,
    });
  });

  await addHistory({
    projectId: scene.projectId,
    sceneId: scene.localId,
    operation: "delete",
    label: `Deleted scene ${scene.name}`,
    before: scene,
    after: next,
  });

  return next;
}

/**
 * Restores a soft-deleted scene.
 */
export async function restoreScene(sceneId: string) {
  const scene = await getSceneIncludingDeleted(sceneId);
  if (!scene) return null;

  const timestamp = now();
  const next: StudioScene = {
    ...scene,
    isDeleted: false,
    updatedAt: timestamp,
  };

  await studioDb.transaction("rw", [studioDb.scenes, studioDb.projects], async () => {
    await studioDb.scenes.put(next);
    await studioDb.projects.update(next.projectId, { updatedAt: timestamp });
  });

  await addHistory({
    projectId: next.projectId,
    sceneId: next.localId,
    operation: "update",
    label: `Restored scene ${next.name}`,
    before: scene,
    after: next,
  });

  return next;
}

/**
 * Permanently deletes a scene and its local child records.
 */
export async function deleteScenePermanently(sceneId: string) {
  const scene = await getSceneIncludingDeleted(sceneId);
  if (!scene) return null;

  const [artboards, layers, objects, tracks, items, interactions, variables, keyframes, animations, historyEntries] =
    await Promise.all([
      studioDb.artboards.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.layers.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.canvasObjects.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.timelineTracks.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.timelineItems.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.interactions.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.variables.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.keyframes.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.animations.where("sceneId").equals(sceneId).primaryKeys(),
      studioDb.historyEntries.where("sceneId").equals(sceneId).primaryKeys(),
    ]);

  const timestamp = now();
  const project = await studioDb.projects.get(scene.projectId);
  const activeSceneDeleted = project?.activeSceneId === sceneId;

  await studioDb.transaction(
    "rw",
    [
      studioDb.scenes,
      studioDb.artboards,
      studioDb.layers,
      studioDb.canvasObjects,
      studioDb.timelineTracks,
      studioDb.timelineItems,
      studioDb.interactions,
      studioDb.variables,
      studioDb.keyframes,
      studioDb.animations,
      studioDb.historyEntries,
      studioDb.projects,
    ],
    async () => {
      await studioDb.scenes.delete(sceneId);
      await studioDb.artboards.bulkDelete(artboards as string[]);
      await studioDb.layers.bulkDelete(layers as string[]);
      await studioDb.canvasObjects.bulkDelete(objects as string[]);
      await studioDb.timelineTracks.bulkDelete(tracks as string[]);
      await studioDb.timelineItems.bulkDelete(items as string[]);
      await studioDb.interactions.bulkDelete(interactions as string[]);
      await studioDb.variables.bulkDelete(variables as string[]);
      await studioDb.keyframes.bulkDelete(keyframes as string[]);
      await studioDb.animations.bulkDelete(animations as string[]);
      await studioDb.historyEntries.bulkDelete(historyEntries as string[]);

      if (activeSceneDeleted) {
        await studioDb.projects.update(scene.projectId, {
          activeSceneId: null,
          activeArtboardId: null,
          updatedAt: timestamp,
        });
      } else {
        await studioDb.projects.update(scene.projectId, { updatedAt: timestamp });
      }
    }
  );

  return {
    deleted: true,
    sceneId,
    projectId: scene.projectId,
    counts: {
      artboards: artboards.length,
      layers: layers.length,
      objects: objects.length,
      tracks: tracks.length,
      items: items.length,
      interactions: interactions.length,
      variables: variables.length,
      keyframes: keyframes.length,
      animations: animations.length,
      historyEntries: historyEntries.length,
    },
  };
}

/**
 * Returns scene summary counts for panels and dashboards.
 */
export async function getSceneSummary(sceneId: string) {
  const scene = await getScene(sceneId);
  if (!scene) return null;

  const [artboards, layers, objects, tracks, items, interactions, variables, keyframes, animations] =
    await Promise.all([
      studioDb.artboards.where("sceneId").equals(sceneId).count(),
      studioDb.layers.where("sceneId").equals(sceneId).count(),
      studioDb.canvasObjects.where("sceneId").equals(sceneId).count(),
      studioDb.timelineTracks.where("sceneId").equals(sceneId).count(),
      studioDb.timelineItems.where("sceneId").equals(sceneId).count(),
      studioDb.interactions.where("sceneId").equals(sceneId).count(),
      studioDb.variables.where("sceneId").equals(sceneId).count(),
      studioDb.keyframes.where("sceneId").equals(sceneId).count(),
      studioDb.animations.where("sceneId").equals(sceneId).count(),
    ]);

  return {
    scene,
    counts: {
      artboards,
      layers,
      objects,
      tracks,
      items,
      interactions,
      variables,
      keyframes,
      animations,
    },
  };
}
