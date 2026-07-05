import { studioDb } from "../db";
import type {
  StudioCanvasObject,
  StudioGameData,
  StudioInteraction,
  StudioObjectKind,
  StudioPoint,
} from "../types";
import { addHistory } from "./history";
import { base, defaultObjectSize, now } from "./helpers";
import { touchProject } from "./projects";
import {
  createRuntimeState,
  findRuntimeCollisions,
  getRuntimeVariable,
  runtimeObjectsOverlap,
  setRuntimeVariable,
  tickRuntime,
  type StudioRuntimeObjectState,
  type StudioRuntimeState,
} from "./runtime";

/**
 * =============================================================================
 * Eleeveon Studio Local Games
 * =============================================================================
 *
 * Game utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating and updating game entities on the canvas.
 * - Managing gameData for players, enemies, platforms, collectibles and sensors.
 * - Applying velocity, acceleration and simple physics-style movement.
 * - Detecting collisions and running game interaction hooks.
 * - Managing common game variables such as score, lives, health and level state.
 * - Spawning and destroying entities for local game previews.
 * - Building lightweight game snapshots for UI panels, play mode and debugging.
 *
 * IMPORTANT
 * - Keep the general preview state in runtime.ts.
 * - Keep animation/keyframe logic in animations.ts.
 * - Keep simulation/data-system logic in simulations.ts.
 * - This is intentionally a lightweight local game layer, not a full physics engine.
 * - A stronger physics backend can later plug in behind these same helpers.
 * =============================================================================
 */

export type GameEntityType = NonNullable<StudioGameData["entityType"]>;

export interface CreateGameEntityInput {
  projectId: string;
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
  kind?: StudioObjectKind;
  name?: string;
  entityType?: GameEntityType;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  zIndex?: number;
  fill?: string | null;
  stroke?: string | null;
  assetId?: string | null;
  tags?: string[];
  velocity?: StudioPoint;
  acceleration?: StudioPoint;
  gameData?: Partial<StudioGameData>;
  metadata?: Record<string, unknown>;
}

export interface UpdateGameEntityInput {
  name?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  opacity?: number;
  hidden?: boolean;
  locked?: boolean;
  fill?: string | null;
  stroke?: string | null;
  assetId?: string | null;
  gameData?: Partial<StudioGameData>;
  metadata?: Record<string, unknown>;
}

export interface SpawnEntityInput extends CreateGameEntityInput {
  sourceObjectId?: string | null;
  cloneSourceStyle?: boolean;
}

export interface GameTickInput {
  state: StudioRuntimeState;
  deltaMs: number;
  gravity?: StudioPoint;
  bounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
  bounceOnBounds?: boolean;
  persist?: boolean;
}

export interface GameCollisionEvent {
  source: StudioRuntimeObjectState;
  target: StudioRuntimeObjectState;
  sourceObject?: StudioCanvasObject | null;
  targetObject?: StudioCanvasObject | null;
}

export interface GameSnapshot {
  projectId: string;
  sceneId: string;
  running: boolean;
  paused: boolean;
  elapsedMs: number;
  entities: Array<{
    objectId: string;
    name: string;
    kind: StudioObjectKind;
    entityType: GameEntityType | "custom";
    x: number;
    y: number;
    width: number;
    height: number;
    velocityX: number;
    velocityY: number;
    hidden: boolean;
    tags: string[];
  }>;
  variables: Record<string, string | number | boolean>;
  collisions: Array<{
    sourceObjectId: string;
    targetObjectId: string;
  }>;
  updatedAt: number;
}

function point(input?: StudioPoint | null): StudioPoint {
  return {
    x: input?.x ?? 0,
    y: input?.y ?? 0,
  };
}

function defaultGameData(input: CreateGameEntityInput): StudioGameData {
  return {
    entityType: input.entityType ?? input.gameData?.entityType ?? "custom",
    velocity: point(input.velocity ?? input.gameData?.velocity),
    acceleration: point(input.acceleration ?? input.gameData?.acceleration),
    physics: {
      enabled: true,
      bodyType:
        input.entityType === "platform" || input.entityType === "sensor"
          ? "static"
          : "dynamic",
      mass: 1,
      gravityScale: input.entityType === "platform" || input.entityType === "sensor" ? 0 : 1,
      friction: 0.2,
      restitution: 0,
      collider: "box",
      ...(input.gameData?.physics ?? {}),
    },
    tags: input.tags ?? input.gameData?.tags ?? [],
    scripts: input.gameData?.scripts ?? [],
    ...input.gameData,
  };
}

function entityKindForType(entityType?: GameEntityType): StudioObjectKind {
  switch (entityType) {
    case "player":
    case "enemy":
    case "collectible":
    case "projectile":
      return "sprite";
    case "platform":
      return "physicsBody";
    case "sensor":
      return "sensor";
    default:
      return "entity";
  }
}

function numberValue(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  return fallback;
}

function isGameObject(object: StudioCanvasObject) {
  return Boolean(object.gameData) ||
    object.kind === "sprite" ||
    object.kind === "entity" ||
    object.kind === "physicsBody" ||
    object.kind === "sensor" ||
    object.kind === "controller";
}

function mergeGameData(
  before: StudioGameData | null | undefined,
  patch: Partial<StudioGameData>
): StudioGameData {
  return {
    ...(before ?? { entityType: "custom" as const }),
    ...patch,
    velocity: patch.velocity ?? before?.velocity,
    acceleration: patch.acceleration ?? before?.acceleration,
    physics: {
      ...(before?.physics ?? {}),
      ...(patch.physics ?? {}),
    },
    tags: patch.tags ?? before?.tags ?? [],
    scripts: patch.scripts ?? before?.scripts ?? [],
  };
}

async function getActiveGameObject(objectId: string) {
  const object = await studioDb.canvasObjects.get(objectId);
  return object && !object.isDeleted ? object : null;
}

/**
 * Creates a local game entity as a canvas object.
 */
export async function createGameEntity(input: CreateGameEntityInput) {
  const entityType = input.entityType ?? input.gameData?.entityType ?? "custom";
  const kind = input.kind ?? entityKindForType(entityType);
  const size = defaultObjectSize(kind);
  const timestamp = now();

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
    name: input.name?.trim() || `${entityType} entity`,
    x: input.x ?? 0,
    y: input.y ?? 0,
    width: input.width ?? size.width,
    height: input.height ?? size.height,
    rotation: 0,
    opacity: 1,
    zIndex: input.zIndex ?? timestamp,
    scaleX: 1,
    scaleY: 1,
    locked: false,
    hidden: false,
    visibility: "default",
    text: null,
    richText: null,
    fill: input.fill ?? (entityType === "platform" ? "#374151" : "#f59e0b"),
    stroke: input.stroke ?? null,
    strokeWidth: 1,
    assetId: input.assetId ?? null,
    parentObjectId: null,
    gameData: defaultGameData({ ...input, entityType }),
    metadata: {
      source: "games.createGameEntity",
      ...(input.metadata ?? {}),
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
    label: `Created game entity ${object.name}`,
    after: object,
  });

  return object;
}

/**
 * Lists active game entities in one scene.
 */
export async function listGameEntities(sceneId: string, entityType?: GameEntityType) {
  const rows = await studioDb.canvasObjects.where("sceneId").equals(sceneId).toArray();

  return rows
    .filter((object) => !object.isDeleted)
    .filter(isGameObject)
    .filter((object) => !entityType || object.gameData?.entityType === entityType)
    .sort((a, b) => a.zIndex - b.zIndex || a.updatedAt - b.updatedAt);
}

/**
 * Updates one game entity and preserves nested gameData correctly.
 */
export async function updateGameEntity(objectId: string, updates: UpdateGameEntityInput) {
  const before = await getActiveGameObject(objectId);
  if (!before) return null;

  const next: StudioCanvasObject = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    gameData: updates.gameData
      ? mergeGameData(before.gameData, updates.gameData)
      : before.gameData,
    metadata: {
      ...(before.metadata ?? {}),
      ...(updates.metadata ?? {}),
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
    label: `Updated game entity ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Sets velocity for one entity.
 */
export async function setEntityVelocity(objectId: string, velocity: StudioPoint) {
  const before = await getActiveGameObject(objectId);
  if (!before) return null;

  return updateGameEntity(objectId, {
    gameData: {
      velocity,
    },
  });
}

/**
 * Sets acceleration for one entity.
 */
export async function setEntityAcceleration(objectId: string, acceleration: StudioPoint) {
  const before = await getActiveGameObject(objectId);
  if (!before) return null;

  return updateGameEntity(objectId, {
    gameData: {
      acceleration,
    },
  });
}

/**
 * Adds a tag to an entity for collision groups, triggers and game queries.
 */
export async function addEntityTag(objectId: string, tag: string) {
  const before = await getActiveGameObject(objectId);
  if (!before) return null;

  const tags = new Set(before.gameData?.tags ?? []);
  tags.add(tag.trim());

  return updateGameEntity(objectId, {
    gameData: {
      tags: Array.from(tags).filter(Boolean),
    },
  });
}

/**
 * Removes a tag from an entity.
 */
export async function removeEntityTag(objectId: string, tag: string) {
  const before = await getActiveGameObject(objectId);
  if (!before) return null;

  return updateGameEntity(objectId, {
    gameData: {
      tags: (before.gameData?.tags ?? []).filter((item) => item !== tag),
    },
  });
}

/**
 * Spawns a new entity, optionally copying style/gameData from another object.
 */
export async function spawnEntity(input: SpawnEntityInput) {
  const source = input.sourceObjectId
    ? await getActiveGameObject(input.sourceObjectId)
    : null;

  return createGameEntity({
    ...input,
    kind: input.kind ?? source?.kind,
    name: input.name ?? (source ? `${source.name} Spawn` : input.name),
    width: input.width ?? source?.width,
    height: input.height ?? source?.height,
    fill: input.cloneSourceStyle ? input.fill ?? source?.fill ?? null : input.fill,
    stroke: input.cloneSourceStyle ? input.stroke ?? source?.stroke ?? null : input.stroke,
    assetId: input.assetId ?? source?.assetId ?? null,
    gameData: {
      ...(source?.gameData ?? {}),
      ...(input.gameData ?? {}),
      entityType: input.entityType ?? input.gameData?.entityType ?? source?.gameData?.entityType ?? "custom",
      velocity: input.velocity ?? input.gameData?.velocity ?? source?.gameData?.velocity,
      acceleration: input.acceleration ?? input.gameData?.acceleration ?? source?.gameData?.acceleration,
      tags: input.tags ?? input.gameData?.tags ?? source?.gameData?.tags ?? [],
    },
    metadata: {
      sourceObjectId: input.sourceObjectId ?? null,
      spawnedAt: now(),
      ...(input.metadata ?? {}),
    },
  });
}

/**
 * Soft-destroys an entity. This keeps it available for sync/audit/history.
 */
export async function destroyEntity(objectId: string) {
  const before = await getActiveGameObject(objectId);
  if (!before) return null;

  const next: StudioCanvasObject = {
    ...before,
    isDeleted: true,
    hidden: true,
    updatedAt: now(),
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "delete",
    label: `Destroyed entity ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Creates a fresh runtime state for playing a game scene.
 */
export async function createGameState(projectId: string, sceneId: string) {
  const state = await createRuntimeState(projectId, sceneId);
  if (!state) return null;

  state.metadata = {
    ...(state.metadata ?? {}),
    mode: "game",
  };

  return state;
}

/**
 * Initializes common game variables in preview state.
 */
export function initializeGameVariables(
  state: StudioRuntimeState,
  input: {
    score?: number;
    lives?: number;
    health?: number;
    level?: number;
    gameOver?: boolean;
  } = {}
) {
  setRuntimeVariable(state, "score", input.score ?? numberValue(getRuntimeVariable(state, "score"), 0));
  setRuntimeVariable(state, "lives", input.lives ?? numberValue(getRuntimeVariable(state, "lives"), 3));
  setRuntimeVariable(state, "health", input.health ?? numberValue(getRuntimeVariable(state, "health"), 100));
  setRuntimeVariable(state, "level", input.level ?? numberValue(getRuntimeVariable(state, "level"), 1));
  setRuntimeVariable(state, "gameOver", input.gameOver ?? Boolean(getRuntimeVariable(state, "gameOver") ?? false));
  return state;
}

/**
 * Adds to the score variable.
 */
export function addScore(state: StudioRuntimeState, amount: number) {
  const score = numberValue(getRuntimeVariable(state, "score"), 0) + amount;
  setRuntimeVariable(state, "score", score);
  return score;
}

/**
 * Decreases lives and marks gameOver when lives reach zero.
 */
export function loseLife(state: StudioRuntimeState, amount = 1) {
  const lives = Math.max(0, numberValue(getRuntimeVariable(state, "lives"), 3) - amount);
  setRuntimeVariable(state, "lives", lives);
  if (lives <= 0) setRuntimeVariable(state, "gameOver", true);
  return lives;
}

/**
 * Applies damage to health and optionally lives when health reaches zero.
 */
export function damagePlayer(state: StudioRuntimeState, amount: number) {
  const health = Math.max(0, numberValue(getRuntimeVariable(state, "health"), 100) - amount);
  setRuntimeVariable(state, "health", health);

  if (health <= 0) {
    loseLife(state, 1);
  }

  return health;
}

/**
 * Applies jump velocity to a runtime object.
 */
export function jumpEntity(
  state: StudioRuntimeState,
  objectId: string,
  jumpVelocity = -420
) {
  const object = state.objects[objectId];
  if (!object) return null;

  object.velocityY = jumpVelocity;
  state.updatedAt = now();
  return object;
}

/**
 * Moves a player horizontally in preview state.
 */
export function moveEntityHorizontal(
  state: StudioRuntimeState,
  objectId: string,
  speed: number
) {
  const object = state.objects[objectId];
  if (!object) return null;

  object.velocityX = speed;
  state.updatedAt = now();
  return object;
}

/**
 * Stops horizontal movement without changing vertical movement.
 */
export function stopEntityHorizontal(state: StudioRuntimeState, objectId: string) {
  const object = state.objects[objectId];
  if (!object) return null;

  object.velocityX = 0;
  state.updatedAt = now();
  return object;
}

/**
 * Advances game movement with acceleration, optional gravity and simple bounds.
 */
export async function tickGame(input: GameTickInput) {
  const state = input.state;
  const deltaSeconds = Math.max(0, input.deltaMs) / 1000;

  const gameObjects = await listGameEntities(state.sceneId);
  const gameMap = new Map(gameObjects.map((object) => [object.localId, object]));

  for (const objectState of Object.values(state.objects)) {
    const source = gameMap.get(objectState.objectId);
    const gameData = source?.gameData;
    const physics = gameData?.physics;

    if (!source || physics?.enabled === false || physics?.bodyType === "static") continue;

    const acceleration = point(gameData?.acceleration);
    const gravityScale = physics?.gravityScale ?? 1;
    const gravity = point(input.gravity ?? { x: 0, y: 0 });

    objectState.velocityX += (acceleration.x + gravity.x * gravityScale) * deltaSeconds;
    objectState.velocityY += (acceleration.y + gravity.y * gravityScale) * deltaSeconds;

    if (input.bounds) {
      const minX = input.bounds.x;
      const minY = input.bounds.y;
      const maxX = input.bounds.x + input.bounds.width - objectState.width;
      const maxY = input.bounds.y + input.bounds.height - objectState.height;

      if (objectState.x < minX || objectState.x > maxX) {
        objectState.x = Math.min(maxX, Math.max(minX, objectState.x));
        if (input.bounceOnBounds) objectState.velocityX *= -1;
      }

      if (objectState.y < minY || objectState.y > maxY) {
        objectState.y = Math.min(maxY, Math.max(minY, objectState.y));
        if (input.bounceOnBounds) objectState.velocityY *= -1;
      }
    }
  }

  return tickRuntime(input);
}

/**
 * Finds collisions for all active runtime game objects.
 */
export async function findGameCollisions(state: StudioRuntimeState) {
  const gameObjects = await listGameEntities(state.sceneId);
  const gameIds = new Set(gameObjects.map((object) => object.localId));
  const gameMap = new Map(gameObjects.map((object) => [object.localId, object]));
  const collisions: GameCollisionEvent[] = [];
  const runtimeObjects = Object.values(state.objects).filter((object) => gameIds.has(object.objectId));

  for (let i = 0; i < runtimeObjects.length; i += 1) {
    for (let j = i + 1; j < runtimeObjects.length; j += 1) {
      const source = runtimeObjects[i];
      const target = runtimeObjects[j];
      if (!runtimeObjectsOverlap(source, target)) continue;

      collisions.push({
        source,
        target,
        sourceObject: gameMap.get(source.objectId) ?? null,
        targetObject: gameMap.get(target.objectId) ?? null,
      });
    }
  }

  return collisions;
}

/**
 * Handles collectible collisions in preview state.
 */
export async function collectOverlappingItems(input: {
  state: StudioRuntimeState;
  playerObjectId: string;
  scorePerItem?: number;
  hideCollected?: boolean;
}) {
  const player = input.state.objects[input.playerObjectId];
  if (!player) return [];

  const entities = await listGameEntities(input.state.sceneId, "collectible");
  const collected: StudioCanvasObject[] = [];

  for (const entity of entities) {
    const runtimeEntity = input.state.objects[entity.localId];
    if (!runtimeEntity || runtimeEntity.hidden) continue;
    if (!runtimeObjectsOverlap(player, runtimeEntity)) continue;

    collected.push(entity);
    addScore(input.state, input.scorePerItem ?? 1);

    if (input.hideCollected ?? true) {
      runtimeEntity.hidden = true;
    }
  }

  input.state.updatedAt = now();
  return collected;
}

/**
 * Finds collisions for one object and returns matching object ids.
 */
export function findEntityCollisions(state: StudioRuntimeState, objectId: string) {
  return findRuntimeCollisions(state, objectId).map((object) => object.objectId);
}

/**
 * Checks whether an entity has a tag.
 */
export function entityHasTag(object: StudioCanvasObject, tag: string) {
  return Boolean(object.gameData?.tags?.includes(tag));
}

/**
 * Creates a collision interaction row between two game object groups.
 */
export async function createCollisionInteraction(input: {
  projectId: string;
  sceneId: string;
  objectId?: string | null;
  targetObjectId?: string | null;
  action: StudioInteraction["action"];
  variableName?: string | null;
  value?: string | number | boolean | null;
  metadata?: Record<string, unknown>;
}) {
  const interaction: StudioInteraction = {
    ...base("interaction"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    trigger: "collision",
    action: input.action,
    targetObjectId: input.targetObjectId ?? null,
    variableName: input.variableName ?? null,
    value: input.value ?? null,
    metadata: input.metadata ?? {},
  };

  await studioDb.interactions.put(interaction);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    operation: "create",
    label: "Created collision interaction",
    after: interaction,
  });

  return interaction;
}

/**
 * Creates or updates a camera object to follow a target entity.
 */
export async function setCameraFollow(input: {
  cameraObjectId: string;
  targetObjectId: string | null;
  zoom?: number;
}) {
  const before = await getActiveGameObject(input.cameraObjectId);
  if (!before) return null;

  const next: StudioCanvasObject = {
    ...before,
    cameraData: {
      ...(before.cameraData ?? {}),
      targetObjectId: input.targetObjectId,
      followTarget: Boolean(input.targetObjectId),
      zoom: input.zoom ?? before.cameraData?.zoom ?? 1,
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
    label: `Updated camera follow ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Builds a camera viewport centered on a followed target in runtime state.
 */
export function cameraViewportForTarget(input: {
  state: StudioRuntimeState;
  targetObjectId: string;
  viewportWidth: number;
  viewportHeight: number;
  zoom?: number;
}) {
  const target = input.state.objects[input.targetObjectId];
  if (!target) return null;

  const zoom = input.zoom ?? 1;

  return {
    x: target.x + target.width / 2 - input.viewportWidth / zoom / 2,
    y: target.y + target.height / 2 - input.viewportHeight / zoom / 2,
    width: input.viewportWidth / zoom,
    height: input.viewportHeight / zoom,
  };
}

/**
 * Resets runtime positions and velocities from persisted canvas objects.
 */
export async function resetGameState(projectId: string, sceneId: string) {
  const state = await createGameState(projectId, sceneId);
  if (!state) return null;

  initializeGameVariables(state);
  return state;
}

/**
 * Creates a serializable game snapshot for panels, debugging and play previews.
 */
export async function gameSnapshot(state: StudioRuntimeState): Promise<GameSnapshot> {
  const entities = await listGameEntities(state.sceneId);
  const collisions = await findGameCollisions(state);

  return {
    projectId: state.projectId,
    sceneId: state.sceneId,
    running: state.running,
    paused: state.paused,
    elapsedMs: state.elapsedMs,
    entities: entities.map((entity) => {
      const runtime = state.objects[entity.localId];
      return {
        objectId: entity.localId,
        name: entity.name,
        kind: entity.kind,
        entityType: entity.gameData?.entityType ?? "custom",
        x: runtime?.x ?? entity.x,
        y: runtime?.y ?? entity.y,
        width: runtime?.width ?? entity.width,
        height: runtime?.height ?? entity.height,
        velocityX: runtime?.velocityX ?? entity.gameData?.velocity?.x ?? 0,
        velocityY: runtime?.velocityY ?? entity.gameData?.velocity?.y ?? 0,
        hidden: runtime?.hidden ?? Boolean(entity.hidden),
        tags: entity.gameData?.tags ?? [],
      };
    }),
    variables: { ...state.variables },
    collisions: collisions.map((collision) => ({
      sourceObjectId: collision.source.objectId,
      targetObjectId: collision.target.objectId,
    })),
    updatedAt: state.updatedAt,
  };
}
