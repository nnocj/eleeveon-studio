import { studioDb } from "../db";
import type { StudioHistoryEntry } from "../types";
import { base, now } from "./helpers";

/**
 * =============================================================================
 * Eleeveon Studio Local History
 * =============================================================================
 *
 * History utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating history entries.
 * - Listing project, scene and object history.
 * - Grouping related operations.
 * - Soft-deleting history entries.
 * - Clearing history for a project.
 *
 * IMPORTANT
 * - This file may import studioDb.
 * - Keep undo/redo application logic outside this file for now.
 * - Undo/redo should later live in a higher-level command system because applying
 *   snapshots requires knowing which table/object type changed.
 * =============================================================================
 */

export interface AddHistoryInput {
  projectId: string;
  sceneId?: string | null;
  objectId?: string | null;
  operation: StudioHistoryEntry["operation"];
  label: string;
  before?: unknown;
  after?: unknown;
  groupId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Adds one history entry.
 *
 * Use this after successful local mutations, not before them.
 */
export async function addHistory(input: AddHistoryInput) {
  const entry: StudioHistoryEntry = {
    ...base("history"),
    projectId: input.projectId,
    sceneId: input.sceneId ?? null,
    objectId: input.objectId ?? null,
    operation: input.operation,
    label: input.label,
    before: input.before,
    after: input.after,
    groupId: input.groupId ?? null,
    metadata: input.metadata ?? {},
  };

  await studioDb.historyEntries.put(entry);
  return entry;
}

/**
 * Adds many history entries in one transaction.
 *
 * Useful for grouped operations like deleting a scene and all related objects.
 */
export async function addHistoryBatch(entries: AddHistoryInput[]) {
  if (!entries.length) return [];

  const rows: StudioHistoryEntry[] = entries.map((entry) => ({
    ...base("history"),
    projectId: entry.projectId,
    sceneId: entry.sceneId ?? null,
    objectId: entry.objectId ?? null,
    operation: entry.operation,
    label: entry.label,
    before: entry.before,
    after: entry.after,
    groupId: entry.groupId ?? null,
    metadata: entry.metadata ?? {},
  }));

  await studioDb.historyEntries.bulkPut(rows);
  return rows;
}

/**
 * Returns recent history for a project.
 */
export async function listProjectHistory(
  projectId: string,
  limit = 100
) {
  const rows = await studioDb.historyEntries
    .where("projectId")
    .equals(projectId)
    .reverse()
    .sortBy("updatedAt");

  return rows
    .filter((entry) => !entry.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, limit);
}

/**
 * Returns recent history for one scene.
 */
export async function listSceneHistory(
  projectId: string,
  sceneId: string,
  limit = 100
) {
  const rows = await listProjectHistory(projectId, Math.max(limit * 3, 100));

  return rows
    .filter((entry) => entry.sceneId === sceneId)
    .slice(0, limit);
}

/**
 * Returns recent history for one canvas object.
 */
export async function listObjectHistory(
  projectId: string,
  objectId: string,
  limit = 100
) {
  const rows = await listProjectHistory(projectId, Math.max(limit * 3, 100));

  return rows
    .filter((entry) => entry.objectId === objectId)
    .slice(0, limit);
}

/**
 * Gets one history entry by local id.
 */
export async function getHistoryEntry(historyId: string) {
  const entry = await studioDb.historyEntries.get(historyId);
  return entry && !entry.isDeleted ? entry : null;
}

/**
 * Gets all active entries in a group.
 */
export async function listHistoryGroup(projectId: string, groupId: string) {
  const rows = await studioDb.historyEntries
    .where("projectId")
    .equals(projectId)
    .toArray();

  return rows
    .filter((entry) => !entry.isDeleted && entry.groupId === groupId)
    .sort((a, b) => a.updatedAt - b.updatedAt);
}

/**
 * Soft-deletes one history entry.
 */
export async function softDeleteHistoryEntry(historyId: string) {
  const entry = await studioDb.historyEntries.get(historyId);
  if (!entry) return null;

  await studioDb.historyEntries.update(historyId, {
    isDeleted: true,
    updatedAt: now(),
  });

  return {
    ...entry,
    isDeleted: true,
    updatedAt: now(),
  };
}

/**
 * Soft-deletes all entries in one group.
 */
export async function softDeleteHistoryGroup(
  projectId: string,
  groupId: string
) {
  const rows = await listHistoryGroup(projectId, groupId);
  const timestamp = now();

  await studioDb.transaction("rw", studioDb.historyEntries, async () => {
    await Promise.all(
      rows.map((entry) =>
        studioDb.historyEntries.update(entry.localId, {
          isDeleted: true,
          updatedAt: timestamp,
        })
      )
    );
  });

  return rows.length;
}

/**
 * Soft-clears history for a project.
 *
 * This keeps rows available for future sync/audit if needed.
 */
export async function clearProjectHistory(projectId: string) {
  const rows = await studioDb.historyEntries
    .where("projectId")
    .equals(projectId)
    .toArray();

  const timestamp = now();

  await studioDb.transaction("rw", studioDb.historyEntries, async () => {
    await Promise.all(
      rows.map((entry) =>
        studioDb.historyEntries.update(entry.localId, {
          isDeleted: true,
          updatedAt: timestamp,
        })
      )
    );
  });

  return rows.length;
}

/**
 * Permanently deletes project history from IndexedDB.
 *
 * Use only for local cleanup/settings actions, not normal undo history.
 */
export async function deleteProjectHistoryPermanently(projectId: string) {
  const rows = await studioDb.historyEntries
    .where("projectId")
    .equals(projectId)
    .toArray();

  await studioDb.transaction("rw", studioDb.historyEntries, async () => {
    await studioDb.historyEntries.bulkDelete(rows.map((entry) => entry.localId));
  });

  return rows.length;
}

/**
 * Creates a reusable group id for multi-step actions.
 */
export function createHistoryGroupId(prefix = "group") {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Builds a compact display label for history panels.
 */
export function historyDisplayLabel(entry: StudioHistoryEntry) {
  const action = entry.operation.charAt(0).toUpperCase() + entry.operation.slice(1);
  return entry.label?.trim() || action;
}
