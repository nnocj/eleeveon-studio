import { studioDb } from "../db";
import type {
  StudioBlendMode,
  StudioCanvasObject,
  StudioChartData,
  StudioConstraints,
  StudioGameData,
  StudioLineData,
  StudioLinkData,
  StudioObjectEffects,
  StudioObjectKind,
  StudioShapeData,
  StudioSheetData,
  StudioTableData,
  StudioTextStyle,
  StudioTransform3D,
  StudioVisibility,
  StudioWorkbookData,
} from "../types";
import { addHistory, createHistoryGroupId } from "./history";
import { base, defaultObjectSize, now } from "./helpers";
import { touchProject } from "./projects";
import { objectLabelForKind } from "../modules";

/**
 * =============================================================================
 * Eleeveon Studio Local Objects
 * =============================================================================
 *
 * Canvas object utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating and placing canvas objects.
 * - Listing objects by project, scene, artboard, layer, asset and parent.
 * - Updating transforms, style, text, data payloads and runtime metadata.
 * - Moving, resizing, rotating, locking, hiding and reordering objects.
 * - Duplicating, grouping, ungrouping and soft/permanent deleting objects.
 *
 * IMPORTANT
 * - This file may import studioDb.
 * - Table/spreadsheet/chart formulas should stay in their own modules.
 * - This file only stores object data. It should not render objects.
 * =============================================================================
 */

export interface CreateObjectInput {
  projectId: string;
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
  masterId?: string | null;
  componentId?: string | null;
  componentInstanceId?: string | null;
  parentObjectId?: string | null;

  kind: StudioObjectKind;
  name?: string;

  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  opacity?: number;
  zIndex?: number;
  scaleX?: number;
  scaleY?: number;
  transform3d?: StudioTransform3D | null;

  locked?: boolean;
  hidden?: boolean;
  visibility?: StudioVisibility;

  text?: string | null;
  richText?: unknown;
  styleId?: string | null;

  fill?: string | null;
  stroke?: string | null;
  strokeWidth?: number;
  blendMode?: StudioBlendMode;

  fontSize?: number;
  fontFamily?: string;
  fontWeight?: string;
  textAlign?: StudioCanvasObject["textAlign"];
  verticalAlign?: StudioCanvasObject["verticalAlign"];
  textStyle?: StudioTextStyle;

  assetId?: string | null;

  radius?: number;
  borderRadius?: number;

  constraints?: StudioConstraints;
  autoLayout?: StudioCanvasObject["autoLayout"];

  shapeData?: StudioShapeData | null;
  lineData?: StudioLineData | null;
  tableData?: StudioTableData | null;
  sheetData?: StudioSheetData | null;
  workbookData?: StudioWorkbookData | null;
  chartData?: StudioChartData | null;
  linkData?: StudioLinkData | null;
  effects?: StudioObjectEffects | null;
  gameData?: StudioGameData | null;
  cameraData?: StudioCanvasObject["cameraData"] | null;
  importData?: StudioCanvasObject["importData"] | null;

  metadata?: Record<string, unknown>;
  style?: Record<string, unknown>;
}

export interface UpdateObjectInput {
  sceneId?: string;
  artboardId?: string | null;
  layerId?: string | null;
  masterId?: string | null;
  componentId?: string | null;
  componentInstanceId?: string | null;
  parentObjectId?: string | null;

  kind?: StudioObjectKind;
  name?: string;

  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  opacity?: number;
  zIndex?: number;
  scaleX?: number;
  scaleY?: number;
  transform3d?: StudioTransform3D | null;

  locked?: boolean;
  hidden?: boolean;
  visibility?: StudioVisibility;

  text?: string | null;
  richText?: unknown;
  styleId?: string | null;

  fill?: string | null;
  stroke?: string | null;
  strokeWidth?: number;
  blendMode?: StudioBlendMode;

  fontSize?: number;
  fontFamily?: string;
  fontWeight?: string;
  textAlign?: StudioCanvasObject["textAlign"];
  verticalAlign?: StudioCanvasObject["verticalAlign"];
  textStyle?: StudioTextStyle;

  assetId?: string | null;

  radius?: number;
  borderRadius?: number;

  constraints?: StudioConstraints;
  autoLayout?: StudioCanvasObject["autoLayout"];

  shapeData?: StudioShapeData | null;
  lineData?: StudioLineData | null;
  tableData?: StudioTableData | null;
  sheetData?: StudioSheetData | null;
  workbookData?: StudioWorkbookData | null;
  chartData?: StudioChartData | null;
  linkData?: StudioLinkData | null;
  effects?: StudioObjectEffects | null;
  gameData?: StudioGameData | null;
  cameraData?: StudioCanvasObject["cameraData"] | null;
  importData?: StudioCanvasObject["importData"] | null;

  metadata?: Record<string, unknown>;
  style?: Record<string, unknown>;
}

export interface DuplicateObjectOptions {
  name?: string;
  xOffset?: number;
  yOffset?: number;
  keepParent?: boolean;
  targetLayerId?: string | null;
  targetArtboardId?: string | null;
}

export interface GroupObjectsOptions {
  name?: string;
  layerId?: string | null;
  artboardId?: string | null;
}

export interface ObjectBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function normalizeOpacity(value: number | undefined) {
  if (typeof value !== "number" || Number.isNaN(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

function normalizeSize(value: number | undefined, fallback: number) {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return Math.max(1, value);
}

function remapId(idValue: string | null | undefined, idMap: Map<string, string>) {
  return idValue ? idMap.get(idValue) ?? idValue : idValue ?? null;
}

async function nextObjectZIndex(input: {
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
}) {
  const rows = await studioDb.canvasObjects.where("sceneId").equals(input.sceneId).toArray();
  const scoped = rows.filter(
    (object) =>
      !object.isDeleted &&
      (input.artboardId === undefined || (object.artboardId ?? null) === (input.artboardId ?? null)) &&
      (input.layerId === undefined || (object.layerId ?? null) === (input.layerId ?? null))
  );

  return scoped.length ? Math.max(...scoped.map((object) => object.zIndex ?? 0)) + 1 : 0;
}

function objectBounds(objects: StudioCanvasObject[]): ObjectBounds {
  if (!objects.length) return { x: 0, y: 0, width: 1, height: 1 };

  const left = Math.min(...objects.map((object) => object.x));
  const top = Math.min(...objects.map((object) => object.y));
  const right = Math.max(...objects.map((object) => object.x + object.width));
  const bottom = Math.max(...objects.map((object) => object.y + object.height));

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

function defaultTextForKind(kind: StudioObjectKind) {
  switch (kind) {
    case "heading":
      return "Heading";
    case "paragraph":
      return "Write your paragraph here.";
    case "quote":
      return "Add a quote.";
    case "button":
      return "Button";
    case "text":
    case "richText":
      return "Text";
    default:
      return null;
  }
}

function withObjectDefaults(input: CreateObjectInput, zIndex: number): StudioCanvasObject {
  const size = defaultObjectSize(input.kind);

  return {
    ...base("object"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    masterId: input.masterId ?? null,
    componentId: input.componentId ?? null,
    componentInstanceId: input.componentInstanceId ?? null,
    kind: input.kind,
    name: input.name?.trim() || objectLabelForKind(input.kind),
    x: input.x ?? 0,
    y: input.y ?? 0,
    width: normalizeSize(input.width, size.width),
    height: normalizeSize(input.height, size.height),
    rotation: input.rotation ?? 0,
    opacity: normalizeOpacity(input.opacity),
    zIndex: input.zIndex ?? zIndex,
    scaleX: input.scaleX,
    scaleY: input.scaleY,
    transform3d: input.transform3d ?? null,
    locked: input.locked ?? false,
    hidden: input.hidden ?? false,
    visibility: input.visibility ?? "default",
    text: input.text ?? defaultTextForKind(input.kind),
    richText: input.richText,
    styleId: input.styleId ?? null,
    fill: input.fill ?? defaultFillForKind(input.kind),
    stroke: input.stroke ?? defaultStrokeForKind(input.kind),
    strokeWidth: input.strokeWidth ?? defaultStrokeWidthForKind(input.kind),
    blendMode: input.blendMode ?? "normal",
    fontSize: input.fontSize ?? defaultFontSizeForKind(input.kind),
    fontFamily: input.fontFamily ?? "Inter",
    fontWeight: input.fontWeight ?? defaultFontWeightForKind(input.kind),
    textAlign: input.textAlign ?? "left",
    verticalAlign: input.verticalAlign ?? "top",
    textStyle: input.textStyle,
    assetId: input.assetId ?? null,
    radius: input.radius,
    borderRadius: input.borderRadius,
    parentObjectId: input.parentObjectId ?? null,
    constraints: input.constraints,
    autoLayout: input.autoLayout,
    shapeData: input.shapeData ?? null,
    lineData: input.lineData ?? null,
    tableData: input.tableData ?? null,
    sheetData: input.sheetData ?? null,
    workbookData: input.workbookData ?? null,
    chartData: input.chartData ?? null,
    linkData: input.linkData ?? null,
    effects: input.effects ?? null,
    gameData: input.gameData ?? null,
    cameraData: input.cameraData ?? null,
    importData: input.importData ?? null,
    metadata: input.metadata ?? {},
    style: input.style ?? {},
  };
}

function defaultFillForKind(kind: StudioObjectKind) {
  if (["rect", "circle", "shape", "button", "frame", "group"].includes(kind)) return "#ffffff";
  if (["line", "arrow", "connector", "path", "freehand", "pen", "highlighter"].includes(kind)) return null;
  return null;
}

function defaultStrokeForKind(kind: StudioObjectKind) {
  if (["line", "arrow", "connector", "path", "freehand", "pen", "highlighter"].includes(kind)) return "#111827";
  if (["rect", "circle", "shape", "button", "frame"].includes(kind)) return "#d1d5db";
  return null;
}

function defaultStrokeWidthForKind(kind: StudioObjectKind) {
  if (["line", "arrow", "connector", "path", "freehand", "pen", "highlighter"].includes(kind)) return 2;
  if (["rect", "circle", "shape", "button", "frame"].includes(kind)) return 1;
  return 0;
}

function defaultFontSizeForKind(kind: StudioObjectKind) {
  if (kind === "heading") return 32;
  if (kind === "button") return 16;
  return 16;
}

function defaultFontWeightForKind(kind: StudioObjectKind) {
  if (kind === "heading") return "700";
  if (kind === "button") return "600";
  return "400";
}

/**
 * Creates one canvas object.
 */
export async function createObject(input: CreateObjectInput) {
  const zIndex = await nextObjectZIndex({
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
  });
  const object = withObjectDefaults(input, zIndex);

  await studioDb.canvasObjects.put(object);
  await touchProject(object.projectId);

  await addHistory({
    projectId: object.projectId,
    sceneId: object.sceneId,
    objectId: object.localId,
    operation: "create",
    label: `Created ${object.name}`,
    after: object,
  });

  return object;
}

/**
 * Creates many canvas objects in one transaction.
 */
export async function createObjects(inputs: CreateObjectInput[]) {
  if (!inputs.length) return [];

  const objects: StudioCanvasObject[] = [];

  for (const input of inputs) {
    const zIndex = await nextObjectZIndex({
      sceneId: input.sceneId,
      artboardId: input.artboardId ?? null,
      layerId: input.layerId ?? null,
    });
    objects.push(withObjectDefaults(input, input.zIndex ?? zIndex + objects.length));
  }

  await studioDb.canvasObjects.bulkPut(objects);

  const projectIds = Array.from(new Set(objects.map((object) => object.projectId)));
  await Promise.all(projectIds.map((projectId) => touchProject(projectId)));

  await Promise.all(
    objects.map((object) =>
      addHistory({
        projectId: object.projectId,
        sceneId: object.sceneId,
        objectId: object.localId,
        operation: "create",
        label: `Created ${object.name}`,
        after: object,
      })
    )
  );

  return objects;
}

/**
 * Gets one active object.
 */
export async function getObject(objectId: string) {
  const object = await studioDb.canvasObjects.get(objectId);
  return object && !object.isDeleted ? object : null;
}

/**
 * Gets one object even when soft-deleted.
 */
export async function getObjectIncludingDeleted(objectId: string) {
  return (await studioDb.canvasObjects.get(objectId)) ?? null;
}

/**
 * Lists active objects for a project.
 */
export async function listProjectObjects(projectId: string) {
  const rows = await studioDb.canvasObjects.where("projectId").equals(projectId).toArray();
  return rows.filter((object) => !object.isDeleted).sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Lists active objects for one scene.
 */
export async function listSceneObjects(sceneId: string) {
  const rows = await studioDb.canvasObjects.where("sceneId").equals(sceneId).toArray();
  return rows.filter((object) => !object.isDeleted).sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Lists active objects for one artboard.
 */
export async function listArtboardObjects(artboardId: string) {
  const rows = await studioDb.canvasObjects.where("artboardId").equals(artboardId).toArray();
  return rows.filter((object) => !object.isDeleted).sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Lists active objects for one layer.
 */
export async function listLayerObjects(layerId: string) {
  const rows = await studioDb.canvasObjects.where("layerId").equals(layerId).toArray();
  return rows.filter((object) => !object.isDeleted).sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Lists active children of one object/group.
 */
export async function listChildObjects(parentObjectId: string) {
  const rows = await studioDb.canvasObjects.where("parentObjectId").equals(parentObjectId).toArray();
  return rows.filter((object) => !object.isDeleted).sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Lists objects placed from one asset.
 */
export async function listObjectsByAsset(assetId: string) {
  const rows = await studioDb.canvasObjects.where("assetId").equals(assetId).toArray();
  return rows.filter((object) => !object.isDeleted).sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Lists objects by kind within a project.
 */
export async function listObjectsByKind(projectId: string, kind: StudioObjectKind) {
  const rows = await studioDb.canvasObjects.where("projectId").equals(projectId).toArray();
  return rows.filter((object) => !object.isDeleted && object.kind === kind).sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Searches active objects by name, kind or text.
 */
export async function searchObjects(projectId: string, query: string) {
  const normalized = query.trim().toLowerCase();
  const rows = await listProjectObjects(projectId);
  if (!normalized) return rows;

  return rows.filter(
    (object) =>
      object.name.toLowerCase().includes(normalized) ||
      object.kind.toLowerCase().includes(normalized) ||
      object.text?.toLowerCase().includes(normalized)
  );
}

/**
 * Updates one object and records history.
 */
export async function updateObject(objectId: string, updates: UpdateObjectInput) {
  const before = await getObject(objectId);
  if (!before) return null;

  const timestamp = now();
  const next: StudioCanvasObject = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    width: updates.width !== undefined ? normalizeSize(updates.width, before.width) : before.width,
    height: updates.height !== undefined ? normalizeSize(updates.height, before.height) : before.height,
    opacity: updates.opacity !== undefined ? normalizeOpacity(updates.opacity) : before.opacity,
    updatedAt: timestamp,
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "update",
    label: `Updated ${next.name}`,
    before,
    after: next,
  });

  return next;
}

export async function moveObject(objectId: string, x: number, y: number) {
  const before = await getObject(objectId);
  if (!before) return null;

  return updateObject(objectId, { x, y });
}

export async function resizeObject(objectId: string, width: number, height: number) {
  return updateObject(objectId, { width, height });
}

export async function rotateObject(objectId: string, rotation: number) {
  return updateObject(objectId, { rotation });
}

export async function updateObjectStyle(
  objectId: string,
  updates: Pick<
    UpdateObjectInput,
    | "fill"
    | "stroke"
    | "strokeWidth"
    | "blendMode"
    | "opacity"
    | "effects"
    | "style"
    | "styleId"
    | "textStyle"
    | "fontSize"
    | "fontFamily"
    | "fontWeight"
    | "textAlign"
    | "verticalAlign"
  >
) {
  return updateObject(objectId, updates);
}

export async function updateObjectText(
  objectId: string,
  text: string | null,
  richText?: unknown
) {
  return updateObject(objectId, {
    text,
    ...(richText !== undefined ? { richText } : {}),
  });
}

export async function setObjectLocked(objectId: string, locked: boolean) {
  return updateObject(objectId, { locked });
}

export async function setObjectHidden(objectId: string, hidden: boolean) {
  return updateObject(objectId, { hidden, visibility: hidden ? "hidden" : "default" });
}

export async function setObjectLayer(objectId: string, layerId: string | null) {
  return updateObject(objectId, { layerId });
}

export async function setObjectArtboard(objectId: string, artboardId: string | null) {
  return updateObject(objectId, { artboardId });
}

export async function setObjectZIndex(objectId: string, zIndex: number) {
  return updateObject(objectId, { zIndex });
}

/**
 * Brings one object to the top of its current scene/artboard/layer stack.
 */
export async function bringObjectToFront(objectId: string) {
  const object = await getObject(objectId);
  if (!object) return null;

  const zIndex = await nextObjectZIndex({
    sceneId: object.sceneId,
    artboardId: object.artboardId ?? null,
    layerId: object.layerId ?? null,
  });

  return updateObject(objectId, { zIndex });
}

/**
 * Sends one object to the back of its current scene/artboard/layer stack.
 */
export async function sendObjectToBack(objectId: string) {
  return updateObject(objectId, { zIndex: 0 });
}

/**
 * Normalizes z indexes in one scene/artboard/layer scope.
 */
export async function normalizeObjectZIndexes(input: {
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
}) {
  const rows = await studioDb.canvasObjects.where("sceneId").equals(input.sceneId).toArray();
  const scoped = rows
    .filter(
      (object) =>
        !object.isDeleted &&
        (input.artboardId === undefined || (object.artboardId ?? null) === (input.artboardId ?? null)) &&
        (input.layerId === undefined || (object.layerId ?? null) === (input.layerId ?? null))
    )
    .sort((a, b) => a.zIndex - b.zIndex);

  const timestamp = now();

  await studioDb.transaction("rw", [studioDb.canvasObjects], async () => {
    await Promise.all(
      scoped.map((object, index) =>
        studioDb.canvasObjects.update(object.localId, {
          zIndex: index,
          updatedAt: timestamp,
        })
      )
    );
  });

  return scoped.length;
}

/**
 * Duplicates one object. Child objects are duplicated too when the source is a group.
 */
export async function duplicateObject(
  objectId: string,
  options: DuplicateObjectOptions = {}
) {
  const source = await getObject(objectId);
  if (!source) return null;

  const children = await listChildObjects(source.localId);
  const allSourceRows = [source, ...children];
  const idMap = new Map<string, string>();
  const timestamp = now();
  const xOffset = options.xOffset ?? 24;
  const yOffset = options.yOffset ?? 24;

  const clonedRows = allSourceRows.map((row, index) => {
    const localId = base("object").localId;
    idMap.set(row.localId, localId);

    return {
      ...row,
      localId,
      projectId: source.projectId,
      sceneId: source.sceneId,
      artboardId: options.targetArtboardId ?? row.artboardId ?? null,
      layerId: options.targetLayerId ?? row.layerId ?? null,
      name: index === 0 ? options.name?.trim() || `${row.name} Copy` : row.name,
      x: row.x + xOffset,
      y: row.y + yOffset,
      createdAt: timestamp,
      updatedAt: timestamp,
      isDeleted: false,
    } satisfies StudioCanvasObject;
  });

  clonedRows.forEach((row, index) => {
    const sourceRow = allSourceRows[index];
    row.parentObjectId =
      index === 0
        ? options.keepParent
          ? sourceRow.parentObjectId ?? null
          : null
        : remapId(sourceRow.parentObjectId, idMap);
  });

  await studioDb.canvasObjects.bulkPut(clonedRows);
  await touchProject(source.projectId);

  await addHistory({
    projectId: source.projectId,
    sceneId: source.sceneId,
    objectId: clonedRows[0].localId,
    operation: "duplicate",
    label: `Duplicated ${source.name}`,
    before: source,
    after: clonedRows[0],
    metadata: { sourceObjectId: source.localId },
  });

  return clonedRows[0];
}

/**
 * Groups objects by creating a group object and assigning selected objects to it.
 */
export async function groupObjects(
  objectIds: string[],
  options: GroupObjectsOptions = {}
) {
  const uniqueIds = Array.from(new Set(objectIds));
  if (!uniqueIds.length) return null;

  const rows = (await studioDb.canvasObjects.bulkGet(uniqueIds)).filter(
    (object): object is StudioCanvasObject => Boolean(object && !object.isDeleted)
  );
  if (!rows.length) return null;

  const first = rows[0];
  const bounds = objectBounds(rows);
  const group = await createObject({
    projectId: first.projectId,
    sceneId: first.sceneId,
    artboardId: options.artboardId ?? first.artboardId ?? null,
    layerId: options.layerId ?? first.layerId ?? null,
    kind: "group",
    name: options.name?.trim() || "Group",
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    fill: null,
    stroke: null,
    strokeWidth: 0,
    metadata: { groupedObjectIds: uniqueIds },
  });

  const timestamp = now();
  const groupId = createHistoryGroupId("group_objects");

  await studioDb.transaction("rw", [studioDb.canvasObjects], async () => {
    await Promise.all(
      rows.map((object) =>
        studioDb.canvasObjects.update(object.localId, {
          parentObjectId: group.localId,
          updatedAt: timestamp,
        })
      )
    );
  });

  await touchProject(first.projectId);

  await addHistory({
    projectId: first.projectId,
    sceneId: first.sceneId,
    objectId: group.localId,
    operation: "command",
    label: `Grouped ${rows.length} objects`,
    after: group,
    groupId,
    metadata: { objectIds: uniqueIds },
  });

  return group;
}

/**
 * Ungroups one group object and optionally deletes the group wrapper.
 */
export async function ungroupObject(groupObjectId: string, deleteGroup = true) {
  const group = await getObject(groupObjectId);
  if (!group) return null;

  const children = await listChildObjects(groupObjectId);
  const timestamp = now();

  await studioDb.transaction("rw", [studioDb.canvasObjects], async () => {
    await Promise.all(
      children.map((child) =>
        studioDb.canvasObjects.update(child.localId, {
          parentObjectId: null,
          updatedAt: timestamp,
        })
      )
    );

    if (deleteGroup) {
      await studioDb.canvasObjects.update(group.localId, {
        isDeleted: true,
        updatedAt: timestamp,
      });
    }
  });

  await touchProject(group.projectId);

  await addHistory({
    projectId: group.projectId,
    sceneId: group.sceneId,
    objectId: group.localId,
    operation: "command",
    label: `Ungrouped ${group.name}`,
    before: group,
    after: { childCount: children.length, deletedGroup: deleteGroup },
  });

  return children.length;
}

/**
 * Soft-deletes one object. Child objects are soft-deleted too by default.
 */
export async function softDeleteObject(objectId: string, includeChildren = true) {
  const object = await getObject(objectId);
  if (!object) return null;

  const timestamp = now();
  const children = includeChildren ? await listChildObjects(objectId) : [];

  await studioDb.transaction("rw", [studioDb.canvasObjects], async () => {
    await studioDb.canvasObjects.update(object.localId, {
      isDeleted: true,
      updatedAt: timestamp,
    });

    await Promise.all(
      children.map((child) =>
        studioDb.canvasObjects.update(child.localId, {
          isDeleted: true,
          updatedAt: timestamp,
        })
      )
    );
  });

  await touchProject(object.projectId);

  const next = { ...object, isDeleted: true, updatedAt: timestamp };

  await addHistory({
    projectId: object.projectId,
    sceneId: object.sceneId,
    objectId: object.localId,
    operation: "delete",
    label: `Deleted ${object.name}`,
    before: object,
    after: next,
    metadata: { deletedChildren: children.length },
  });

  return next;
}

/**
 * Restores one soft-deleted object.
 */
export async function restoreObject(objectId: string, includeChildren = true) {
  const object = await getObjectIncludingDeleted(objectId);
  if (!object) return null;

  const timestamp = now();
  const children = includeChildren ? await listChildObjectsIncludingDeleted(objectId) : [];

  await studioDb.transaction("rw", [studioDb.canvasObjects], async () => {
    await studioDb.canvasObjects.update(object.localId, {
      isDeleted: false,
      updatedAt: timestamp,
    });

    await Promise.all(
      children.map((child) =>
        studioDb.canvasObjects.update(child.localId, {
          isDeleted: false,
          updatedAt: timestamp,
        })
      )
    );
  });

  await touchProject(object.projectId);

  const next = { ...object, isDeleted: false, updatedAt: timestamp };

  await addHistory({
    projectId: object.projectId,
    sceneId: object.sceneId,
    objectId: object.localId,
    operation: "update",
    label: `Restored ${object.name}`,
    before: object,
    after: next,
  });

  return next;
}

async function listChildObjectsIncludingDeleted(parentObjectId: string) {
  const rows = await studioDb.canvasObjects.where("parentObjectId").equals(parentObjectId).toArray();
  return rows.sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Permanently deletes one object from IndexedDB.
 */
export async function deleteObjectPermanently(objectId: string, includeChildren = true) {
  const object = await getObjectIncludingDeleted(objectId);
  if (!object) return 0;

  const children = includeChildren ? await listChildObjectsIncludingDeleted(objectId) : [];
  const ids = [object.localId, ...children.map((child) => child.localId)];

  await studioDb.canvasObjects.bulkDelete(ids);
  await touchProject(object.projectId);

  return ids.length;
}

/**
 * Soft-deletes many objects in one transaction.
 */
export async function softDeleteObjects(objectIds: string[]) {
  const uniqueIds = Array.from(new Set(objectIds));
  if (!uniqueIds.length) return 0;

  const rows = (await studioDb.canvasObjects.bulkGet(uniqueIds)).filter(
    (object): object is StudioCanvasObject => Boolean(object && !object.isDeleted)
  );
  const timestamp = now();

  await studioDb.transaction("rw", [studioDb.canvasObjects], async () => {
    await Promise.all(
      rows.map((object) =>
        studioDb.canvasObjects.update(object.localId, {
          isDeleted: true,
          updatedAt: timestamp,
        })
      )
    );
  });

  const projectIds = Array.from(new Set(rows.map((object) => object.projectId)));
  await Promise.all(projectIds.map((projectId) => touchProject(projectId)));

  return rows.length;
}

/**
 * Returns a compact object summary for panels and inspectors.
 */
export async function getObjectSummary(objectId: string) {
  const object = await getObject(objectId);
  if (!object) return null;

  const [children, interactions, timelineItems, keyframes] = await Promise.all([
    studioDb.canvasObjects.where("parentObjectId").equals(objectId).count(),
    studioDb.interactions.where("objectId").equals(objectId).count(),
    studioDb.timelineItems.where("objectId").equals(objectId).count(),
    studioDb.keyframes.where("objectId").equals(objectId).count(),
  ]);

  return {
    object,
    counts: {
      children,
      interactions,
      timelineItems,
      keyframes,
    },
  };
}
