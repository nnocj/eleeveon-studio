import { studioDb } from "../db";
import type {
  StudioArtboard,
  StudioLayer,
  StudioProject,
  StudioScene,
} from "../types";
import { addHistory } from "./history";
import { base, now } from "./helpers";
import { touchProject, updateProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Artboards
 * =============================================================================
 *
 * Artboard utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating artboards inside scenes.
 * - Listing scene/project artboards.
 * - Updating artboard layout, size, background and master assignment.
 * - Reordering artboards.
 * - Duplicating artboards with their layers and objects.
 * - Soft-deleting, restoring and permanently deleting artboards.
 * - Setting the active artboard for the project workspace.
 *
 * IMPORTANT
 * - Artboards belong to scenes.
 * - Layers and objects may be scoped to an artboard.
 * - Scene creation should live in scenes.ts.
 * - Object-specific creation/editing should live in objects.ts.
 * =============================================================================
 */

export interface CreateArtboardInput {
  projectId: string;
  sceneId: string;
  name?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  background?: string | null;
  layout?: StudioArtboard["layout"];
  masterId?: string | null;
  thumbnailDataUrl?: string | null;
  makeActive?: boolean;
  createBaseLayer?: boolean;
}

export interface UpdateArtboardInput {
  name?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  background?: string | null;
  layout?: StudioArtboard["layout"];
  masterId?: string | null;
  thumbnailDataUrl?: string | null;
}

export interface DuplicateArtboardOptions {
  name?: string;
  xOffset?: number;
  yOffset?: number;
  makeActive?: boolean;
}

function remapId(idValue: string | null | undefined, idMap: Map<string, string>) {
  return idValue ? idMap.get(idValue) ?? idValue : idValue ?? null;
}

function makeBaseLayer(input: {
  projectId: string;
  sceneId: string;
  artboardId: string;
  orderIndex?: number;
  name?: string;
}): StudioLayer {
  return {
    ...base("layer"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId,
    parentLayerId: null,
    name: input.name ?? "Layer 1",
    orderIndex: input.orderIndex ?? 0,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: "normal",
    color: null,
  };
}

async function getSceneOrThrow(sceneId: string) {
  const scene = await studioDb.scenes.get(sceneId);
  if (!scene || scene.isDeleted) {
    throw new Error("Scene was not found or has been deleted.");
  }
  return scene;
}

async function nextArtboardOrder(sceneId: string) {
  const rows = await studioDb.artboards.where("sceneId").equals(sceneId).toArray();
  const max = rows
    .filter((row) => !row.isDeleted)
    .reduce((value, row) => Math.max(value, row.orderIndex), -1);

  return max + 1;
}

/**
 * Creates an artboard inside an existing scene.
 */
export async function createArtboard(input: CreateArtboardInput) {
  const scene = await getSceneOrThrow(input.sceneId);
  const orderIndex = await nextArtboardOrder(scene.localId);

  const artboard: StudioArtboard = {
    ...base("artboard"),
    projectId: input.projectId,
    sceneId: scene.localId,
    name: input.name?.trim() || `Artboard ${orderIndex + 1}`,
    orderIndex,
    x: input.x ?? orderIndex * (scene.width + 120),
    y: input.y ?? 0,
    width: input.width ?? scene.width,
    height: input.height ?? scene.height,
    background: input.background ?? scene.background ?? "#ffffff",
    layout: input.layout ?? scene.layout,
    masterId: input.masterId ?? null,
    thumbnailDataUrl: input.thumbnailDataUrl ?? null,
  };

  const layer = input.createBaseLayer === false
    ? null
    : makeBaseLayer({
        projectId: input.projectId,
        sceneId: scene.localId,
        artboardId: artboard.localId,
      });

  await studioDb.transaction(
    "rw",
    [studioDb.artboards, studioDb.layers, studioDb.projects],
    async () => {
      await studioDb.artboards.put(artboard);
      if (layer) await studioDb.layers.put(layer);

      if (input.makeActive) {
        await studioDb.projects.update(input.projectId, {
          activeSceneId: scene.localId,
          activeArtboardId: artboard.localId,
          updatedAt: now(),
        });
      } else {
        await studioDb.projects.update(input.projectId, { updatedAt: now() });
      }
    }
  );

  await addHistory({
    projectId: input.projectId,
    sceneId: scene.localId,
    operation: "create",
    label: `Created artboard ${artboard.name}`,
    after: artboard,
  });

  return { artboard, layer };
}

/**
 * Gets one active artboard by local id.
 */
export async function getArtboard(artboardId: string) {
  const artboard = await studioDb.artboards.get(artboardId);
  return artboard && !artboard.isDeleted ? artboard : null;
}

/**
 * Gets one artboard even if it is soft-deleted.
 */
export async function getArtboardIncludingDeleted(artboardId: string) {
  return (await studioDb.artboards.get(artboardId)) ?? null;
}

/**
 * Lists active artboards for one scene, ordered for display.
 */
export async function listSceneArtboards(sceneId: string) {
  const rows = await studioDb.artboards.where("sceneId").equals(sceneId).toArray();

  return rows
    .filter((artboard) => !artboard.isDeleted)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
}

/**
 * Lists all active artboards for a project.
 */
export async function listProjectArtboards(projectId: string) {
  const rows = await studioDb.artboards.where("projectId").equals(projectId).toArray();

  return rows
    .filter((artboard) => !artboard.isDeleted)
    .sort((a, b) => a.sceneId.localeCompare(b.sceneId) || a.orderIndex - b.orderIndex);
}

/**
 * Lists soft-deleted artboards for one scene.
 */
export async function listDeletedSceneArtboards(sceneId: string) {
  const rows = await studioDb.artboards.where("sceneId").equals(sceneId).toArray();

  return rows
    .filter((artboard) => artboard.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Updates artboard properties and records history.
 */
export async function updateArtboard(
  artboardId: string,
  updates: UpdateArtboardInput
) {
  const before = await getArtboard(artboardId);
  if (!before) return null;

  const timestamp = now();
  const next: StudioArtboard = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    updatedAt: timestamp,
  };

  await studioDb.artboards.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    operation: "update",
    label: `Updated artboard ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Sets the active artboard in the current project workspace.
 */
export async function setActiveArtboard(artboardId: string) {
  const artboard = await getArtboard(artboardId);
  if (!artboard) return null;

  await updateProject(artboard.projectId, {
    activeSceneId: artboard.sceneId,
    activeArtboardId: artboard.localId,
  });

  return artboard;
}

/**
 * Reorders one scene's artboards by local id.
 */
export async function reorderSceneArtboards(sceneId: string, orderedIds: string[]) {
  const rows = await listSceneArtboards(sceneId);
  const rowMap = new Map(rows.map((row) => [row.localId, row]));
  const timestamp = now();

  const orderedRows = orderedIds
    .map((id) => rowMap.get(id))
    .filter((row): row is StudioArtboard => Boolean(row));

  const missingRows = rows.filter((row) => !orderedIds.includes(row.localId));
  const finalRows = [...orderedRows, ...missingRows];

  await studioDb.transaction("rw", [studioDb.artboards, studioDb.projects], async () => {
    await Promise.all(
      finalRows.map((row, index) =>
        studioDb.artboards.update(row.localId, {
          orderIndex: index,
          updatedAt: timestamp,
        })
      )
    );

    if (finalRows[0]) {
      await studioDb.projects.update(finalRows[0].projectId, { updatedAt: timestamp });
    }
  });

  if (finalRows[0]) {
    await addHistory({
      projectId: finalRows[0].projectId,
      sceneId,
      operation: "move",
      label: "Reordered artboards",
      after: finalRows.map((row, index) => ({ localId: row.localId, orderIndex: index })),
    });
  }

  return finalRows.map((row, index) => ({ ...row, orderIndex: index, updatedAt: timestamp }));
}

/**
 * Moves an artboard to a new order index inside its scene.
 */
export async function moveArtboard(artboardId: string, nextIndex: number) {
  const artboard = await getArtboard(artboardId);
  if (!artboard) return null;

  const rows = await listSceneArtboards(artboard.sceneId);
  const remaining = rows.filter((row) => row.localId !== artboardId);
  const boundedIndex = Math.max(0, Math.min(nextIndex, remaining.length));

  remaining.splice(boundedIndex, 0, artboard);

  return reorderSceneArtboards(
    artboard.sceneId,
    remaining.map((row) => row.localId)
  );
}

function cloneForArtboard<T extends { localId: string; projectId: string; sceneId?: string | null; artboardId?: string | null; createdAt: number; updatedAt: number }>(
  row: T,
  idMap: Map<string, string>,
  prefix: string,
  overrides: Partial<T> = {}
): T {
  const timestamp = now();
  const localId = base(prefix).localId;
  idMap.set(row.localId, localId);

  return {
    ...row,
    ...overrides,
    localId,
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
  } as T;
}

/**
 * Duplicates an artboard with its artboard-scoped layers, objects and tracks.
 */
export async function duplicateArtboard(
  artboardId: string,
  options: DuplicateArtboardOptions = {}
) {
  const source = await getArtboard(artboardId);
  if (!source) return null;

  const idMap = new Map<string, string>();
  const timestamp = now();
  const orderIndex = await nextArtboardOrder(source.sceneId);

  const artboard = cloneForArtboard(source, idMap, "artboard", {
    name: options.name?.trim() || `${source.name} Copy`,
    orderIndex,
    x: source.x + (options.xOffset ?? 80),
    y: source.y + (options.yOffset ?? 80),
  } as Partial<StudioArtboard>);

  const [layers, objects, tracks] = await Promise.all([
    studioDb.layers.where("artboardId").equals(source.localId).toArray(),
    studioDb.canvasObjects.where("artboardId").equals(source.localId).toArray(),
    studioDb.timelineTracks.where("artboardId").equals(source.localId).toArray(),
  ]);

  const clonedLayers = layers.map((row) =>
    cloneForArtboard(row, idMap, "layer", {
      artboardId: artboard.localId,
    } as Partial<StudioLayer>)
  );

  const clonedObjects = objects.map((row) =>
    cloneForArtboard(row, idMap, "object", {
      artboardId: artboard.localId,
    })
  );

  const clonedTracks = tracks.map((row) =>
    cloneForArtboard(row, idMap, "track", {
      artboardId: artboard.localId,
    })
  );

  clonedLayers.forEach((row) => {
    row.parentLayerId = remapId(row.parentLayerId, idMap);
  });

  clonedObjects.forEach((row) => {
    row.layerId = remapId(row.layerId, idMap);
    row.parentObjectId = remapId(row.parentObjectId, idMap);
    row.componentInstanceId = remapId(row.componentInstanceId, idMap);
  });

  const sourceObjectIds = objects.map((row) => row.localId);
  const sourceTrackIds = tracks.map((row) => row.localId);

  const items = sourceTrackIds.length
    ? await studioDb.timelineItems
        .where("trackId")
        .anyOf(sourceTrackIds)
        .toArray()
    : [];

  const clonedItems = items.map((row) =>
    cloneForArtboard(row, idMap, "timeline", {
      trackId: remapId(row.trackId, idMap) ?? row.trackId,
      objectId: remapId(row.objectId, idMap),
    })
  );

  const interactions = sourceObjectIds.length
    ? await studioDb.interactions
        .where("objectId")
        .anyOf(sourceObjectIds)
        .toArray()
    : [];

  const clonedInteractions = interactions.map((row) =>
    cloneForArtboard(row, idMap, "interaction", {
      objectId: remapId(row.objectId, idMap),
      targetObjectId: remapId(row.targetObjectId, idMap),
    })
  );

  await studioDb.transaction(
    "rw",
    [
      studioDb.artboards,
      studioDb.layers,
      studioDb.canvasObjects,
      studioDb.timelineTracks,
      studioDb.timelineItems,
      studioDb.interactions,
      studioDb.projects,
    ],
    async () => {
      await studioDb.artboards.put(artboard);
      await studioDb.layers.bulkPut(clonedLayers);
      await studioDb.canvasObjects.bulkPut(clonedObjects);
      await studioDb.timelineTracks.bulkPut(clonedTracks);
      await studioDb.timelineItems.bulkPut(clonedItems);
      await studioDb.interactions.bulkPut(clonedInteractions);

      await studioDb.projects.update(source.projectId, {
        activeSceneId: source.sceneId,
        activeArtboardId: options.makeActive ? artboard.localId : undefined,
        updatedAt: timestamp,
      });
    }
  );

  await addHistory({
    projectId: source.projectId,
    sceneId: source.sceneId,
    operation: "duplicate",
    label: `Duplicated artboard ${source.name}`,
    before: source,
    after: artboard,
    metadata: { sourceArtboardId: source.localId },
  });

  return {
    artboard,
    layers: clonedLayers,
    objects: clonedObjects,
    timelineTracks: clonedTracks,
    timelineItems: clonedItems,
    interactions: clonedInteractions,
  };
}

/**
 * Soft-deletes an artboard.
 *
 * Child rows are kept available but marked deleted where they are directly scoped
 * to the artboard. Use permanent delete for full cleanup.
 */
export async function softDeleteArtboard(artboardId: string) {
  const artboard = await getArtboard(artboardId);
  if (!artboard) return null;

  const timestamp = now();

  const [layers, objects, tracks] = await Promise.all([
    studioDb.layers.where("artboardId").equals(artboard.localId).toArray(),
    studioDb.canvasObjects.where("artboardId").equals(artboard.localId).toArray(),
    studioDb.timelineTracks.where("artboardId").equals(artboard.localId).toArray(),
  ]);

  const next: StudioArtboard = {
    ...artboard,
    isDeleted: true,
    updatedAt: timestamp,
  };

  await studioDb.transaction(
    "rw",
    [studioDb.artboards, studioDb.layers, studioDb.canvasObjects, studioDb.timelineTracks, studioDb.projects],
    async () => {
      await studioDb.artboards.put(next);
      await Promise.all([
        ...layers.map((row) =>
          studioDb.layers.update(row.localId, { isDeleted: true, updatedAt: timestamp })
        ),
        ...objects.map((row) =>
          studioDb.canvasObjects.update(row.localId, { isDeleted: true, updatedAt: timestamp })
        ),
        ...tracks.map((row) =>
          studioDb.timelineTracks.update(row.localId, { isDeleted: true, updatedAt: timestamp })
        ),
      ]);

      const project = await studioDb.projects.get(artboard.projectId);
      if (project?.activeArtboardId === artboard.localId) {
        const replacement = (await listSceneArtboards(artboard.sceneId)).find(
          (row) => row.localId !== artboard.localId
        );

        await studioDb.projects.update(artboard.projectId, {
          activeArtboardId: replacement?.localId ?? null,
          updatedAt: timestamp,
        });
      } else {
        await studioDb.projects.update(artboard.projectId, { updatedAt: timestamp });
      }
    }
  );

  await addHistory({
    projectId: artboard.projectId,
    sceneId: artboard.sceneId,
    operation: "delete",
    label: `Deleted artboard ${artboard.name}`,
    before: artboard,
    after: next,
  });

  return next;
}

/**
 * Restores a soft-deleted artboard.
 */
export async function restoreArtboard(artboardId: string) {
  const artboard = await getArtboardIncludingDeleted(artboardId);
  if (!artboard) return null;

  const timestamp = now();
  const next: StudioArtboard = {
    ...artboard,
    isDeleted: false,
    updatedAt: timestamp,
  };

  await studioDb.artboards.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    operation: "update",
    label: `Restored artboard ${next.name}`,
    before: artboard,
    after: next,
  });

  return next;
}

/**
 * Permanently deletes an artboard and directly artboard-scoped child records.
 */
export async function deleteArtboardPermanently(artboardId: string) {
  const artboard = await getArtboardIncludingDeleted(artboardId);
  if (!artboard) return null;

  const [layers, objects, tracks] = await Promise.all([
    studioDb.layers.where("artboardId").equals(artboard.localId).primaryKeys(),
    studioDb.canvasObjects.where("artboardId").equals(artboard.localId).primaryKeys(),
    studioDb.timelineTracks.where("artboardId").equals(artboard.localId).primaryKeys(),
  ]);

  const items = tracks.length
    ? await studioDb.timelineItems.where("trackId").anyOf(tracks as string[]).primaryKeys()
    : [];

  const interactions = objects.length
    ? await studioDb.interactions.where("objectId").anyOf(objects as string[]).primaryKeys()
    : [];

  await studioDb.transaction(
    "rw",
    [
      studioDb.artboards,
      studioDb.layers,
      studioDb.canvasObjects,
      studioDb.timelineTracks,
      studioDb.timelineItems,
      studioDb.interactions,
      studioDb.projects,
    ],
    async () => {
      await studioDb.artboards.delete(artboard.localId);
      await studioDb.layers.bulkDelete(layers as string[]);
      await studioDb.canvasObjects.bulkDelete(objects as string[]);
      await studioDb.timelineTracks.bulkDelete(tracks as string[]);
      await studioDb.timelineItems.bulkDelete(items as string[]);
      await studioDb.interactions.bulkDelete(interactions as string[]);
      await studioDb.projects.update(artboard.projectId, { updatedAt: now() });
    }
  );

  return {
    deleted: true,
    artboardId,
    counts: {
      layers: layers.length,
      objects: objects.length,
      timelineTracks: tracks.length,
      timelineItems: items.length,
      interactions: interactions.length,
    },
  };
}

/**
 * Returns a compact summary for one artboard.
 */
export async function getArtboardSummary(artboardId: string) {
  const artboard = await getArtboard(artboardId);
  if (!artboard) return null;

  const [layers, objects, tracks] = await Promise.all([
    studioDb.layers.where("artboardId").equals(artboardId).count(),
    studioDb.canvasObjects.where("artboardId").equals(artboardId).count(),
    studioDb.timelineTracks.where("artboardId").equals(artboardId).count(),
  ]);

  return {
    artboard,
    counts: {
      layers,
      objects,
      timelineTracks: tracks,
    },
  };
}

/**
 * Ensures a scene has at least one active artboard.
 */
export async function ensureSceneArtboard(scene: StudioScene, project?: StudioProject) {
  const existing = await listSceneArtboards(scene.localId);
  if (existing[0]) return existing[0];

  const result = await createArtboard({
    projectId: project?.localId ?? scene.projectId,
    sceneId: scene.localId,
    name: scene.name,
    width: scene.width,
    height: scene.height,
    background: scene.background,
    layout: scene.layout,
    makeActive: true,
    createBaseLayer: true,
  });

  return result.artboard;
}
