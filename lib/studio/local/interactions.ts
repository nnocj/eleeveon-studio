import { studioDb } from "../db";
import type {
  StudioInteraction,
  StudioInteractionAction,
  StudioInteractionTrigger,
} from "../types";
import { addHistory } from "./history";
import { base, now } from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Interactions
 * =============================================================================
 *
 * Editor-side interaction utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating interaction/action records for objects, scenes and runtime events.
 * - Listing interactions by project, scene, object, trigger and action.
 * - Updating, duplicating and soft-deleting interactions.
 * - Creating common quick actions such as click-to-scene, click-to-url,
 *   code-run, table/sheet calculation, chart refresh and runtime commands.
 *
 * IMPORTANT
 * - This file only manages persistent interaction definitions.
 * - It does not execute interactions. Execution belongs in runtime.ts.
 * - It does not create canvas objects. Object creation belongs in objects.ts.
 * - Keep interactions generic so scenes can act as pages, slides, levels,
 *   stages, shots, dashboards, lessons or sheets depending on project kind.
 * =============================================================================
 */

export interface CreateInteractionInput {
  projectId: string;
  sceneId: string;
  objectId?: string | null;
  trigger: StudioInteractionTrigger;
  action: StudioInteractionAction;
  targetSceneId?: string | null;
  targetObjectId?: string | null;
  variableName?: string | null;
  value?: string | number | boolean | null;
  url?: string | null;
  timeMs?: number | null;
  commandId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface UpdateInteractionInput {
  objectId?: string | null;
  trigger?: StudioInteractionTrigger;
  action?: StudioInteractionAction;
  targetSceneId?: string | null;
  targetObjectId?: string | null;
  variableName?: string | null;
  value?: string | number | boolean | null;
  url?: string | null;
  timeMs?: number | null;
  commandId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface ListInteractionsInput {
  projectId?: string;
  sceneId?: string;
  objectId?: string | null;
  trigger?: StudioInteractionTrigger;
  action?: StudioInteractionAction;
  includeDeleted?: boolean;
}

function interactionLabel(interaction: Pick<StudioInteraction, "trigger" | "action">) {
  return `${interaction.trigger} → ${interaction.action}`;
}

function normalizeUrl(url?: string | null) {
  const value = url?.trim();
  if (!value) return null;
  if (/^(https?:|mailto:|tel:)/i.test(value)) return value;
  return `https://${value}`;
}

/**
 * Creates one persistent interaction definition.
 */
export async function createInteraction(input: CreateInteractionInput) {
  const interaction: StudioInteraction = {
    ...base("interaction"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: input.trigger,
    action: input.action,
    targetSceneId: input.targetSceneId ?? null,
    targetObjectId: input.targetObjectId ?? null,
    variableName: input.variableName ?? null,
    value: input.value ?? null,
    url: normalizeUrl(input.url),
    timeMs: input.timeMs ?? null,
    commandId: input.commandId ?? null,
    metadata: input.metadata ?? {},
  };

  await studioDb.interactions.put(interaction);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    operation: "create",
    label: `Created interaction ${interactionLabel(interaction)}`,
    after: interaction,
  });

  return interaction;
}

/**
 * Gets one active interaction by local id.
 */
export async function getInteraction(interactionId: string) {
  const interaction = await studioDb.interactions.get(interactionId);
  return interaction && !interaction.isDeleted ? interaction : null;
}

/**
 * Gets one interaction even when it has been soft-deleted.
 */
export async function getInteractionIncludingDeleted(interactionId: string) {
  return (await studioDb.interactions.get(interactionId)) ?? null;
}

/**
 * Lists interactions using flexible filters.
 */
export async function listInteractions(input?: string | ListInteractionsInput) {
  const filters: ListInteractionsInput =
    typeof input === "string" ? { sceneId: input } : input ?? {};

  let rows: StudioInteraction[];

  if (filters.sceneId) {
    rows = await studioDb.interactions.where("sceneId").equals(filters.sceneId).toArray();
  } else if (filters.projectId) {
    rows = await studioDb.interactions.where("projectId").equals(filters.projectId).toArray();
  } else if (filters.objectId) {
    rows = await studioDb.interactions.where("objectId").equals(filters.objectId).toArray();
  } else {
    rows = await studioDb.interactions.toArray();
  }

  return rows
    .filter((interaction) => filters.includeDeleted || !interaction.isDeleted)
    .filter((interaction) => !filters.projectId || interaction.projectId === filters.projectId)
    .filter((interaction) => !filters.sceneId || interaction.sceneId === filters.sceneId)
    .filter((interaction) => {
      if (filters.objectId === undefined) return true;
      return (interaction.objectId ?? null) === (filters.objectId ?? null);
    })
    .filter((interaction) => !filters.trigger || interaction.trigger === filters.trigger)
    .filter((interaction) => !filters.action || interaction.action === filters.action)
    .sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0) || a.updatedAt - b.updatedAt);
}

/**
 * Lists interactions attached to one object.
 */
export async function listObjectInteractions(objectId: string) {
  return listInteractions({ objectId });
}

/**
 * Lists scene-level interactions, such as sceneStart, sceneEnd and tick.
 */
export async function listSceneLevelInteractions(sceneId: string) {
  return listInteractions({ sceneId, objectId: null });
}

/**
 * Updates one interaction definition.
 */
export async function updateInteraction(
  interactionId: string,
  updates: UpdateInteractionInput
) {
  const before = await getInteraction(interactionId);
  if (!before) return null;

  const next: StudioInteraction = {
    ...before,
    ...updates,
    url: updates.url !== undefined ? normalizeUrl(updates.url) : before.url ?? null,
    updatedAt: now(),
  };

  await studioDb.interactions.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.objectId ?? null,
    operation: "update",
    label: `Updated interaction ${interactionLabel(next)}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Duplicates an interaction, optionally moving it to another object or scene.
 */
export async function duplicateInteraction(
  interactionId: string,
  overrides: Partial<CreateInteractionInput> = {}
) {
  const source = await getInteraction(interactionId);
  if (!source) return null;

  return createInteraction({
    projectId: overrides.projectId ?? source.projectId,
    sceneId: overrides.sceneId ?? source.sceneId,
    objectId: overrides.objectId ?? source.objectId ?? null,
    trigger: overrides.trigger ?? source.trigger,
    action: overrides.action ?? source.action,
    targetSceneId: overrides.targetSceneId ?? source.targetSceneId ?? null,
    targetObjectId: overrides.targetObjectId ?? source.targetObjectId ?? null,
    variableName: overrides.variableName ?? source.variableName ?? null,
    value: overrides.value ?? source.value ?? null,
    url: overrides.url ?? source.url ?? null,
    timeMs: overrides.timeMs ?? source.timeMs ?? null,
    commandId: overrides.commandId ?? source.commandId ?? null,
    metadata: {
      ...(source.metadata ?? {}),
      ...(overrides.metadata ?? {}),
      duplicatedFromInteractionId: source.localId,
    },
  });
}

/**
 * Soft-deletes one interaction definition.
 */
export async function softDeleteInteraction(interactionId: string) {
  const before = await getInteraction(interactionId);
  if (!before) return null;

  const next: StudioInteraction = {
    ...before,
    isDeleted: true,
    updatedAt: now(),
  };

  await studioDb.interactions.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.objectId ?? null,
    operation: "delete",
    label: `Deleted interaction ${interactionLabel(next)}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Restores one soft-deleted interaction definition.
 */
export async function restoreInteraction(interactionId: string) {
  const before = await getInteractionIncludingDeleted(interactionId);
  if (!before) return null;

  const next: StudioInteraction = {
    ...before,
    isDeleted: false,
    updatedAt: now(),
  };

  await studioDb.interactions.put(next);
  await touchProject(next.projectId);
  return next;
}

/**
 * Permanently deletes one interaction from IndexedDB.
 */
export async function deleteInteractionPermanently(interactionId: string) {
  const before = await getInteractionIncludingDeleted(interactionId);
  if (!before) return false;

  await studioDb.interactions.delete(interactionId);
  await touchProject(before.projectId);
  return true;
}

/**
 * Soft-deletes all interactions attached to one object.
 */
export async function softDeleteObjectInteractions(objectId: string) {
  const rows = await listObjectInteractions(objectId);
  const timestamp = now();

  await studioDb.transaction("rw", studioDb.interactions, async () => {
    await Promise.all(
      rows.map((interaction) =>
        studioDb.interactions.update(interaction.localId, {
          isDeleted: true,
          updatedAt: timestamp,
        })
      )
    );
  });

  return rows.length;
}

/**
 * Creates click/tap navigation from one object to another scene.
 */
export async function createGoToSceneInteraction(input: {
  projectId: string;
  sceneId: string;
  objectId: string;
  targetSceneId: string;
  trigger?: StudioInteractionTrigger;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    trigger: input.trigger ?? "click",
    action: "goToScene",
    targetSceneId: input.targetSceneId,
  });
}

/**
 * Creates click/tap URL opening for links, buttons and hotspots.
 */
export async function createOpenUrlInteraction(input: {
  projectId: string;
  sceneId: string;
  objectId: string;
  url: string;
  trigger?: StudioInteractionTrigger;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    trigger: input.trigger ?? "click",
    action: "openUrl",
    url: input.url,
  });
}

/**
 * Creates a variable-setting interaction.
 */
export async function createSetVariableInteraction(input: {
  projectId: string;
  sceneId: string;
  objectId?: string | null;
  variableName: string;
  value: string | number | boolean;
  trigger?: StudioInteractionTrigger;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: input.trigger ?? "click",
    action: "setVariable",
    variableName: input.variableName,
    value: input.value,
  });
}

/**
 * Creates an increment/decrement score-style interaction.
 */
export async function createVariableDeltaInteraction(input: {
  projectId: string;
  sceneId: string;
  objectId?: string | null;
  variableName: string;
  delta: number;
  trigger?: StudioInteractionTrigger;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: input.trigger ?? "click",
    action: input.delta >= 0 ? "incrementVariable" : "decrementVariable",
    variableName: input.variableName,
    value: Math.abs(input.delta),
  });
}

/**
 * Creates a code-run interaction for IDE/code-lab objects.
 */
export async function createRunCodeInteraction(input: {
  projectId: string;
  sceneId: string;
  objectId: string;
  trigger?: StudioInteractionTrigger;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    trigger: input.trigger ?? "codeRun",
    action: "runCode",
  });
}

/**
 * Creates a timed interaction for animations, cutscenes and simulations.
 */
export async function createTimedInteraction(input: {
  projectId: string;
  sceneId: string;
  action: StudioInteractionAction;
  timeMs: number;
  objectId?: string | null;
  targetObjectId?: string | null;
  value?: string | number | boolean | null;
  metadata?: Record<string, unknown>;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: "time",
    action: input.action,
    timeMs: input.timeMs,
    targetObjectId: input.targetObjectId ?? null,
    value: input.value ?? null,
    metadata: input.metadata ?? {},
  });
}

/**
 * Creates a command interaction that runtime.ts can dispatch by command id.
 */
export async function createCommandInteraction(input: {
  projectId: string;
  sceneId: string;
  commandId: string;
  objectId?: string | null;
  trigger?: StudioInteractionTrigger;
  metadata?: Record<string, unknown>;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: input.trigger ?? "click",
    action: "runCommand",
    commandId: input.commandId,
    metadata: input.metadata ?? {},
  });
}

/**
 * Creates a chart refresh interaction for dashboards/simulations.
 */
export async function createUpdateChartInteraction(input: {
  projectId: string;
  sceneId: string;
  objectId?: string | null;
  chartObjectId: string;
  trigger?: StudioInteractionTrigger;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: input.trigger ?? "click",
    action: "updateChart",
    targetObjectId: input.chartObjectId,
  });
}

/**
 * Creates a spreadsheet/table calculation interaction.
 */
export async function createCalculateDataInteraction(input: {
  projectId: string;
  sceneId: string;
  objectId?: string | null;
  targetObjectId: string;
  kind: "table" | "sheet";
  trigger?: StudioInteractionTrigger;
}) {
  return createInteraction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: input.trigger ?? "click",
    action: input.kind === "table" ? "calculateTable" : "calculateSheet",
    targetObjectId: input.targetObjectId,
  });
}

/**
 * Counts active interactions for project dashboards.
 */
export async function countProjectInteractions(projectId: string) {
  const rows = await studioDb.interactions.where("projectId").equals(projectId).toArray();
  return rows.filter((interaction) => !interaction.isDeleted).length;
}

/**
 * Returns a compact interaction summary for inspector panels.
 */
export function summarizeInteraction(interaction: StudioInteraction) {
  return {
    id: interaction.localId,
    label: interactionLabel(interaction),
    trigger: interaction.trigger,
    action: interaction.action,
    objectId: interaction.objectId ?? null,
    targetSceneId: interaction.targetSceneId ?? null,
    targetObjectId: interaction.targetObjectId ?? null,
    variableName: interaction.variableName ?? null,
    timeMs: interaction.timeMs ?? null,
  };
}
