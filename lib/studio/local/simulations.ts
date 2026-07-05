import { studioDb } from "../db";
import type {
  StudioCanvasObject,
  StudioChartData,
  StudioInteraction,
  StudioRuntimeVariable,
  StudioTableCell,
  StudioTableData,
} from "../types";
import { addHistory } from "./history";
import { cellRef, now } from "./helpers";
import { touchProject } from "./projects";
import {
  createRuntimeState,
  dispatchRuntimeEvent,
  getRuntimeVariable,
  runtimeObjectsOverlap,
  setRuntimeVariable,
  tickRuntime,
  type StudioRuntimeObjectState,
  type StudioRuntimeState,
} from "./runtime";

/**
 * =============================================================================
 * Eleeveon Studio Local Simulations
 * =============================================================================
 *
 * Simulation utilities for Studio Engine v2.
 *
 * This file owns the specialized simulation layer above runtime.ts:
 * - Creating and reading simulation scenarios.
 * - Managing simulation variables stored on projects/scenes/objects.
 * - Stepping, ticking, pausing and resetting simulation previews.
 * - Reading sensors/controllers from canvas objects.
 * - Running simple local simulation rules without requiring a server.
 * - Logging simulation data into runtime state and optional table/chart objects.
 * - Refreshing chart/table objects from simulation values.
 *
 * IMPORTANT
 * - Keep generic preview event dispatch inside runtime.ts.
 * - Keep visual rendering inside renderer.ts.
 * - Keep advanced physics engines optional. This file provides safe local basics.
 * - Simulation metadata intentionally lives mostly in object.metadata/gameData so
 *   science, business, process, engineering and classroom simulations can evolve
 *   without changing the IndexedDB schema every time.
 * =============================================================================
 */

export type SimulationStatus = "idle" | "running" | "paused" | "completed";
export type SimulationVariableValue = string | number | boolean;

export interface SimulationVariableDefinition {
  name: string;
  label?: string;
  kind: "number" | "text" | "boolean";
  initialValue: SimulationVariableValue;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  description?: string;
}

export interface SimulationRule {
  id: string;
  label: string;
  enabled?: boolean;
  targetVariable?: string | null;
  sourceVariable?: string | null;
  operation:
    | "set"
    | "add"
    | "subtract"
    | "multiply"
    | "divide"
    | "clamp"
    | "copy"
    | "toggle"
    | "moveObject"
    | "accelerateObject"
    | "log";
  value?: SimulationVariableValue | null;
  objectId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface SimulationScenario {
  id: string;
  name: string;
  description?: string | null;
  variables?: SimulationVariableDefinition[];
  rules?: SimulationRule[];
  durationMs?: number;
  tickMs?: number;
  metadata?: Record<string, unknown>;
}

export interface SimulationLogRow {
  timeMs: number;
  values: Record<string, SimulationVariableValue>;
}

export interface SimulationState extends StudioRuntimeState {
  simulation: {
    status: SimulationStatus;
    scenarioId?: string | null;
    durationMs: number;
    tickMs: number;
    stepIndex: number;
    logs: SimulationLogRow[];
    variables: Record<string, SimulationVariableDefinition>;
  };
}

export interface CreateSimulationScenarioInput {
  projectId: string;
  sceneId?: string | null;
  name: string;
  description?: string | null;
  variables?: SimulationVariableDefinition[];
  rules?: SimulationRule[];
  durationMs?: number;
  tickMs?: number;
  metadata?: Record<string, unknown>;
}

export interface StepSimulationInput {
  state: SimulationState;
  deltaMs?: number;
  persist?: boolean;
}

function simulationKey(sceneId?: string | null) {
  return sceneId ? `simulations:${sceneId}` : "simulations:project";
}

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function clamp(value: number, min?: number, max?: number) {
  let next = value;
  if (typeof min === "number") next = Math.max(min, next);
  if (typeof max === "number") next = Math.min(max, next);
  return next;
}

function normalizeScenario(input: CreateSimulationScenarioInput): SimulationScenario {
  return {
    id: `scenario_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: input.name.trim() || "Untitled Simulation",
    description: input.description ?? null,
    variables: input.variables ?? [],
    rules: input.rules ?? [],
    durationMs: input.durationMs ?? 20_000,
    tickMs: input.tickMs ?? 100,
    metadata: input.metadata ?? {},
  };
}

function readScenariosFromSettings(settings: Record<string, unknown> | undefined, key: string) {
  const value = settings?.[key];
  return Array.isArray(value) ? (value as SimulationScenario[]) : [];
}

function writeScenarioList(
  settings: Record<string, unknown> | undefined,
  key: string,
  scenarios: SimulationScenario[]
) {
  return {
    ...(settings ?? {}),
    [key]: scenarios,
  };
}

function getScenarioRules(state: SimulationState) {
  const scenarios = (state.metadata?.simulationScenarios ?? []) as SimulationScenario[];
  const scenario = scenarios.find((item) => item.id === state.simulation.scenarioId);
  return scenario?.rules ?? [];
}

function stateVariableKey(name: string, sceneId?: string | null) {
  return sceneId ? `scene:${sceneId}:${name}` : `project:${name}`;
}

function getSimulationValue(state: SimulationState, name: string): SimulationVariableValue {
  return (
    getRuntimeVariable(state, name, state.sceneId) ??
    getRuntimeVariable(state, name, null) ??
    state.simulation.variables[name]?.initialValue ??
    0
  ) as SimulationVariableValue;
}

function setSimulationValue(
  state: SimulationState,
  name: string,
  value: SimulationVariableValue,
  sceneScoped = true
) {
  const definition = state.simulation.variables[name];
  let nextValue = value;

  if (definition?.kind === "number") {
    nextValue = clamp(asNumber(value), definition.min, definition.max);
  }

  setRuntimeVariable(state, name, nextValue, sceneScoped ? state.sceneId : null);
  return nextValue;
}

function cloneRuntimeAsSimulation(
  runtime: StudioRuntimeState,
  scenario: SimulationScenario | null
): SimulationState {
  const variableMap = Object.fromEntries(
    (scenario?.variables ?? []).map((variable) => [variable.name, variable])
  );

  const state = runtime as SimulationState;
  state.simulation = {
    status: "idle",
    scenarioId: scenario?.id ?? null,
    durationMs: scenario?.durationMs ?? 20_000,
    tickMs: scenario?.tickMs ?? 100,
    stepIndex: 0,
    logs: [],
    variables: variableMap,
  };

  state.metadata = {
    ...(state.metadata ?? {}),
    simulationScenarios: scenario ? [scenario] : [],
  };

  for (const variable of scenario?.variables ?? []) {
    setSimulationValue(state, variable.name, variable.initialValue);
  }

  return state;
}

function objectSimulationRole(object: StudioCanvasObject | StudioRuntimeObjectState) {
  const metadata = object.metadata ?? {};
  return String(metadata.simulationRole ?? metadata.role ?? "");
}

async function persistCanvasObjectPatch(
  objectId: string,
  patch: Partial<StudioCanvasObject>,
  label = "Simulation updated object"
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
    label,
    before,
    after: next,
  });

  return next;
}

/**
 * Creates a simulation scenario on project or scene settings.
 */
export async function createSimulationScenario(input: CreateSimulationScenarioInput) {
  const scenario = normalizeScenario(input);
  const key = simulationKey(input.sceneId);

  if (input.sceneId) {
    const scene = await studioDb.scenes.get(input.sceneId);
    if (!scene || scene.isDeleted) return null;

    const scenarios = readScenariosFromSettings(scene.settings, key);
    const next = {
      ...scene,
      settings: writeScenarioList(scene.settings, key, [...scenarios, scenario]),
      updatedAt: now(),
    };

    await studioDb.scenes.put(next);
    await touchProject(scene.projectId);

    await addHistory({
      projectId: scene.projectId,
      sceneId: scene.localId,
      operation: "create",
      label: `Created simulation scenario ${scenario.name}`,
      after: scenario,
    });

    return scenario;
  }

  const project = await studioDb.projects.get(input.projectId);
  if (!project || project.isDeleted) return null;

  const scenarios = readScenariosFromSettings(project.settings, key);
  const next = {
    ...project,
    settings: writeScenarioList(project.settings, key, [...scenarios, scenario]),
    updatedAt: now(),
  };

  await studioDb.projects.put(next);

  await addHistory({
    projectId: project.localId,
    operation: "create",
    label: `Created simulation scenario ${scenario.name}`,
    after: scenario,
  });

  return scenario;
}

/**
 * Lists simulation scenarios, combining project-level and scene-level scenarios.
 */
export async function listSimulationScenarios(projectId: string, sceneId?: string | null) {
  const [project, scene] = await Promise.all([
    studioDb.projects.get(projectId),
    sceneId ? studioDb.scenes.get(sceneId) : Promise.resolve(null),
  ]);

  if (!project || project.isDeleted) return [];

  const projectScenarios = readScenariosFromSettings(project.settings, simulationKey(null));
  const sceneScenarios = scene && !scene.isDeleted
    ? readScenariosFromSettings(scene.settings, simulationKey(scene.localId))
    : [];

  return [...projectScenarios, ...sceneScenarios];
}

/**
 * Creates a simulation preview state from runtime state and optional scenario.
 */
export async function createSimulationState(input: {
  projectId: string;
  sceneId: string;
  scenarioId?: string | null;
}) {
  const runtime = await createRuntimeState(input.projectId, input.sceneId);
  if (!runtime) return null;

  const scenarios = await listSimulationScenarios(input.projectId, input.sceneId);
  const scenario =
    scenarios.find((item) => item.id === input.scenarioId) ?? scenarios[0] ?? null;

  const state = cloneRuntimeAsSimulation(runtime, scenario);
  state.metadata = {
    ...(state.metadata ?? {}),
    simulationScenarios: scenarios,
  };

  return state;
}

/**
 * Starts a simulation and dispatches sceneStart interactions.
 */
export async function startSimulation(input: {
  projectId: string;
  sceneId: string;
  scenarioId?: string | null;
}) {
  const state = await createSimulationState(input);
  if (!state) return null;

  state.running = true;
  state.paused = false;
  state.simulation.status = "running";
  state.startedAt = now();
  state.updatedAt = state.startedAt;

  await dispatchRuntimeEvent({
    projectId: input.projectId,
    sceneId: input.sceneId,
    trigger: "sceneStart",
    state,
  });

  return state;
}

/**
 * Pauses a simulation preview state.
 */
export function pauseSimulation(state: SimulationState) {
  state.running = false;
  state.paused = true;
  state.simulation.status = "paused";
  state.updatedAt = now();
  return state;
}

/**
 * Resumes a paused simulation preview state.
 */
export function resumeSimulation(state: SimulationState) {
  state.running = true;
  state.paused = false;
  state.simulation.status = "running";
  state.updatedAt = now();
  return state;
}

/**
 * Resets a simulation to scenario initial variables while preserving object list.
 */
export function resetSimulation(state: SimulationState) {
  state.elapsedMs = 0;
  state.running = false;
  state.paused = false;
  state.simulation.status = "idle";
  state.simulation.stepIndex = 0;
  state.simulation.logs = [];

  for (const variable of Object.values(state.simulation.variables)) {
    setSimulationValue(state, variable.name, variable.initialValue);
  }

  state.updatedAt = now();
  return state;
}

function applySimulationRule(state: SimulationState, rule: SimulationRule) {
  if (rule.enabled === false) return state;

  const target = rule.targetVariable ?? null;
  const source = rule.sourceVariable ?? null;
  const sourceValue = source ? getSimulationValue(state, source) : rule.value ?? 0;
  const targetValue = target ? getSimulationValue(state, target) : 0;

  switch (rule.operation) {
    case "set":
      if (target) setSimulationValue(state, target, sourceValue as SimulationVariableValue);
      break;
    case "copy":
      if (target && source) setSimulationValue(state, target, sourceValue as SimulationVariableValue);
      break;
    case "add":
      if (target) setSimulationValue(state, target, asNumber(targetValue) + asNumber(sourceValue));
      break;
    case "subtract":
      if (target) setSimulationValue(state, target, asNumber(targetValue) - asNumber(sourceValue));
      break;
    case "multiply":
      if (target) setSimulationValue(state, target, asNumber(targetValue) * asNumber(sourceValue));
      break;
    case "divide":
      if (target) {
        const divisor = asNumber(sourceValue);
        setSimulationValue(state, target, divisor === 0 ? 0 : asNumber(targetValue) / divisor);
      }
      break;
    case "clamp":
      if (target) {
        const definition = state.simulation.variables[target];
        setSimulationValue(state, target, clamp(asNumber(targetValue), definition?.min, definition?.max));
      }
      break;
    case "toggle":
      if (target) setSimulationValue(state, target, !Boolean(targetValue));
      break;
    case "moveObject": {
      if (!rule.objectId || !state.objects[rule.objectId]) break;
      const object = state.objects[rule.objectId];
      object.x += asNumber(rule.metadata?.x ?? rule.value ?? 0);
      object.y += asNumber(rule.metadata?.y ?? 0);
      break;
    }
    case "accelerateObject": {
      if (!rule.objectId || !state.objects[rule.objectId]) break;
      const object = state.objects[rule.objectId];
      object.velocityX += asNumber(rule.metadata?.x ?? rule.value ?? 0);
      object.velocityY += asNumber(rule.metadata?.y ?? 0);
      break;
    }
    case "log":
      logSimulationValues(state);
      break;
    default: {
      const exhaustiveCheck: never = rule.operation;
      state.logs.push({
        id: `simulation_warn_${Date.now()}`,
        level: "warn",
        message: `Unsupported simulation rule: ${String(exhaustiveCheck)}`,
        createdAt: now(),
      });
    }
  }

  return state;
}

/**
 * Logs the current simulation variable values into state.simulation.logs.
 */
export function logSimulationValues(state: SimulationState) {
  const values: Record<string, SimulationVariableValue> = {};

  for (const name of Object.keys(state.simulation.variables)) {
    values[name] = getSimulationValue(state, name);
  }

  state.simulation.logs.push({
    timeMs: state.elapsedMs,
    values,
  });

  return state;
}

/**
 * Advances simulation by one step.
 */
export async function stepSimulation(input: StepSimulationInput) {
  const state = input.state;
  const deltaMs = input.deltaMs ?? state.simulation.tickMs;

  if (state.simulation.status === "completed") return state;

  state.running = true;
  state.paused = false;
  state.simulation.status = "running";

  for (const rule of getScenarioRules(state)) {
    applySimulationRule(state, rule);
  }

  await tickRuntime({
    state,
    deltaMs,
    persist: input.persist,
  });

  state.simulation.stepIndex += 1;
  logSimulationValues(state);

  if (state.elapsedMs >= state.simulation.durationMs) {
    state.running = false;
    state.paused = false;
    state.simulation.status = "completed";
  }

  state.updatedAt = now();
  return state;
}

/**
 * Runs a simulation for a fixed number of local steps.
 */
export async function runSimulationSteps(input: {
  state: SimulationState;
  steps: number;
  deltaMs?: number;
  persist?: boolean;
}) {
  const count = Math.max(0, Math.floor(input.steps));
  let state = input.state;

  for (let index = 0; index < count; index += 1) {
    state = await stepSimulation({
      state,
      deltaMs: input.deltaMs,
      persist: input.persist,
    });

    if (state.simulation.status === "completed") break;
  }

  return state;
}

/**
 * Lists sensor-like objects for a scene.
 */
export async function listSimulationSensors(projectId: string, sceneId: string) {
  const objects = await studioDb.canvasObjects.where("sceneId").equals(sceneId).toArray();

  return objects
    .filter((object) => !object.isDeleted && object.projectId === projectId)
    .filter(
      (object) =>
        object.kind === "sensor" ||
        objectSimulationRole(object) === "sensor" ||
        Boolean(object.metadata?.sensor)
    );
}

/**
 * Lists controller-like objects for a scene.
 */
export async function listSimulationControllers(projectId: string, sceneId: string) {
  const objects = await studioDb.canvasObjects.where("sceneId").equals(sceneId).toArray();

  return objects
    .filter((object) => !object.isDeleted && object.projectId === projectId)
    .filter(
      (object) =>
        object.kind === "controller" ||
        objectSimulationRole(object) === "controller" ||
        Boolean(object.metadata?.controller)
    );
}

/**
 * Reads simple sensor values from runtime object overlaps and positions.
 */
export function readSimulationSensors(state: SimulationState) {
  return Object.values(state.objects)
    .filter((object) => objectSimulationRole(object) === "sensor")
    .map((sensor) => {
      const collisions = Object.values(state.objects).filter(
        (target) => target.objectId !== sensor.objectId && runtimeObjectsOverlap(sensor, target)
      );

      return {
        objectId: sensor.objectId,
        x: sensor.x,
        y: sensor.y,
        active: collisions.length > 0,
        collisions: collisions.map((target) => target.objectId),
      };
    });
}

/**
 * Writes simulation logs into a StudioTableData object.
 */
export function simulationLogsToTableData(
  logs: SimulationLogRow[],
  variableNames: string[]
): StudioTableData {
  const columns = ["timeMs", ...variableNames].map((label, index) => ({
    id: `sim_col_${index}`,
    label,
    width: index === 0 ? 120 : 140,
    dataType: index === 0 ? ("number" as const) : undefined,
  }));

  const rows = logs.map((_, index) => ({
    id: `sim_row_${index}`,
    isHeader: false,
  }));

  const cells: StudioTableCell[] = [];

  logs.forEach((row, rowIndex) => {
    const values = [row.timeMs, ...variableNames.map((name) => row.values[name] ?? null)];

    values.forEach((value, columnIndex) => {
      cells.push({
        id: `sim_cell_${rowIndex}_${columnIndex}`,
        rowIndex,
        columnIndex,
        address: cellRef(rowIndex, columnIndex),
        value: value as string | number | boolean | null,
        rawValue: value as string | number | boolean | null,
        calculatedValue: value as string | number | boolean | null,
        valueKind: typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : value ? "text" : "empty",
      });
    });
  });

  return {
    rows,
    columns,
    cells,
    caption: "Simulation log",
    showHeader: true,
    showGrid: true,
  };
}

/**
 * Persists current simulation logs into a table canvas object.
 */
export async function writeSimulationLogsToTable(input: {
  state: SimulationState;
  tableObjectId: string;
  variableNames?: string[];
}) {
  const tableObject = await studioDb.canvasObjects.get(input.tableObjectId);
  if (!tableObject || tableObject.isDeleted) return null;

  const variableNames = input.variableNames ?? Object.keys(input.state.simulation.variables);
  const tableData = simulationLogsToTableData(input.state.simulation.logs, variableNames);

  return persistCanvasObjectPatch(
    tableObject.localId,
    { tableData },
    "Wrote simulation logs to table"
  );
}

/**
 * Converts simulation logs into chart data for one or more variables.
 */
export function simulationLogsToChartData(
  logs: SimulationLogRow[],
  variableNames: string[],
  title = "Simulation results"
): StudioChartData {
  return {
    chartKind: "line",
    labels: logs.map((row) => String(row.timeMs)),
    series: variableNames.map((name) => ({
      name,
      values: logs.map((row) => asNumber(row.values[name])),
    })),
    title,
    xAxisTitle: "Time (ms)",
    yAxisTitle: "Value",
    showLegend: true,
    showDataLabels: false,
    stacked: false,
  };
}

/**
 * Persists current simulation logs into a chart canvas object.
 */
export async function writeSimulationLogsToChart(input: {
  state: SimulationState;
  chartObjectId: string;
  variableNames?: string[];
  title?: string;
}) {
  const chartObject = await studioDb.canvasObjects.get(input.chartObjectId);
  if (!chartObject || chartObject.isDeleted) return null;

  const variableNames = input.variableNames ?? Object.keys(input.state.simulation.variables);
  const chartData = simulationLogsToChartData(
    input.state.simulation.logs,
    variableNames,
    input.title ?? "Simulation results"
  );

  return persistCanvasObjectPatch(
    chartObject.localId,
    { chartData },
    "Wrote simulation logs to chart"
  );
}

/**
 * Creates a runtime interaction from a simulation rule so UI can reuse runtime dispatch.
 */
export function simulationRuleToInteraction(input: {
  projectId: string;
  sceneId: string;
  rule: SimulationRule;
}): StudioInteraction {
  const actionMap: Record<SimulationRule["operation"], StudioInteraction["action"]> = {
    set: "setVariable",
    add: "incrementVariable",
    subtract: "decrementVariable",
    multiply: "runCommand",
    divide: "runCommand",
    clamp: "runCommand",
    copy: "setVariable",
    toggle: "runCommand",
    moveObject: "moveObject",
    accelerateObject: "runCommand",
    log: "runCommand",
  };

  return {
    localId: `sim_interaction_${input.rule.id}`,
    createdAt: now(),
    updatedAt: now(),
    isDeleted: false,
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.rule.objectId ?? null,
    trigger: "tick",
    action: actionMap[input.rule.operation],
    variableName: input.rule.targetVariable ?? null,
    value: input.rule.value ?? null,
    commandId: input.rule.id,
    metadata: {
      source: "simulation-rule",
      rule: input.rule,
    },
  };
}

/**
 * Builds default variables for common classroom/process simulations.
 */
export function defaultSimulationVariables(): StudioRuntimeVariable[] {
  return [
    { name: "time", value: 0, kind: "number" },
    { name: "speed", value: 0, kind: "number" },
    { name: "distance", value: 0, kind: "number" },
    { name: "score", value: 0, kind: "number" },
    { name: "running", value: false, kind: "boolean" },
  ];
}

/**
 * Creates a useful starter scenario for a simulation project/scene.
 */
export async function createStarterSimulationScenario(projectId: string, sceneId: string) {
  return createSimulationScenario({
    projectId,
    sceneId,
    name: "Starter Simulation",
    description: "A simple time, speed and distance simulation scenario.",
    durationMs: 20_000,
    tickMs: 100,
    variables: [
      {
        name: "time",
        label: "Time",
        kind: "number",
        initialValue: 0,
        min: 0,
        unit: "ms",
      },
      {
        name: "speed",
        label: "Speed",
        kind: "number",
        initialValue: 5,
        min: 0,
        unit: "px/s",
      },
      {
        name: "distance",
        label: "Distance",
        kind: "number",
        initialValue: 0,
        min: 0,
        unit: "px",
      },
    ],
    rules: [
      {
        id: "rule_distance_add_speed",
        label: "Distance increases by speed",
        operation: "add",
        targetVariable: "distance",
        sourceVariable: "speed",
        enabled: true,
      },
      {
        id: "rule_log_values",
        label: "Log values each step",
        operation: "log",
        enabled: true,
      },
    ],
    metadata: {
      starter: true,
      category: "motion",
    },
  });
}

/**
 * Returns compact diagnostics for a simulation state.
 */
export function simulationSnapshot(state: SimulationState) {
  return {
    projectId: state.projectId,
    sceneId: state.sceneId,
    scenarioId: state.simulation.scenarioId ?? null,
    status: state.simulation.status,
    elapsedMs: state.elapsedMs,
    durationMs: state.simulation.durationMs,
    stepIndex: state.simulation.stepIndex,
    variableCount: Object.keys(state.simulation.variables).length,
    objectCount: Object.keys(state.objects).length,
    logCount: state.simulation.logs.length,
    updatedAt: state.updatedAt,
  };
}
