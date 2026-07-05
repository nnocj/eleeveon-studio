import { studioDb } from "../db";
import type {
  StudioCanvasObject,
  StudioInteraction,
  StudioInteractionAction,
  StudioInteractionTrigger,
  StudioRuntimeVariable,
  StudioVariable,
} from "../types";
import { addHistory } from "./history";
import { now } from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Runtime
 * =============================================================================
 *
 * Runtime utilities for Studio Engine v2.
 *
 * This file owns:
 * - Reading project and scene runtime variables.
 * - Creating a lightweight runtime state for previews/play mode.
 * - Dispatching interaction triggers such as click, sceneStart, tick and codeRun.
 * - Applying safe local runtime actions to canvas objects and variables.
 * - Running command-style actions that other modules can call.
 *
 * IMPORTANT
 * - This is the local preview/runtime layer, not the editor CRUD layer.
 * - Keep heavy canvas rendering inside renderer.ts.
 * - Keep IDE file/test operations inside ide.ts.
 * - Keep persistent object creation/editing inside objects.ts.
 * - Runtime actions may persist changes when requested, but preview-only state should
 *   stay inside StudioRuntimeState so the editor can reset cleanly.
 * =============================================================================
 */

export interface StudioRuntimeObjectState {
  objectId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  hidden: boolean;
  locked: boolean;
  scaleX: number;
  scaleY: number;
  velocityX: number;
  velocityY: number;
  metadata?: Record<string, unknown>;
}

export interface StudioRuntimeState {
  projectId: string;
  sceneId: string;
  startedAt: number;
  updatedAt: number;
  elapsedMs: number;
  running: boolean;
  paused: boolean;
  variables: Record<string, string | number | boolean>;
  objects: Record<string, StudioRuntimeObjectState>;
  logs: Array<{
    id: string;
    level: "log" | "info" | "warn" | "error";
    message: string;
    createdAt: number;
  }>;
  lastTrigger?: StudioInteractionTrigger | null;
  metadata?: Record<string, unknown>;
}

export interface DispatchRuntimeEventInput {
  projectId: string;
  sceneId: string;
  trigger: StudioInteractionTrigger;
  objectId?: string | null;
  value?: string | number | boolean | null;
  timeMs?: number | null;
  persist?: boolean;
  state?: StudioRuntimeState | null;
}

export interface RunRuntimeActionInput {
  projectId: string;
  sceneId: string;
  interaction: StudioInteraction;
  state: StudioRuntimeState;
  persist?: boolean;
}

export interface TickRuntimeInput {
  state: StudioRuntimeState;
  deltaMs: number;
  persist?: boolean;
}

function runtimeLog(
  state: StudioRuntimeState,
  level: "log" | "info" | "warn" | "error",
  message: string
) {
  state.logs.push({
    id: `runtime_log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    level,
    message,
    createdAt: now(),
  });

  return state;
}

function variableKey(variable: Pick<StudioVariable, "scope" | "sceneId" | "name">) {
  return variable.scope === "scene" && variable.sceneId
    ? `scene:${variable.sceneId}:${variable.name}`
    : `project:${variable.name}`;
}

function runtimeVariableKey(name: string, sceneId?: string | null) {
  return sceneId ? `scene:${sceneId}:${name}` : `project:${name}`;
}

function toVariableValue(value: unknown): string | number | boolean {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value;
  return "";
}

function numberValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

function objectToRuntimeState(object: StudioCanvasObject): StudioRuntimeObjectState {
  return {
    objectId: object.localId,
    x: object.x,
    y: object.y,
    width: object.width,
    height: object.height,
    rotation: object.rotation,
    opacity: object.opacity,
    hidden: Boolean(object.hidden),
    locked: Boolean(object.locked),
    scaleX: object.scaleX ?? 1,
    scaleY: object.scaleY ?? 1,
    velocityX: object.gameData?.velocity?.x ?? 0,
    velocityY: object.gameData?.velocity?.y ?? 0,
    metadata: object.metadata ?? {},
  };
}

function applyObjectPatchToRuntime(
  state: StudioRuntimeState,
  objectId: string,
  patch: Partial<StudioRuntimeObjectState>
) {
  const current = state.objects[objectId];
  if (!current) return state;

  state.objects[objectId] = {
    ...current,
    ...patch,
    objectId,
  };

  state.updatedAt = now();
  return state;
}

async function persistObjectPatch(
  objectId: string,
  patch: Partial<StudioCanvasObject>
) {
  const before = await studioDb.canvasObjects.get(objectId);
  if (!before || before.isDeleted) return null;

  const next: StudioCanvasObject = {
    ...before,
    ...patch,
    updatedAt: now(),
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "run",
    label: `Runtime updated ${next.name}`,
    before,
    after: next,
  });

  return next;
}

async function persistVariableValue(
  projectId: string,
  sceneId: string | null,
  name: string,
  value: string | number | boolean
) {
  const rows = await studioDb.variables.where("projectId").equals(projectId).toArray();
  const existing = rows.find(
    (row) =>
      !row.isDeleted &&
      row.name === name &&
      ((sceneId && row.scope === "scene" && row.sceneId === sceneId) ||
        (!sceneId && row.scope === "project"))
  );

  if (!existing) return null;

  const next: StudioVariable = {
    ...existing,
    value,
    updatedAt: now(),
  };

  await studioDb.variables.put(next);
  await touchProject(projectId);
  return next;
}

/**
 * Creates a preview runtime state from the current local project scene.
 */
export async function createRuntimeState(projectId: string, sceneId: string): Promise<StudioRuntimeState | null> {
  const [project, scene, projectVariables, objects] = await Promise.all([
    studioDb.projects.get(projectId),
    studioDb.scenes.get(sceneId),
    studioDb.variables.where("projectId").equals(projectId).toArray(),
    studioDb.canvasObjects.where("sceneId").equals(sceneId).toArray(),
  ]);

  if (!project || project.isDeleted || !scene || scene.isDeleted) return null;

  const timestamp = now();
  const variables: Record<string, string | number | boolean> = {};

  for (const variable of projectVariables) {
    if (variable.isDeleted) continue;
    if (variable.scope === "scene" && variable.sceneId !== sceneId) continue;
    variables[variableKey(variable)] = variable.value;
  }

  for (const runtimeVariable of project.runtimeVariables ?? []) {
    variables[runtimeVariableKey(runtimeVariable.name)] = runtimeVariable.value;
  }

  for (const runtimeVariable of scene.runtimeVariables ?? []) {
    variables[runtimeVariableKey(runtimeVariable.name, sceneId)] = runtimeVariable.value;
  }

  const objectState: StudioRuntimeState["objects"] = {};
  objects
    .filter((object) => !object.isDeleted)
    .forEach((object) => {
      objectState[object.localId] = objectToRuntimeState(object);
    });

  return {
    projectId,
    sceneId,
    startedAt: timestamp,
    updatedAt: timestamp,
    elapsedMs: 0,
    running: false,
    paused: false,
    variables,
    objects: objectState,
    logs: [],
    lastTrigger: null,
    metadata: {},
  };
}

/**
 * Starts a scene runtime and dispatches sceneStart interactions.
 */
export async function startRuntime(projectId: string, sceneId: string) {
  const state = await createRuntimeState(projectId, sceneId);
  if (!state) return null;

  state.running = true;
  state.paused = false;
  state.startedAt = now();
  state.updatedAt = state.startedAt;

  return dispatchRuntimeEvent({
    projectId,
    sceneId,
    trigger: "sceneStart",
    state,
  });
}

/**
 * Pauses a runtime state without losing preview values.
 */
export function pauseRuntime(state: StudioRuntimeState) {
  return {
    ...state,
    paused: true,
    running: false,
    updatedAt: now(),
  } satisfies StudioRuntimeState;
}

/**
 * Resumes a paused runtime state.
 */
export function resumeRuntime(state: StudioRuntimeState) {
  return {
    ...state,
    paused: false,
    running: true,
    updatedAt: now(),
  } satisfies StudioRuntimeState;
}

/**
 * Stops a runtime state. Create a new runtime state to reset fully.
 */
export function stopRuntime(state: StudioRuntimeState) {
  return {
    ...state,
    paused: false,
    running: false,
    updatedAt: now(),
  } satisfies StudioRuntimeState;
}

/**
 * Lists interactions matching a runtime trigger.
 */
export async function listRuntimeInteractions(input: {
  projectId: string;
  sceneId: string;
  trigger?: StudioInteractionTrigger;
  objectId?: string | null;
}) {
  const rows = await studioDb.interactions.where("sceneId").equals(input.sceneId).toArray();

  return rows
    .filter((interaction) => !interaction.isDeleted)
    .filter((interaction) => interaction.projectId === input.projectId)
    .filter((interaction) => !input.trigger || interaction.trigger === input.trigger)
    .filter((interaction) => {
      if (input.objectId === undefined) return true;
      return (interaction.objectId ?? null) === (input.objectId ?? null);
    })
    .sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0));
}

/**
 * Dispatches one runtime event and applies matching interactions in order.
 */
export async function dispatchRuntimeEvent(input: DispatchRuntimeEventInput) {
  const state =
    input.state ?? (await createRuntimeState(input.projectId, input.sceneId));
  if (!state) return null;

  state.lastTrigger = input.trigger;
  state.updatedAt = now();

  const interactions = await listRuntimeInteractions({
    projectId: input.projectId,
    sceneId: input.sceneId,
    trigger: input.trigger,
    objectId: input.objectId,
  });

  for (const interaction of interactions) {
    await runRuntimeAction({
      projectId: input.projectId,
      sceneId: input.sceneId,
      interaction,
      state,
      persist: input.persist,
    });
  }

  return state;
}

/**
 * Applies one StudioInteraction action to a runtime state.
 */
export async function runRuntimeAction(input: RunRuntimeActionInput) {
  const { interaction, state } = input;
  const targetObjectId = interaction.targetObjectId ?? interaction.objectId ?? null;
  const value = toVariableValue(interaction.value);

  switch (interaction.action) {
    case "showObject": {
      if (!targetObjectId) break;
      applyObjectPatchToRuntime(state, targetObjectId, { hidden: false });
      if (input.persist) await persistObjectPatch(targetObjectId, { hidden: false });
      break;
    }

    case "hideObject": {
      if (!targetObjectId) break;
      applyObjectPatchToRuntime(state, targetObjectId, { hidden: true });
      if (input.persist) await persistObjectPatch(targetObjectId, { hidden: true });
      break;
    }

    case "toggleObject": {
      if (!targetObjectId) break;
      const current = state.objects[targetObjectId];
      if (!current) break;
      const hidden = !current.hidden;
      applyObjectPatchToRuntime(state, targetObjectId, { hidden });
      if (input.persist) await persistObjectPatch(targetObjectId, { hidden });
      break;
    }

    case "moveObject": {
      if (!targetObjectId) break;
      const current = state.objects[targetObjectId];
      if (!current) break;
      const x = current.x + numberValue(interaction.metadata?.x ?? interaction.value ?? 0);
      const y = current.y + numberValue(interaction.metadata?.y ?? 0);
      applyObjectPatchToRuntime(state, targetObjectId, { x, y });
      if (input.persist) await persistObjectPatch(targetObjectId, { x, y });
      break;
    }

    case "rotateObject": {
      if (!targetObjectId) break;
      const current = state.objects[targetObjectId];
      if (!current) break;
      const rotation = current.rotation + numberValue(interaction.value ?? interaction.metadata?.rotation ?? 0);
      applyObjectPatchToRuntime(state, targetObjectId, { rotation });
      if (input.persist) await persistObjectPatch(targetObjectId, { rotation });
      break;
    }

    case "scaleObject": {
      if (!targetObjectId) break;
      const current = state.objects[targetObjectId];
      if (!current) break;
      const scale = numberValue(interaction.value ?? interaction.metadata?.scale ?? 1) || 1;
      applyObjectPatchToRuntime(state, targetObjectId, {
        scaleX: current.scaleX * scale,
        scaleY: current.scaleY * scale,
      });
      if (input.persist) {
        await persistObjectPatch(targetObjectId, {
          scaleX: current.scaleX * scale,
          scaleY: current.scaleY * scale,
        });
      }
      break;
    }

    case "setVariable": {
      if (!interaction.variableName) break;
      const key = runtimeVariableKey(interaction.variableName, interaction.sceneId ?? input.sceneId);
      state.variables[key] = value;
      if (input.persist) {
        await persistVariableValue(input.projectId, interaction.sceneId ?? input.sceneId, interaction.variableName, value);
      }
      break;
    }

    case "incrementVariable": {
      if (!interaction.variableName) break;
      const key = runtimeVariableKey(interaction.variableName, interaction.sceneId ?? input.sceneId);
      const nextValue = numberValue(state.variables[key]) + numberValue(interaction.value ?? 1);
      state.variables[key] = nextValue;
      if (input.persist) {
        await persistVariableValue(input.projectId, interaction.sceneId ?? input.sceneId, interaction.variableName, nextValue);
      }
      break;
    }

    case "decrementVariable": {
      if (!interaction.variableName) break;
      const key = runtimeVariableKey(interaction.variableName, interaction.sceneId ?? input.sceneId);
      const nextValue = numberValue(state.variables[key]) - numberValue(interaction.value ?? 1);
      state.variables[key] = nextValue;
      if (input.persist) {
        await persistVariableValue(input.projectId, interaction.sceneId ?? input.sceneId, interaction.variableName, nextValue);
      }
      break;
    }

    case "goToScene": {
      if (!interaction.targetSceneId) break;
      state.sceneId = interaction.targetSceneId;
      state.elapsedMs = 0;
      runtimeLog(state, "info", `Go to scene ${interaction.targetSceneId}`);
      break;
    }

    case "openUrl": {
      runtimeLog(state, "info", `Open URL: ${interaction.url ?? ""}`);
      break;
    }

    case "runCode":
    case "resetCode":
    case "showConsole":
    case "hideConsole":
    case "calculateSheet":
    case "calculateTable":
    case "updateChart":
    case "playAnimation":
    case "pauseAnimation":
    case "playAudio":
    case "pauseAudio":
    case "submitQuiz":
    case "filterTable":
    case "sortTable":
    case "spawnEntity":
    case "destroyEntity":
    case "setPhysics":
    case "restartScene":
    case "downloadFile":
    case "runCommand": {
      runtimeLog(state, "info", `Queued runtime action: ${interaction.action}`);
      break;
    }

    default: {
      const exhaustiveCheck: never = interaction.action;
      runtimeLog(state, "warn", `Unsupported runtime action: ${String(exhaustiveCheck)}`);
    }
  }

  state.updatedAt = now();
  return state;
}

/**
 * Advances runtime object positions by velocity and dispatches tick interactions.
 */
export async function tickRuntime(input: TickRuntimeInput) {
  const state = input.state;
  if (!state.running || state.paused) return state;

  const deltaSeconds = Math.max(0, input.deltaMs) / 1000;
  state.elapsedMs += input.deltaMs;
  state.updatedAt = now();

  for (const objectState of Object.values(state.objects)) {
    if (!objectState.velocityX && !objectState.velocityY) continue;

    objectState.x += objectState.velocityX * deltaSeconds;
    objectState.y += objectState.velocityY * deltaSeconds;

    if (input.persist) {
      await persistObjectPatch(objectState.objectId, {
        x: objectState.x,
        y: objectState.y,
      });
    }
  }

  await dispatchRuntimeEvent({
    projectId: state.projectId,
    sceneId: state.sceneId,
    trigger: "tick",
    timeMs: state.elapsedMs,
    persist: input.persist,
    state,
  });

  return state;
}

/**
 * Reads one runtime variable by name. Scene variables win when sceneId is supplied.
 */
export function getRuntimeVariable(
  state: StudioRuntimeState,
  name: string,
  sceneId: string | null = state.sceneId
) {
  const sceneKey = runtimeVariableKey(name, sceneId);
  const projectKey = runtimeVariableKey(name);
  return state.variables[sceneKey] ?? state.variables[projectKey] ?? null;
}

/**
 * Sets one runtime variable in preview state.
 */
export function setRuntimeVariable(
  state: StudioRuntimeState,
  name: string,
  value: string | number | boolean,
  sceneId: string | null = state.sceneId
) {
  state.variables[runtimeVariableKey(name, sceneId)] = value;
  state.updatedAt = now();
  return state;
}

/**
 * Converts project/scene runtime variable arrays into StudioVariable-like values.
 */
export function runtimeVariableArrayToMap(
  variables: StudioRuntimeVariable[] = [],
  sceneId?: string | null
) {
  return variables.reduce<Record<string, string | number | boolean>>((acc, variable) => {
    acc[runtimeVariableKey(variable.name, sceneId)] = variable.value;
    return acc;
  }, {});
}

/**
 * Executes a named runtime command. This gives UI buttons and IDE objects a common hook.
 */
export async function runRuntimeCommand(input: {
  projectId: string;
  sceneId: string;
  commandId: string;
  objectId?: string | null;
  state?: StudioRuntimeState | null;
  persist?: boolean;
}) {
  const state = input.state ?? (await createRuntimeState(input.projectId, input.sceneId));
  if (!state) return null;

  const interaction: StudioInteraction = {
    localId: `runtime_command_${Date.now()}`,
    createdAt: now(),
    updatedAt: now(),
    isDeleted: false,
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: "codeRun",
    action: "runCommand",
    commandId: input.commandId,
    metadata: { source: "runtime-command" },
  };

  return runRuntimeAction({
    projectId: input.projectId,
    sceneId: input.sceneId,
    interaction,
    state,
    persist: input.persist,
  });
}

/**
 * Produces a compact serializable snapshot for preview panels and debugging.
 */
export function runtimeSnapshot(state: StudioRuntimeState) {
  return {
    projectId: state.projectId,
    sceneId: state.sceneId,
    running: state.running,
    paused: state.paused,
    elapsedMs: state.elapsedMs,
    objectCount: Object.keys(state.objects).length,
    variableCount: Object.keys(state.variables).length,
    lastTrigger: state.lastTrigger ?? null,
    updatedAt: state.updatedAt,
  };
}

/**
 * Clears runtime-only logs while preserving variables and object state.
 */
export function clearRuntimeLogs(state: StudioRuntimeState) {
  return {
    ...state,
    logs: [],
    updatedAt: now(),
  } satisfies StudioRuntimeState;
}

/**
 * Checks simple object overlap for local game/simulation previews.
 */
export function runtimeObjectsOverlap(
  a: StudioRuntimeObjectState,
  b: StudioRuntimeObjectState
) {
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  );
}

/**
 * Finds runtime collisions for one object against the current scene state.
 */
export function findRuntimeCollisions(state: StudioRuntimeState, objectId: string) {
  const source = state.objects[objectId];
  if (!source) return [];

  return Object.values(state.objects).filter(
    (target) => target.objectId !== objectId && runtimeObjectsOverlap(source, target)
  );
}
