import { studioDb } from "../db";
import type {
  StudioRuntimeVariable,
  StudioVariable,
} from "../types";
import { addHistory } from "./history";
import { base, now } from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Variables
 * =============================================================================
 *
 * Variable utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating project-scoped and scene-scoped variables.
 * - Listing variables for editor panels, runtime previews, games and simulations.
 * - Updating, incrementing, decrementing and toggling variable values.
 * - Soft-deleting/restoring variables.
 * - Converting persistent variables into runtime variable maps.
 * - Managing lightweight runtimeVariables arrays stored directly on projects/scenes.
 *
 * IMPORTANT
 * - Persistent editor variables live in studioDb.variables.
 * - Lightweight starter/runtime variables may also live on project.runtimeVariables
 *   and scene.runtimeVariables.
 * - runtime.ts should consume these helpers, but this file should not depend on
 *   runtime.ts so the variable layer stays reusable and dependency-light.
 * =============================================================================
 */

export type StudioVariableValue = string | number | boolean;
export type StudioVariableKind = StudioVariable["kind"];
export type StudioVariableScope = StudioVariable["scope"];

export interface CreateVariableInput {
  projectId: string;
  sceneId?: string | null;
  name: string;
  value?: StudioVariableValue;
  kind?: StudioVariableKind;
  scope?: StudioVariableScope;
}

export interface UpdateVariableInput {
  name?: string;
  value?: StudioVariableValue;
  kind?: StudioVariableKind;
  scope?: StudioVariableScope;
  sceneId?: string | null;
}

export interface VariableMapOptions {
  includeScene?: boolean;
  includeProject?: boolean;
  sceneId?: string | null;
}

function normalizeVariableName(name: string) {
  return name
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_]/g, "")
    .replace(/^([0-9])/, "_$1") || "variable";
}

function inferVariableKind(value: StudioVariableValue): StudioVariableKind {
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "text";
}

function coerceVariableValue(
  value: StudioVariableValue,
  kind: StudioVariableKind
): StudioVariableValue {
  if (kind === "number") {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "boolean") return value ? 1 : 0;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  if (kind === "boolean") {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    return ["true", "yes", "1", "on"].includes(value.trim().toLowerCase());
  }

  return String(value);
}

function variableKey(variable: Pick<StudioVariable, "scope" | "sceneId" | "name">) {
  return variable.scope === "scene" && variable.sceneId
    ? `scene:${variable.sceneId}:${variable.name}`
    : `project:${variable.name}`;
}

function runtimeVariableKey(name: string, sceneId?: string | null) {
  return sceneId ? `scene:${sceneId}:${name}` : `project:${name}`;
}

async function assertVariableNameAvailable(input: {
  projectId: string;
  variableId?: string;
  name: string;
  scope: StudioVariableScope;
  sceneId?: string | null;
}) {
  const rows = await studioDb.variables.where("projectId").equals(input.projectId).toArray();
  const normalized = normalizeVariableName(input.name).toLowerCase();

  return !rows.some((row) => {
    if (row.isDeleted) return false;
    if (input.variableId && row.localId === input.variableId) return false;
    if (row.name.toLowerCase() !== normalized) return false;
    if (row.scope !== input.scope) return false;
    if (input.scope === "scene") return (row.sceneId ?? null) === (input.sceneId ?? null);
    return true;
  });
}

/**
 * Creates a persistent StudioVariable.
 */
export async function createVariable(input: CreateVariableInput) {
  const name = normalizeVariableName(input.name);
  const scope: StudioVariableScope = input.scope ?? (input.sceneId ? "scene" : "project");
  const rawValue = input.value ?? (input.kind === "boolean" ? false : input.kind === "number" ? 0 : "");
  const kind = input.kind ?? inferVariableKind(rawValue);
  const value = coerceVariableValue(rawValue, kind);
  const sceneId = scope === "scene" ? input.sceneId ?? null : null;

  const available = await assertVariableNameAvailable({
    projectId: input.projectId,
    name,
    scope,
    sceneId,
  });

  if (!available) {
    throw new Error(`Variable "${name}" already exists in this ${scope} scope.`);
  }

  const variable: StudioVariable = {
    ...base("variable"),
    projectId: input.projectId,
    sceneId,
    name,
    value,
    kind,
    scope,
  };

  await studioDb.variables.put(variable);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId,
    operation: "create",
    label: `Created variable ${name}`,
    after: variable,
  });

  return variable;
}

/**
 * Gets one active variable by local id.
 */
export async function getVariable(variableId: string) {
  const variable = await studioDb.variables.get(variableId);
  return variable && !variable.isDeleted ? variable : null;
}

/**
 * Gets one variable even if soft-deleted.
 */
export async function getVariableIncludingDeleted(variableId: string) {
  return (await studioDb.variables.get(variableId)) ?? null;
}

/**
 * Lists project variables. When sceneId is supplied, scene-scoped variables for
 * that scene are included by default together with project-scoped variables.
 */
export async function listVariables(
  projectId: string,
  options: VariableMapOptions = {}
) {
  const includeProject = options.includeProject ?? true;
  const includeScene = options.includeScene ?? Boolean(options.sceneId);
  const rows = await studioDb.variables.where("projectId").equals(projectId).toArray();

  return rows
    .filter((variable) => !variable.isDeleted)
    .filter((variable) => {
      if (variable.scope === "project") return includeProject;
      if (!includeScene) return false;
      return !options.sceneId || variable.sceneId === options.sceneId;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Lists only scene-scoped variables for one scene.
 */
export async function listSceneVariables(projectId: string, sceneId: string) {
  return listVariables(projectId, {
    sceneId,
    includeProject: false,
    includeScene: true,
  });
}

/**
 * Lists only project-scoped variables.
 */
export async function listProjectVariables(projectId: string) {
  return listVariables(projectId, {
    includeProject: true,
    includeScene: false,
  });
}

/**
 * Finds a variable by name and scope.
 */
export async function findVariable(input: {
  projectId: string;
  name: string;
  scope?: StudioVariableScope;
  sceneId?: string | null;
}) {
  const name = normalizeVariableName(input.name).toLowerCase();
  const scope = input.scope ?? (input.sceneId ? "scene" : "project");
  const rows = await listVariables(input.projectId, {
    sceneId: input.sceneId,
    includeProject: scope === "project",
    includeScene: scope === "scene",
  });

  return (
    rows.find(
      (variable) =>
        variable.name.toLowerCase() === name &&
        variable.scope === scope &&
        (scope === "project" || variable.sceneId === input.sceneId)
    ) ?? null
  );
}

/**
 * Updates one persistent variable.
 */
export async function updateVariable(
  variableId: string,
  updates: UpdateVariableInput
) {
  const before = await getVariable(variableId);
  if (!before) return null;

  const nextName = updates.name ? normalizeVariableName(updates.name) : before.name;
  const nextScope = updates.scope ?? before.scope;
  const nextSceneId = nextScope === "scene" ? updates.sceneId ?? before.sceneId ?? null : null;
  const nextKind = updates.kind ?? before.kind;
  const nextValue =
    updates.value === undefined
      ? coerceVariableValue(before.value, nextKind)
      : coerceVariableValue(updates.value, nextKind);

  const available = await assertVariableNameAvailable({
    projectId: before.projectId,
    variableId,
    name: nextName,
    scope: nextScope,
    sceneId: nextSceneId,
  });

  if (!available) {
    throw new Error(`Variable "${nextName}" already exists in this ${nextScope} scope.`);
  }

  const next: StudioVariable = {
    ...before,
    ...updates,
    name: nextName,
    scope: nextScope,
    sceneId: nextSceneId,
    kind: nextKind,
    value: nextValue,
    updatedAt: now(),
  };

  await studioDb.variables.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId ?? null,
    operation: "update",
    label: `Updated variable ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Sets a variable value by local id.
 */
export async function setVariableValue(
  variableId: string,
  value: StudioVariableValue
) {
  const variable = await getVariable(variableId);
  if (!variable) return null;

  return updateVariable(variableId, {
    value: coerceVariableValue(value, variable.kind),
  });
}

/**
 * Sets a variable value by name, creating it when requested.
 */
export async function setVariableByName(input: {
  projectId: string;
  sceneId?: string | null;
  name: string;
  value: StudioVariableValue;
  kind?: StudioVariableKind;
  scope?: StudioVariableScope;
  createIfMissing?: boolean;
}) {
  const scope = input.scope ?? (input.sceneId ? "scene" : "project");
  const found = await findVariable({
    projectId: input.projectId,
    sceneId: input.sceneId,
    name: input.name,
    scope,
  });

  if (found) return setVariableValue(found.localId, input.value);
  if (!input.createIfMissing) return null;

  return createVariable({
    projectId: input.projectId,
    sceneId: input.sceneId,
    name: input.name,
    value: input.value,
    kind: input.kind,
    scope,
  });
}

/**
 * Increments a numeric variable.
 */
export async function incrementVariable(variableId: string, amount = 1) {
  const variable = await getVariable(variableId);
  if (!variable) return null;

  const current = coerceVariableValue(variable.value, "number") as number;
  return updateVariable(variableId, {
    kind: "number",
    value: current + amount,
  });
}

/**
 * Decrements a numeric variable.
 */
export async function decrementVariable(variableId: string, amount = 1) {
  return incrementVariable(variableId, -amount);
}

/**
 * Toggles a boolean variable.
 */
export async function toggleVariable(variableId: string) {
  const variable = await getVariable(variableId);
  if (!variable) return null;

  const current = coerceVariableValue(variable.value, "boolean") as boolean;
  return updateVariable(variableId, {
    kind: "boolean",
    value: !current,
  });
}

/**
 * Soft-deletes one variable.
 */
export async function softDeleteVariable(variableId: string) {
  const before = await getVariable(variableId);
  if (!before) return null;

  const next: StudioVariable = {
    ...before,
    isDeleted: true,
    updatedAt: now(),
  };

  await studioDb.variables.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId ?? null,
    operation: "delete",
    label: `Deleted variable ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Restores a soft-deleted variable.
 */
export async function restoreVariable(variableId: string) {
  const before = await getVariableIncludingDeleted(variableId);
  if (!before) return null;

  const available = await assertVariableNameAvailable({
    projectId: before.projectId,
    variableId,
    name: before.name,
    scope: before.scope,
    sceneId: before.sceneId,
  });

  if (!available) {
    throw new Error(`Cannot restore "${before.name}" because the name is already in use.`);
  }

  const next: StudioVariable = {
    ...before,
    isDeleted: false,
    updatedAt: now(),
  };

  await studioDb.variables.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId ?? null,
    operation: "update",
    label: `Restored variable ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Permanently deletes one variable from IndexedDB.
 */
export async function deleteVariablePermanently(variableId: string) {
  const variable = await getVariableIncludingDeleted(variableId);
  if (!variable) return false;

  await studioDb.variables.delete(variableId);
  await touchProject(variable.projectId);
  return true;
}

/**
 * Converts persistent variables into a runtime-ready key/value map.
 */
export function variablesToRuntimeMap(variables: StudioVariable[]) {
  return variables.reduce<Record<string, StudioVariableValue>>((acc, variable) => {
    if (!variable.isDeleted) acc[variableKey(variable)] = variable.value;
    return acc;
  }, {});
}

/**
 * Converts lightweight project/scene runtime variables into a runtime-ready map.
 */
export function runtimeVariablesToMap(
  variables: StudioRuntimeVariable[] = [],
  sceneId?: string | null
) {
  return variables.reduce<Record<string, StudioVariableValue>>((acc, variable) => {
    acc[runtimeVariableKey(variable.name, sceneId)] = variable.value;
    return acc;
  }, {});
}

/**
 * Reads a variable from a runtime map. Scene scope wins when sceneId is supplied.
 */
export function readVariableFromMap(
  map: Record<string, StudioVariableValue>,
  name: string,
  sceneId?: string | null
) {
  const normalized = normalizeVariableName(name);
  const sceneKey = sceneId ? runtimeVariableKey(normalized, sceneId) : null;
  const projectKey = runtimeVariableKey(normalized);

  return (sceneKey ? map[sceneKey] : undefined) ?? map[projectKey] ?? null;
}

/**
 * Writes a variable into a runtime map without touching IndexedDB.
 */
export function writeVariableToMap(
  map: Record<string, StudioVariableValue>,
  name: string,
  value: StudioVariableValue,
  sceneId?: string | null
) {
  const key = runtimeVariableKey(normalizeVariableName(name), sceneId);
  return {
    ...map,
    [key]: value,
  };
}

/**
 * Adds or updates one lightweight runtime variable in a project record.
 */
export async function upsertProjectRuntimeVariable(
  projectId: string,
  variable: StudioRuntimeVariable
) {
  const project = await studioDb.projects.get(projectId);
  if (!project || project.isDeleted) return null;

  const name = normalizeVariableName(variable.name);
  const rows = project.runtimeVariables ?? [];
  const nextRows = rows.some((row) => row.name === name)
    ? rows.map((row) => (row.name === name ? { ...variable, name } : row))
    : [...rows, { ...variable, name }];

  const next = {
    ...project,
    runtimeVariables: nextRows,
    updatedAt: now(),
  };

  await studioDb.projects.put(next);
  return next;
}

/**
 * Adds or updates one lightweight runtime variable in a scene record.
 */
export async function upsertSceneRuntimeVariable(
  sceneId: string,
  variable: StudioRuntimeVariable
) {
  const scene = await studioDb.scenes.get(sceneId);
  if (!scene || scene.isDeleted) return null;

  const name = normalizeVariableName(variable.name);
  const rows = scene.runtimeVariables ?? [];
  const nextRows = rows.some((row) => row.name === name)
    ? rows.map((row) => (row.name === name ? { ...variable, name } : row))
    : [...rows, { ...variable, name }];

  const next = {
    ...scene,
    runtimeVariables: nextRows,
    updatedAt: now(),
  };

  await studioDb.scenes.put(next);
  await touchProject(scene.projectId);
  return next;
}

/**
 * Removes one lightweight runtime variable from a project record.
 */
export async function removeProjectRuntimeVariable(projectId: string, name: string) {
  const project = await studioDb.projects.get(projectId);
  if (!project || project.isDeleted) return null;

  const normalized = normalizeVariableName(name);
  const next = {
    ...project,
    runtimeVariables: (project.runtimeVariables ?? []).filter((row) => row.name !== normalized),
    updatedAt: now(),
  };

  await studioDb.projects.put(next);
  return next;
}

/**
 * Removes one lightweight runtime variable from a scene record.
 */
export async function removeSceneRuntimeVariable(sceneId: string, name: string) {
  const scene = await studioDb.scenes.get(sceneId);
  if (!scene || scene.isDeleted) return null;

  const normalized = normalizeVariableName(name);
  const next = {
    ...scene,
    runtimeVariables: (scene.runtimeVariables ?? []).filter((row) => row.name !== normalized),
    updatedAt: now(),
  };

  await studioDb.scenes.put(next);
  await touchProject(scene.projectId);
  return next;
}

/**
 * Produces a compact variable summary for panels and debugging.
 */
export async function getVariableSummary(projectId: string, sceneId?: string | null) {
  const variables = await listVariables(projectId, { sceneId });
  const projectVariables = variables.filter((variable) => variable.scope === "project");
  const sceneVariables = variables.filter((variable) => variable.scope === "scene");

  return {
    total: variables.length,
    project: projectVariables.length,
    scene: sceneVariables.length,
    numbers: variables.filter((variable) => variable.kind === "number").length,
    booleans: variables.filter((variable) => variable.kind === "boolean").length,
    text: variables.filter((variable) => variable.kind === "text").length,
  };
}
