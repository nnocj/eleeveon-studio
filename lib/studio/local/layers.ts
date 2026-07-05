import { studioDb } from "../db";
import type { StudioBlendMode, StudioLayer } from "../types";
import { addHistory, createHistoryGroupId } from "./history";
import { base, now } from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Layers
 * =============================================================================
 *
 * Layer utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating layers inside scenes/artboards.
 * - Listing layer trees and flat layer lists.
 * - Updating layer name, order, parent, visibility, lock, opacity and blend mode.
 * - Duplicating layers.
 * - Reordering layers.
 * - Soft-deleting, restoring and permanently deleting layers.
 * - Optional soft-deleting/reassigning of canvas objects inside a deleted layer.
 *
 * IMPORTANT
 * - This file may import studioDb.
 * - Canvas object creation/editing should stay in objects.ts.
 * - This module only touches objects when layer ownership changes or when a layer
 *   is deleted and the caller chooses what should happen to contained objects.
 * =============================================================================
 */

export interface CreateLayerInput {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
  parentLayerId?: string | null;
  name?: string;
  orderIndex?: number;
  visible?: boolean;
  locked?: boolean;
  opacity?: number;
  blendMode?: StudioBlendMode;
  color?: string | null;
}

export interface UpdateLayerInput {
  name?: string;
  sceneId?: string | null;
  artboardId?: string | null;
  parentLayerId?: string | null;
  orderIndex?: number;
  visible?: boolean;
  locked?: boolean;
  opacity?: number;
  blendMode?: StudioBlendMode;
  color?: string | null;
}

export interface MoveLayerInput {
  layerId: string;
  parentLayerId?: string | null;
  orderIndex: number;
}

export interface DeleteLayerOptions {
  /**
   * deleteObjects: soft-delete objects in the layer.
   * reassignObjects: move objects to targetLayerId/null.
   * keepObjects: leave objects pointing to this layer. Useful only for audit/debug.
   */
  objectMode?: "deleteObjects" | "reassignObjects" | "keepObjects";
  targetLayerId?: string | null;
}

export interface LayerTreeNode extends StudioLayer {
  children: LayerTreeNode[];
}

function normalizeOpacity(value: number | undefined) {
  if (typeof value !== "number" || Number.isNaN(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

function layerScopeFilter(projectId: string, sceneId?: string | null, artboardId?: string | null) {
  return (layer: StudioLayer) => {
    if (layer.projectId !== projectId || layer.isDeleted) return false;
    if (sceneId !== undefined && layer.sceneId !== sceneId) return false;
    if (artboardId !== undefined && layer.artboardId !== artboardId) return false;
    return true;
  };
}

async function nextLayerOrderIndex(input: {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
  parentLayerId?: string | null;
}) {
  const rows = await studioDb.layers.where("projectId").equals(input.projectId).toArray();

  const siblings = rows.filter(
    (layer) =>
      !layer.isDeleted &&
      (layer.sceneId ?? null) === (input.sceneId ?? null) &&
      (layer.artboardId ?? null) === (input.artboardId ?? null) &&
      (layer.parentLayerId ?? null) === (input.parentLayerId ?? null)
  );

  return siblings.length
    ? Math.max(...siblings.map((layer) => layer.orderIndex ?? 0)) + 1
    : 0;
}

/**
 * Creates one layer.
 */
export async function createLayer(input: CreateLayerInput) {
  const orderIndex =
    input.orderIndex ??
    (await nextLayerOrderIndex({
      projectId: input.projectId,
      sceneId: input.sceneId ?? null,
      artboardId: input.artboardId ?? null,
      parentLayerId: input.parentLayerId ?? null,
    }));

  const layer: StudioLayer = {
    ...base("layer"),
    projectId: input.projectId,
    sceneId: input.sceneId ?? null,
    artboardId: input.artboardId ?? null,
    parentLayerId: input.parentLayerId ?? null,
    name: input.name?.trim() || `Layer ${orderIndex + 1}`,
    orderIndex,
    visible: input.visible ?? true,
    locked: input.locked ?? false,
    opacity: normalizeOpacity(input.opacity),
    blendMode: input.blendMode ?? "normal",
    color: input.color ?? null,
  };

  await studioDb.layers.put(layer);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId: layer.sceneId ?? null,
    operation: "create",
    label: `Created layer ${layer.name}`,
    after: layer,
  });

  return layer;
}

/**
 * Gets one active layer by local id.
 */
export async function getLayer(layerId: string) {
  const layer = await studioDb.layers.get(layerId);
  return layer && !layer.isDeleted ? layer : null;
}

/**
 * Gets one layer even when soft-deleted.
 */
export async function getLayerIncludingDeleted(layerId: string) {
  return (await studioDb.layers.get(layerId)) ?? null;
}

/**
 * Lists active layers for a project, optionally scoped by scene/artboard.
 */
export async function listLayers(input: {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
}) {
  const rows = await studioDb.layers.where("projectId").equals(input.projectId).toArray();

  return rows
    .filter(layerScopeFilter(input.projectId, input.sceneId, input.artboardId))
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
}

/**
 * Lists layers for one scene.
 */
export async function listSceneLayers(projectId: string, sceneId: string) {
  return listLayers({ projectId, sceneId });
}

/**
 * Lists layers for one artboard.
 */
export async function listArtboardLayers(projectId: string, artboardId: string) {
  return listLayers({ projectId, artboardId });
}

/**
 * Builds a nested layer tree from active layers.
 */
export async function listLayerTree(input: {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
}) {
  const layers = await listLayers(input);
  const nodeMap = new Map<string, LayerTreeNode>();

  layers.forEach((layer) => {
    nodeMap.set(layer.localId, { ...layer, children: [] });
  });

  const roots: LayerTreeNode[] = [];

  nodeMap.forEach((node) => {
    const parentId = node.parentLayerId ?? null;
    const parent = parentId ? nodeMap.get(parentId) : null;

    if (parent) parent.children.push(node);
    else roots.push(node);
  });

  const sortNodes = (nodes: LayerTreeNode[]) => {
    nodes.sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
    nodes.forEach((node) => sortNodes(node.children));
  };

  sortNodes(roots);
  return roots;
}

/**
 * Updates one layer and records history.
 */
export async function updateLayer(layerId: string, updates: UpdateLayerInput) {
  const before = await getLayer(layerId);
  if (!before) return null;

  const timestamp = now();
  const next: StudioLayer = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    opacity:
      updates.opacity === undefined ? before.opacity : normalizeOpacity(updates.opacity),
    updatedAt: timestamp,
  };

  await studioDb.layers.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId ?? null,
    operation: "update",
    label: `Updated layer ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Renames one layer.
 */
export async function renameLayer(layerId: string, name: string) {
  return updateLayer(layerId, { name });
}

/**
 * Sets layer visibility.
 */
export async function setLayerVisible(layerId: string, visible: boolean) {
  return updateLayer(layerId, { visible });
}

/**
 * Toggles layer visibility.
 */
export async function toggleLayerVisible(layerId: string) {
  const layer = await getLayer(layerId);
  if (!layer) return null;
  return setLayerVisible(layerId, !layer.visible);
}

/**
 * Sets layer lock state.
 */
export async function setLayerLocked(layerId: string, locked: boolean) {
  return updateLayer(layerId, { locked });
}

/**
 * Toggles layer lock state.
 */
export async function toggleLayerLocked(layerId: string) {
  const layer = await getLayer(layerId);
  if (!layer) return null;
  return setLayerLocked(layerId, !layer.locked);
}

/**
 * Sets layer opacity.
 */
export async function setLayerOpacity(layerId: string, opacity: number) {
  return updateLayer(layerId, { opacity });
}

/**
 * Moves one layer to a parent/order position.
 */
export async function moveLayer(input: MoveLayerInput) {
  const layer = await getLayer(input.layerId);
  if (!layer) return null;

  if (input.parentLayerId === input.layerId) {
    throw new Error("A layer cannot be its own parent.");
  }

  const parentLayer = input.parentLayerId
    ? await getLayer(input.parentLayerId)
    : null;

  if (input.parentLayerId && !parentLayer) {
    throw new Error("Target parent layer was not found.");
  }

  if (parentLayer && parentLayer.projectId !== layer.projectId) {
    throw new Error("Cannot move a layer under a parent from another project.");
  }

  return updateLayer(input.layerId, {
    parentLayerId: input.parentLayerId ?? null,
    orderIndex: input.orderIndex,
    sceneId: parentLayer?.sceneId ?? layer.sceneId ?? null,
    artboardId: parentLayer?.artboardId ?? layer.artboardId ?? null,
  });
}

/**
 * Reorders sibling layers.
 */
export async function reorderLayers(layerIds: string[]) {
  if (!layerIds.length) return [];

  const layers = await studioDb.layers.bulkGet(layerIds);
  const activeLayers = layers.filter((layer): layer is StudioLayer => !!layer && !layer.isDeleted);
  const timestamp = now();

  await studioDb.transaction("rw", studioDb.layers, async () => {
    await Promise.all(
      activeLayers.map((layer, index) =>
        studioDb.layers.update(layer.localId, {
          orderIndex: index,
          updatedAt: timestamp,
        })
      )
    );
  });

  const projectIds = Array.from(new Set(activeLayers.map((layer) => layer.projectId)));
  await Promise.all(projectIds.map((projectId) => touchProject(projectId)));

  if (activeLayers[0]) {
    await addHistory({
      projectId: activeLayers[0].projectId,
      sceneId: activeLayers[0].sceneId ?? null,
      operation: "move",
      label: "Reordered layers",
      after: layerIds,
    });
  }

  return layerIds.length;
}

/**
 * Duplicates one layer. Objects are not duplicated here; objects.ts should own
 * deep object duplication. This creates a layer shell with the same settings.
 */
export async function duplicateLayer(layerId: string, name?: string) {
  const source = await getLayer(layerId);
  if (!source) return null;

  const layer: StudioLayer = {
    ...source,
    ...base("layer"),
    name: name?.trim() || `${source.name} Copy`,
    orderIndex: source.orderIndex + 1,
    isDeleted: false,
  };

  await studioDb.layers.put(layer);
  await touchProject(layer.projectId);

  await addHistory({
    projectId: layer.projectId,
    sceneId: layer.sceneId ?? null,
    operation: "duplicate",
    label: `Duplicated layer ${source.name}`,
    before: source,
    after: layer,
    metadata: { sourceLayerId: source.localId },
  });

  return layer;
}

/**
 * Moves canvas objects from one layer to another layer/null.
 */
export async function reassignLayerObjects(
  layerId: string,
  targetLayerId: string | null = null
) {
  const layer = await getLayerIncludingDeleted(layerId);
  if (!layer) return 0;

  const rows = await studioDb.canvasObjects.where("layerId").equals(layerId).toArray();
  const activeRows = rows.filter((object) => !object.isDeleted);
  const timestamp = now();

  await studioDb.transaction("rw", studioDb.canvasObjects, async () => {
    await Promise.all(
      activeRows.map((object) =>
        studioDb.canvasObjects.update(object.localId, {
          layerId: targetLayerId,
          updatedAt: timestamp,
        })
      )
    );
  });

  await touchProject(layer.projectId);
  return activeRows.length;
}

/**
 * Soft-deletes objects inside a layer.
 */
export async function softDeleteLayerObjects(layerId: string) {
  const layer = await getLayerIncludingDeleted(layerId);
  if (!layer) return 0;

  const rows = await studioDb.canvasObjects.where("layerId").equals(layerId).toArray();
  const activeRows = rows.filter((object) => !object.isDeleted);
  const timestamp = now();

  await studioDb.transaction("rw", studioDb.canvasObjects, async () => {
    await Promise.all(
      activeRows.map((object) =>
        studioDb.canvasObjects.update(object.localId, {
          isDeleted: true,
          updatedAt: timestamp,
        })
      )
    );
  });

  await touchProject(layer.projectId);
  return activeRows.length;
}

/**
 * Soft-deletes one layer.
 */
export async function softDeleteLayer(
  layerId: string,
  options: DeleteLayerOptions = {}
) {
  const layer = await getLayer(layerId);
  if (!layer) return null;

  const timestamp = now();
  const groupId = createHistoryGroupId("delete_layer");
  const objectMode = options.objectMode ?? "reassignObjects";

  const children = await studioDb.layers.where("parentLayerId").equals(layerId).toArray();
  const activeChildren = children.filter((child) => !child.isDeleted);

  await studioDb.transaction("rw", [studioDb.layers, studioDb.canvasObjects], async () => {
    await studioDb.layers.update(layerId, {
      isDeleted: true,
      updatedAt: timestamp,
    });

    await Promise.all(
      activeChildren.map((child) =>
        studioDb.layers.update(child.localId, {
          parentLayerId: layer.parentLayerId ?? null,
          updatedAt: timestamp,
        })
      )
    );

    if (objectMode === "deleteObjects") {
      const objects = await studioDb.canvasObjects.where("layerId").equals(layerId).toArray();
      await Promise.all(
        objects
          .filter((object) => !object.isDeleted)
          .map((object) =>
            studioDb.canvasObjects.update(object.localId, {
              isDeleted: true,
              updatedAt: timestamp,
            })
          )
      );
    }

    if (objectMode === "reassignObjects") {
      const objects = await studioDb.canvasObjects.where("layerId").equals(layerId).toArray();
      await Promise.all(
        objects
          .filter((object) => !object.isDeleted)
          .map((object) =>
            studioDb.canvasObjects.update(object.localId, {
              layerId: options.targetLayerId ?? null,
              updatedAt: timestamp,
            })
          )
      );
    }
  });

  const next: StudioLayer = {
    ...layer,
    isDeleted: true,
    updatedAt: timestamp,
  };

  await touchProject(layer.projectId);

  await addHistory({
    projectId: layer.projectId,
    sceneId: layer.sceneId ?? null,
    operation: "delete",
    label: `Deleted layer ${layer.name}`,
    before: layer,
    after: next,
    groupId,
    metadata: { objectMode, targetLayerId: options.targetLayerId ?? null },
  });

  return next;
}

/**
 * Restores one soft-deleted layer.
 */
export async function restoreLayer(layerId: string) {
  const layer = await getLayerIncludingDeleted(layerId);
  if (!layer) return null;

  const timestamp = now();
  const next: StudioLayer = {
    ...layer,
    isDeleted: false,
    updatedAt: timestamp,
  };

  await studioDb.layers.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId ?? null,
    operation: "update",
    label: `Restored layer ${next.name}`,
    before: layer,
    after: next,
  });

  return next;
}

/**
 * Permanently deletes a layer and optionally contained objects.
 */
export async function deleteLayerPermanently(
  layerId: string,
  options: DeleteLayerOptions = {}
) {
  const layer = await getLayerIncludingDeleted(layerId);
  if (!layer) return { deleted: false, layerId, objects: 0 };

  const objectMode = options.objectMode ?? "reassignObjects";
  const objects = await studioDb.canvasObjects.where("layerId").equals(layerId).primaryKeys();
  const children = await studioDb.layers.where("parentLayerId").equals(layerId).toArray();
  const timestamp = now();

  await studioDb.transaction("rw", [studioDb.layers, studioDb.canvasObjects], async () => {
    await Promise.all(
      children.map((child) =>
        studioDb.layers.update(child.localId, {
          parentLayerId: layer.parentLayerId ?? null,
          updatedAt: timestamp,
        })
      )
    );

    if (objectMode === "deleteObjects") {
      await studioDb.canvasObjects.bulkDelete(objects as string[]);
    }

    if (objectMode === "reassignObjects") {
      const rows = await studioDb.canvasObjects.where("layerId").equals(layerId).toArray();
      await Promise.all(
        rows.map((object) =>
          studioDb.canvasObjects.update(object.localId, {
            layerId: options.targetLayerId ?? null,
            updatedAt: timestamp,
          })
        )
      );
    }

    await studioDb.layers.delete(layerId);
  });

  await touchProject(layer.projectId);

  return {
    deleted: true,
    layerId,
    objects: objects.length,
  };
}

/**
 * Returns a compact layer summary.
 */
export async function getLayerSummary(layerId: string) {
  const layer = await getLayer(layerId);
  if (!layer) return null;

  const [objects, childLayers] = await Promise.all([
    studioDb.canvasObjects.where("layerId").equals(layerId).count(),
    studioDb.layers.where("parentLayerId").equals(layerId).count(),
  ]);

  return {
    layer,
    counts: {
      objects,
      childLayers,
    },
  };
}
