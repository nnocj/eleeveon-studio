import { studioDb } from "../db";
import type {
  StudioCanvasObject,
  StudioComponentDefinition,
  StudioObjectKind,
} from "../types";
import { addHistory } from "./history";
import { base, now } from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Components
 * =============================================================================
 *
 * Component utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating reusable component definitions from canvas objects.
 * - Creating component instances from saved component definitions.
 * - Listing, searching, updating, duplicating and deleting components.
 * - Refreshing component snapshots from their source object.
 * - Detaching component instances into normal editable canvas objects.
 * - Finding all instances of a component across scenes/artboards/levels/pages.
 *
 * WHY THIS MATTERS
 * - Scenes in Eleeveon Studio are flexible. A scene can be a page, slide, sheet,
 *   level, stage, shot, dashboard or lesson step depending on the project kind.
 * - Components therefore must not assume one fixed scene meaning.
 * - A component is simply a reusable object snapshot that can be placed anywhere
 *   inside a project: pages, slides, dashboards, games, simulations or lessons.
 *
 * IMPORTANT
 * - This file may import studioDb.
 * - This file should not render components. Rendering belongs in renderer.ts/UI.
 * - This file should not create specialized object data from scratch. Use
 *   objects.ts/tables.ts/charts.ts/ide.ts/games.ts/simulations.ts for that.
 * - Components store object snapshots, while actual placed instances remain in
 *   canvasObjects so they can be layered, animated, edited and exported normally.
 * =============================================================================
 */

export interface CreateComponentFromObjectInput {
  objectId: string;
  name?: string;
  description?: string | null;
  tags?: string[];
  props?: StudioComponentDefinition["props"];
}

export interface CreateComponentInput {
  projectId: string;
  name: string;
  description?: string | null;
  sourceObjectId?: string | null;
  objectSnapshot: unknown;
  tags?: string[];
  props?: StudioComponentDefinition["props"];
}

export interface UpdateComponentInput {
  name?: string;
  description?: string | null;
  sourceObjectId?: string | null;
  objectSnapshot?: unknown;
  tags?: string[];
  props?: StudioComponentDefinition["props"];
}

export interface CreateComponentInstanceInput {
  componentId: string;
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
  x?: number;
  y?: number;
  name?: string;
  overrides?: Partial<StudioCanvasObject>;
}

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

function snapshotObject(object: StudioCanvasObject) {
  const snapshot = clone(object);

  // Component snapshots should not carry database identity/timestamps as the
  // canonical source. New instances receive fresh local ids and timestamps.
  return {
    ...snapshot,
    localId: undefined,
    createdAt: undefined,
    updatedAt: undefined,
    isDeleted: false,
  };
}

function objectFromSnapshot(input: {
  component: StudioComponentDefinition;
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
  x?: number;
  y?: number;
  name?: string;
  overrides?: Partial<StudioCanvasObject>;
}): StudioCanvasObject {
  const snapshot = clone(input.component.objectSnapshot) as Partial<StudioCanvasObject>;
  const timestamp = now();

  return {
    ...(snapshot as StudioCanvasObject),
    ...base("object"),
    projectId: input.component.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? snapshot.artboardId ?? null,
    layerId: input.layerId ?? snapshot.layerId ?? null,
    masterId: snapshot.masterId ?? null,
    componentId: input.component.localId,
    componentInstanceId: `instance_${timestamp}_${Math.random().toString(36).slice(2, 8)}`,
    kind: (snapshot.kind ?? "component") as StudioObjectKind,
    name: input.name?.trim() || `${input.component.name} Instance`,
    x: input.x ?? snapshot.x ?? 80,
    y: input.y ?? snapshot.y ?? 80,
    width: snapshot.width ?? 220,
    height: snapshot.height ?? 120,
    rotation: snapshot.rotation ?? 0,
    opacity: snapshot.opacity ?? 1,
    zIndex: snapshot.zIndex ?? timestamp,
    locked: snapshot.locked ?? false,
    hidden: snapshot.hidden ?? false,
    metadata: {
      ...(snapshot.metadata ?? {}),
      componentName: input.component.name,
      componentSourceObjectId: input.component.sourceObjectId ?? null,
    },
    ...(input.overrides ?? {}),
    localId: base("object").localId,
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
  };
}

/**
 * Creates a reusable component definition from a raw snapshot.
 */
export async function createComponent(input: CreateComponentInput) {
  const component: StudioComponentDefinition = {
    ...base("component"),
    projectId: input.projectId,
    name: input.name.trim() || "Untitled Component",
    description: input.description ?? null,
    sourceObjectId: input.sourceObjectId ?? null,
    objectSnapshot: clone(input.objectSnapshot),
    props: input.props ?? [],
    tags: normalizeTags(input.tags),
  };

  await studioDb.components.put(component);
  await touchProject(component.projectId);

  await addHistory({
    projectId: component.projectId,
    objectId: component.sourceObjectId ?? null,
    operation: "create",
    label: `Created component ${component.name}`,
    after: component,
  });

  return component;
}

/**
 * Creates a component definition from an existing canvas object.
 */
export async function createComponentFromObject(input: CreateComponentFromObjectInput) {
  const object = await studioDb.canvasObjects.get(input.objectId);
  if (!object || object.isDeleted) return null;

  return createComponent({
    projectId: object.projectId,
    name: input.name?.trim() || object.name || "Component",
    description: input.description ?? null,
    sourceObjectId: object.localId,
    objectSnapshot: snapshotObject(object),
    props: input.props ?? [],
    tags: input.tags ?? [object.kind],
  });
}

/**
 * Gets one active component definition.
 */
export async function getComponent(componentId: string) {
  const component = await studioDb.components.get(componentId);
  return component && !component.isDeleted ? component : null;
}

/**
 * Gets one component definition even if soft-deleted.
 */
export async function getComponentIncludingDeleted(componentId: string) {
  return (await studioDb.components.get(componentId)) ?? null;
}

/**
 * Lists active component definitions for a project.
 */
export async function listComponents(projectId: string) {
  const rows = await studioDb.components.where("projectId").equals(projectId).toArray();

  return rows
    .filter((component) => !component.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Searches active components by name, description or tag.
 */
export async function searchComponents(projectId: string, query: string) {
  const normalized = query.trim().toLowerCase();
  const rows = await listComponents(projectId);
  if (!normalized) return rows;

  return rows.filter((component) => {
    return (
      component.name.toLowerCase().includes(normalized) ||
      component.description?.toLowerCase().includes(normalized) ||
      component.tags?.some((tag) => tag.toLowerCase().includes(normalized))
    );
  });
}

/**
 * Updates one component definition.
 */
export async function updateComponent(componentId: string, updates: UpdateComponentInput) {
  const before = await getComponent(componentId);
  if (!before) return null;

  const next: StudioComponentDefinition = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    description: updates.description === undefined ? before.description : updates.description,
    sourceObjectId: updates.sourceObjectId === undefined ? before.sourceObjectId : updates.sourceObjectId,
    objectSnapshot: updates.objectSnapshot === undefined ? before.objectSnapshot : clone(updates.objectSnapshot),
    props: updates.props ?? before.props,
    tags: updates.tags ? normalizeTags(updates.tags) : before.tags,
    updatedAt: now(),
  };

  await studioDb.components.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    objectId: next.sourceObjectId ?? null,
    operation: "update",
    label: `Updated component ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Refreshes a component snapshot from its current source canvas object.
 */
export async function refreshComponentFromSource(componentId: string) {
  const component = await getComponent(componentId);
  if (!component?.sourceObjectId) return null;

  const source = await studioDb.canvasObjects.get(component.sourceObjectId);
  if (!source || source.isDeleted) return null;

  return updateComponent(componentId, {
    objectSnapshot: snapshotObject(source),
    tags: normalizeTags([...(component.tags ?? []), source.kind]),
  });
}

/**
 * Places a component instance into any scene/page/slide/level/stage/dashboard.
 */
export async function createComponentInstance(input: CreateComponentInstanceInput) {
  const component = await getComponent(input.componentId);
  if (!component) return null;

  const scene = await studioDb.scenes.get(input.sceneId);
  if (!scene || scene.isDeleted || scene.projectId !== component.projectId) return null;

  const object = objectFromSnapshot({
    component,
    sceneId: input.sceneId,
    artboardId: input.artboardId,
    layerId: input.layerId,
    x: input.x,
    y: input.y,
    name: input.name,
    overrides: input.overrides,
  });

  await studioDb.canvasObjects.put(object);
  await touchProject(object.projectId);

  await addHistory({
    projectId: object.projectId,
    sceneId: object.sceneId,
    objectId: object.localId,
    operation: "create",
    label: `Placed component ${component.name}`,
    after: object,
    metadata: { componentId: component.localId },
  });

  return object;
}

/**
 * Lists all active instances of one component.
 */
export async function listComponentInstances(componentId: string) {
  const rows = await studioDb.canvasObjects.where("componentId").equals(componentId).toArray();

  return rows
    .filter((object) => !object.isDeleted)
    .sort((a, b) => a.sceneId.localeCompare(b.sceneId) || a.zIndex - b.zIndex);
}

/**
 * Detaches a component instance so it becomes a normal editable canvas object.
 */
export async function detachComponentInstance(objectId: string) {
  const before = await studioDb.canvasObjects.get(objectId);
  if (!before || before.isDeleted) return null;

  const next: StudioCanvasObject = {
    ...before,
    componentId: null,
    componentInstanceId: null,
    metadata: {
      ...(before.metadata ?? {}),
      detachedFromComponentId: before.componentId ?? null,
      detachedAt: now(),
    },
    updatedAt: now(),
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "update",
    label: `Detached ${next.name} from component`,
    before,
    after: next,
  });

  return next;
}

/**
 * Applies the latest component snapshot to all active instances.
 *
 * Positioning/layer/artboard fields are preserved so instances stay where users
 * placed them. Visual/content fields come from the component snapshot.
 */
export async function syncComponentInstances(componentId: string) {
  const component = await getComponent(componentId);
  if (!component) return 0;

  const instances = await listComponentInstances(componentId);
  const snapshot = clone(component.objectSnapshot) as Partial<StudioCanvasObject>;
  const timestamp = now();

  await studioDb.transaction("rw", [studioDb.canvasObjects, studioDb.projects], async () => {
    await Promise.all(
      instances.map((instance) => {
        const next: StudioCanvasObject = {
          ...instance,
          ...snapshot,
          localId: instance.localId,
          projectId: instance.projectId,
          sceneId: instance.sceneId,
          artboardId: instance.artboardId,
          layerId: instance.layerId,
          componentId: component.localId,
          componentInstanceId: instance.componentInstanceId,
          x: instance.x,
          y: instance.y,
          zIndex: instance.zIndex,
          createdAt: instance.createdAt,
          updatedAt: timestamp,
          isDeleted: false,
          metadata: {
            ...(snapshot.metadata ?? {}),
            ...(instance.metadata ?? {}),
            syncedFromComponentAt: timestamp,
          },
        };

        return studioDb.canvasObjects.put(next);
      })
    );

    if (instances[0]) await touchProject(instances[0].projectId);
  });

  await addHistory({
    projectId: component.projectId,
    operation: "update",
    label: `Synced ${instances.length} component instance(s)`,
    after: { componentId, count: instances.length },
  });

  return instances.length;
}

/**
 * Duplicates one component definition without placing an instance.
 */
export async function duplicateComponent(componentId: string, name?: string) {
  const source = await getComponent(componentId);
  if (!source) return null;

  const copy: StudioComponentDefinition = {
    ...source,
    ...base("component"),
    name: name?.trim() || `${source.name} Copy`,
    sourceObjectId: source.sourceObjectId ?? null,
    objectSnapshot: clone(source.objectSnapshot),
    props: clone(source.props ?? []),
    tags: clone(source.tags ?? []),
    isDeleted: false,
  };

  await studioDb.components.put(copy);
  await touchProject(copy.projectId);

  await addHistory({
    projectId: copy.projectId,
    operation: "duplicate",
    label: `Duplicated component ${source.name}`,
    before: source,
    after: copy,
  });

  return copy;
}

/**
 * Soft-deletes one component definition.
 * Existing placed instances are not deleted; they can be detached or kept.
 */
export async function softDeleteComponent(componentId: string) {
  const before = await getComponent(componentId);
  if (!before) return null;

  const next: StudioComponentDefinition = {
    ...before,
    isDeleted: true,
    updatedAt: now(),
  };

  await studioDb.components.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    operation: "delete",
    label: `Deleted component ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Restores one soft-deleted component definition.
 */
export async function restoreComponent(componentId: string) {
  const before = await getComponentIncludingDeleted(componentId);
  if (!before) return null;

  const next: StudioComponentDefinition = {
    ...before,
    isDeleted: false,
    updatedAt: now(),
  };

  await studioDb.components.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    operation: "update",
    label: `Restored component ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Permanently removes a component definition from IndexedDB.
 * Instances remain in canvasObjects but keep their old componentId reference.
 */
export async function deleteComponentPermanently(componentId: string) {
  const component = await getComponentIncludingDeleted(componentId);
  if (!component) return false;

  await studioDb.components.delete(componentId);
  await touchProject(component.projectId);
  return true;
}

/**
 * Returns a compact component library summary for panels.
 */
export async function getComponentLibrarySummary(projectId: string) {
  const components = await listComponents(projectId);
  const instanceRows = await studioDb.canvasObjects.where("projectId").equals(projectId).toArray();

  const activeInstances = instanceRows.filter((object) => !object.isDeleted && object.componentId);
  const byComponentId = activeInstances.reduce<Record<string, number>>((acc, object) => {
    if (!object.componentId) return acc;
    acc[object.componentId] = (acc[object.componentId] ?? 0) + 1;
    return acc;
  }, {});

  return {
    totalComponents: components.length,
    totalInstances: activeInstances.length,
    components: components.map((component) => ({
      component,
      instances: byComponentId[component.localId] ?? 0,
    })),
  };
}
