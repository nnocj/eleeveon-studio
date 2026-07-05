import { studioDb } from "../db";
import type {
  StudioAsset,
  StudioAssetKind,
  StudioCanvasObject,
  StudioObjectKind,
} from "../types";
import { addHistory } from "./history";
import { base, defaultObjectSize, now } from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Assets
 * =============================================================================
 *
 * Asset utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating local assets from data URLs, files and imported content.
 * - Listing, searching and filtering project assets.
 * - Updating asset metadata and IDE/import data.
 * - Duplicating and soft-deleting assets.
 * - Permanently deleting local asset rows.
 * - Creating a canvas object from an asset.
 *
 * IMPORTANT
 * - This file may import studioDb.
 * - Keep actual file picker / compression / upload UI outside this file.
 * - Keep renderer-specific image/video/audio handling outside this file.
 * - Assets are stored locally as dataUrl for now because this is a local-first
 *   IndexedDB engine. A later cloud/storage layer can replace or mirror dataUrl.
 * =============================================================================
 */

export interface CreateAssetInput {
  projectId: string;
  kind: StudioAssetKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
  ideData?: StudioAsset["ideData"];
  importData?: StudioAsset["importData"];
  metadata?: Record<string, unknown>;
}

export interface UpdateAssetInput {
  kind?: StudioAssetKind;
  name?: string;
  mimeType?: string;
  sizeBytes?: number;
  dataUrl?: string;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
  ideData?: StudioAsset["ideData"];
  importData?: StudioAsset["importData"];
  metadata?: Record<string, unknown>;
}

export interface ListAssetsOptions {
  kind?: StudioAssetKind;
  mimeType?: string;
  includeDeleted?: boolean;
}

export interface CreateObjectFromAssetInput {
  projectId: string;
  sceneId: string;
  assetId: string;
  artboardId?: string | null;
  layerId?: string | null;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  zIndex?: number;
  name?: string;
}

export interface AssetFileLike {
  name: string;
  type: string;
  size: number;
}

function guessAssetKindFromMimeType(mimeType: string): StudioAssetKind {
  if (mimeType.startsWith("image/svg")) return "svg";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("audio/")) return "audio";
  if (mimeType.includes("pdf")) return "pdf";
  if (mimeType.includes("word") || mimeType.includes("officedocument.wordprocessingml")) return "docx";
  if (mimeType.includes("excel") || mimeType.includes("spreadsheetml")) return "xlsx";
  if (mimeType.includes("powerpoint") || mimeType.includes("presentationml")) return "pptx";
  if (mimeType.includes("csv")) return "csv";
  if (mimeType.includes("json")) return "json";
  if (mimeType.includes("html")) return "html";
  if (mimeType.includes("font") || mimeType.includes("woff") || mimeType.includes("ttf")) return "font";
  return "other";
}

function objectKindForAsset(asset: StudioAsset): StudioObjectKind {
  switch (asset.kind) {
    case "image":
    case "svg":
    case "icon":
      return "image";
    case "video":
      return "video";
    case "audio":
      return "audio";
    case "ide":
    case "codePackage":
      return "ide";
    case "csv":
    case "xlsx":
    case "spreadsheet":
      return "spreadsheet";
    case "pdf":
    case "docx":
    case "document":
      return "richText";
    case "html":
      return "embed";
    case "model3d":
      return "model3d";
    default:
      return "image";
  }
}

function sanitizeAssetName(name: string, fallback = "Untitled Asset") {
  const trimmed = name.trim();
  return trimmed || fallback;
}

/**
 * Creates one local asset.
 */
export async function createAsset(input: CreateAssetInput) {
  const timestamp = now();

  const asset: StudioAsset = {
    ...base("asset"),
    projectId: input.projectId,
    kind: input.kind,
    name: sanitizeAssetName(input.name),
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    dataUrl: input.dataUrl,
    durationMs: input.durationMs ?? null,
    width: input.width ?? null,
    height: input.height ?? null,
    ideData: input.ideData ?? null,
    importData: input.importData ?? null,
    metadata: input.metadata ?? {},
    updatedAt: timestamp,
  };

  await studioDb.assets.put(asset);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    operation: "create",
    label: `Added asset ${asset.name}`,
    after: asset,
  });

  return asset;
}

/**
 * Creates many assets in one local transaction.
 */
export async function createAssets(inputs: CreateAssetInput[]) {
  if (!inputs.length) return [];

  const timestamp = now();

  const assets: StudioAsset[] = inputs.map((input) => ({
    ...base("asset"),
    projectId: input.projectId,
    kind: input.kind,
    name: sanitizeAssetName(input.name),
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    dataUrl: input.dataUrl,
    durationMs: input.durationMs ?? null,
    width: input.width ?? null,
    height: input.height ?? null,
    ideData: input.ideData ?? null,
    importData: input.importData ?? null,
    metadata: input.metadata ?? {},
    updatedAt: timestamp,
  }));

  await studioDb.assets.bulkPut(assets);

  const projectIds = Array.from(new Set(assets.map((asset) => asset.projectId)));
  await Promise.all(projectIds.map((projectId) => touchProject(projectId)));

  await Promise.all(
    assets.map((asset) =>
      addHistory({
        projectId: asset.projectId,
        operation: "create",
        label: `Added asset ${asset.name}`,
        after: asset,
      })
    )
  );

  return assets;
}

/**
 * Convenience helper when a UI already converted a file/blob to dataUrl.
 */
export async function createAssetFromDataUrl(input: {
  projectId: string;
  file: AssetFileLike;
  dataUrl: string;
  kind?: StudioAssetKind;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  metadata?: Record<string, unknown>;
}) {
  return createAsset({
    projectId: input.projectId,
    kind: input.kind ?? guessAssetKindFromMimeType(input.file.type),
    name: input.file.name,
    mimeType: input.file.type || "application/octet-stream",
    sizeBytes: input.file.size,
    dataUrl: input.dataUrl,
    width: input.width ?? null,
    height: input.height ?? null,
    durationMs: input.durationMs ?? null,
    metadata: input.metadata ?? {},
  });
}

/**
 * Gets one active asset.
 */
export async function getAsset(assetId: string) {
  const asset = await studioDb.assets.get(assetId);
  return asset && !asset.isDeleted ? asset : null;
}

/**
 * Gets one asset even if it has been soft-deleted.
 */
export async function getAssetIncludingDeleted(assetId: string) {
  return (await studioDb.assets.get(assetId)) ?? null;
}

/**
 * Lists project assets.
 */
export async function listAssets(projectId: string, options: ListAssetsOptions = {}) {
  let rows = options.kind
    ? await studioDb.assets.where("[projectId+kind]").equals([projectId, options.kind]).toArray()
    : await studioDb.assets.where("projectId").equals(projectId).toArray();

  if (options.mimeType) {
    rows = rows.filter((asset) => asset.mimeType === options.mimeType);
  }

  return rows
    .filter((asset) => options.includeDeleted || !asset.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Lists only soft-deleted assets.
 */
export async function listDeletedAssets(projectId: string) {
  const rows = await studioDb.assets.where("projectId").equals(projectId).toArray();

  return rows
    .filter((asset) => asset.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Searches project assets by name, kind, mime type or metadata text.
 */
export async function searchAssets(projectId: string, query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return listAssets(projectId);

  const rows = await listAssets(projectId);

  return rows.filter((asset) => {
    const metadataText = JSON.stringify(asset.metadata ?? {}).toLowerCase();

    return (
      asset.name.toLowerCase().includes(normalized) ||
      asset.kind.toLowerCase().includes(normalized) ||
      asset.mimeType.toLowerCase().includes(normalized) ||
      metadataText.includes(normalized)
    );
  });
}

/**
 * Updates one asset.
 */
export async function updateAsset(assetId: string, updates: UpdateAssetInput) {
  const before = await getAsset(assetId);
  if (!before) return null;

  const timestamp = now();

  const next: StudioAsset = {
    ...before,
    ...updates,
    name: updates.name !== undefined ? sanitizeAssetName(updates.name, before.name) : before.name,
    metadata:
      updates.metadata !== undefined
        ? {
            ...(before.metadata ?? {}),
            ...updates.metadata,
          }
        : before.metadata,
    updatedAt: timestamp,
  };

  await studioDb.assets.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    operation: "update",
    label: `Updated asset ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Replaces the asset binary/dataUrl while preserving identity.
 */
export async function replaceAssetData(
  assetId: string,
  input: {
    dataUrl: string;
    mimeType?: string;
    sizeBytes?: number;
    width?: number | null;
    height?: number | null;
    durationMs?: number | null;
  }
) {
  return updateAsset(assetId, {
    dataUrl: input.dataUrl,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    width: input.width,
    height: input.height,
    durationMs: input.durationMs,
  });
}

/**
 * Duplicates one asset.
 */
export async function duplicateAsset(assetId: string, name?: string) {
  const source = await getAsset(assetId);
  if (!source) return null;

  const asset: StudioAsset = {
    ...source,
    ...base("asset"),
    name: sanitizeAssetName(name ?? `${source.name} Copy`),
    isDeleted: false,
    metadata: {
      ...(source.metadata ?? {}),
      sourceAssetId: source.localId,
    },
  };

  await studioDb.assets.put(asset);
  await touchProject(asset.projectId);

  await addHistory({
    projectId: asset.projectId,
    operation: "duplicate",
    label: `Duplicated asset ${source.name}`,
    before: source,
    after: asset,
    metadata: { sourceAssetId: source.localId },
  });

  return asset;
}

/**
 * Soft-deletes one asset.
 *
 * Existing canvas objects keep their assetId so restore remains possible.
 */
export async function softDeleteAsset(assetId: string) {
  const before = await getAsset(assetId);
  if (!before) return null;

  const timestamp = now();
  const next: StudioAsset = {
    ...before,
    isDeleted: true,
    updatedAt: timestamp,
  };

  await studioDb.assets.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    operation: "delete",
    label: `Deleted asset ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Restores a soft-deleted asset.
 */
export async function restoreAsset(assetId: string) {
  const before = await getAssetIncludingDeleted(assetId);
  if (!before) return null;

  const timestamp = now();
  const next: StudioAsset = {
    ...before,
    isDeleted: false,
    updatedAt: timestamp,
  };

  await studioDb.assets.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    operation: "update",
    label: `Restored asset ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Permanently deletes one asset row from IndexedDB.
 */
export async function deleteAssetPermanently(assetId: string) {
  const asset = await getAssetIncludingDeleted(assetId);
  if (!asset) return false;

  await studioDb.assets.delete(assetId);
  await touchProject(asset.projectId);

  return true;
}

/**
 * Counts active canvas objects that reference an asset.
 */
export async function countAssetUsages(assetId: string) {
  const rows = await studioDb.canvasObjects.where("assetId").equals(assetId).toArray();
  return rows.filter((object) => !object.isDeleted).length;
}

/**
 * Lists active canvas objects that reference an asset.
 */
export async function listAssetUsages(assetId: string) {
  const rows = await studioDb.canvasObjects.where("assetId").equals(assetId).toArray();

  return rows
    .filter((object) => !object.isDeleted)
    .sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * Creates a canvas object from an asset.
 */
export async function createObjectFromAsset(input: CreateObjectFromAssetInput) {
  const asset = await getAsset(input.assetId);
  if (!asset) return null;

  const kind = objectKindForAsset(asset);
  const size = defaultObjectSize(kind);

  const width = input.width ?? asset.width ?? size.width;
  const height = input.height ?? asset.height ?? size.height;

  const object: StudioCanvasObject = {
    ...base("object"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    layerId: input.layerId ?? null,
    masterId: null,
    componentId: null,
    componentInstanceId: null,
    kind,
    name: sanitizeAssetName(input.name ?? asset.name, "Asset Object"),
    x: input.x ?? 80,
    y: input.y ?? 80,
    width,
    height,
    rotation: 0,
    opacity: 1,
    zIndex: input.zIndex ?? now(),
    scaleX: 1,
    scaleY: 1,
    locked: false,
    hidden: false,
    visibility: "default",
    text: null,
    richText: null,
    styleId: null,
    fill: kind === "image" || kind === "video" || kind === "audio" ? null : "#ffffff",
    stroke: null,
    strokeWidth: 0,
    fontSize: 16,
    fontFamily: "Inter",
    fontWeight: "400",
    assetId: asset.localId,
    radius: 0,
    borderRadius: 0,
    parentObjectId: null,
    metadata: {
      sourceAssetKind: asset.kind,
      sourceMimeType: asset.mimeType,
    },
    style: {},
  };

  await studioDb.canvasObjects.put(object);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: object.localId,
    operation: "create",
    label: `Placed asset ${asset.name}`,
    after: object,
    metadata: { assetId: asset.localId },
  });

  return object;
}

/**
 * Updates metadata only, merging with existing metadata.
 */
export async function updateAssetMetadata(
  assetId: string,
  metadata: Record<string, unknown>
) {
  const asset = await getAsset(assetId);
  if (!asset) return null;

  return updateAsset(assetId, {
    metadata: {
      ...(asset.metadata ?? {}),
      ...metadata,
    },
  });
}

/**
 * Returns a compact asset library summary.
 */
export async function getAssetSummary(projectId: string) {
  const rows = await listAssets(projectId);

  const byKind = rows.reduce<Record<string, number>>((acc, asset) => {
    acc[asset.kind] = (acc[asset.kind] ?? 0) + 1;
    return acc;
  }, {});

  const totalSizeBytes = rows.reduce((total, asset) => total + (asset.sizeBytes || 0), 0);

  return {
    total: rows.length,
    totalSizeBytes,
    byKind,
    latest: rows.slice(0, 10),
  };
}

/**
 * Exposes MIME guessing for import/upload modules.
 */
export function assetKindFromMimeType(mimeType: string) {
  return guessAssetKindFromMimeType(mimeType);
}
