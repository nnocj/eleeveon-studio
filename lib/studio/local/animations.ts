import { studioDb } from "../db";
import type {
  StudioAnimation,
  StudioCanvasObject,
  StudioKeyframe,
  StudioTimelineItem,
  StudioTimelineTrack,
} from "../types";
import { addHistory, createHistoryGroupId } from "./history";
import { base, now } from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Animations
 * =============================================================================
 *
 * Animation utilities for Studio Engine v2.
 *
 * This file owns:
 * - Creating timeline tracks and timeline items.
 * - Creating, updating, duplicating and deleting animations.
 * - Creating, updating, moving and deleting keyframes.
 * - Sampling animation values for previews and renderer/runtime handoff.
 * - Applying sampled animation values to canvas objects when needed.
 * - Keeping project timestamps and history entries in sync with animation edits.
 *
 * IMPORTANT
 * - This file stores animation data; it does not render frames by itself.
 * - renderer.ts should consume sampled values for previews.
 * - runtime.ts should decide when playback starts, pauses, loops or stops.
 * - Complex motion paths and video/audio export can later build on these helpers.
 * =============================================================================
 */

export type AnimationProperty = NonNullable<StudioTimelineItem["property"]>;
export type AnimationValue = number | string | Record<string, unknown> | null;

export interface CreateTimelineTrackInput {
  projectId: string;
  sceneId: string;
  artboardId?: string | null;
  name?: string;
  orderIndex?: number;
  muted?: boolean;
  locked?: boolean;
  collapsed?: boolean;
}

export interface UpdateTimelineTrackInput {
  name?: string;
  artboardId?: string | null;
  orderIndex?: number;
  muted?: boolean;
  locked?: boolean;
  collapsed?: boolean;
}

export interface CreateTimelineItemInput {
  projectId: string;
  sceneId: string;
  trackId: string;
  objectId?: string | null;
  label?: string;
  startMs?: number;
  durationMs?: number;
  property?: AnimationProperty;
  fromValue?: AnimationValue;
  toValue?: AnimationValue;
  easing?: StudioTimelineItem["easing"];
}

export interface UpdateTimelineItemInput {
  trackId?: string;
  objectId?: string | null;
  label?: string;
  startMs?: number;
  durationMs?: number;
  property?: AnimationProperty;
  fromValue?: AnimationValue;
  toValue?: AnimationValue;
  easing?: StudioTimelineItem["easing"];
}

export interface CreateAnimationInput {
  projectId: string;
  sceneId: string;
  objectId?: string | null;
  name?: string;
  durationMs?: number;
  delayMs?: number;
  loop?: boolean;
  autoplay?: boolean;
  keyframeIds?: string[];
  motionPathObjectId?: string | null;
}

export interface UpdateAnimationInput {
  objectId?: string | null;
  name?: string;
  durationMs?: number;
  delayMs?: number;
  loop?: boolean;
  autoplay?: boolean;
  keyframeIds?: string[];
  motionPathObjectId?: string | null;
}

export interface CreateKeyframeInput {
  projectId: string;
  sceneId: string;
  objectId: string;
  property: AnimationProperty;
  timeMs: number;
  value: AnimationValue;
  easing?: StudioKeyframe["easing"];
  animationId?: string | null;
}

export interface UpdateKeyframeInput {
  objectId?: string;
  property?: AnimationProperty;
  timeMs?: number;
  value?: AnimationValue;
  easing?: StudioKeyframe["easing"];
}

export interface SampleAnimationInput {
  sceneId: string;
  objectId?: string | null;
  timeMs: number;
  includeTimelineItems?: boolean;
  includeKeyframes?: boolean;
}

export interface AnimationSample {
  objectId: string;
  property: AnimationProperty;
  value: AnimationValue;
  source: "timelineItem" | "keyframe";
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function normalizeTime(value: number | undefined, fallback = 0) {
  return Math.max(0, Number.isFinite(value ?? NaN) ? Number(value) : fallback);
}

function normalizeDuration(value: number | undefined, fallback = 1000) {
  return Math.max(1, Number.isFinite(value ?? NaN) ? Number(value) : fallback);
}

function sortByOrderAndTime<T extends { orderIndex?: number; startMs?: number; timeMs?: number; updatedAt: number }>(
  a: T,
  b: T
) {
  const aOrder = a.orderIndex ?? a.startMs ?? a.timeMs ?? 0;
  const bOrder = b.orderIndex ?? b.startMs ?? b.timeMs ?? 0;
  if (aOrder !== bOrder) return aOrder - bOrder;
  return a.updatedAt - b.updatedAt;
}

function interpolateNumber(from: number, to: number, progress: number) {
  return from + (to - from) * progress;
}

function easingProgress(progress: number, easing: StudioTimelineItem["easing"] = "linear") {
  const t = clamp(progress, 0, 1);

  switch (easing) {
    case "easeIn":
      return t * t;
    case "easeOut":
      return 1 - (1 - t) * (1 - t);
    case "easeInOut":
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case "linear":
    default:
      return t;
  }
}

function sampleValue(
  from: AnimationValue,
  to: AnimationValue,
  progress: number,
  easing?: StudioTimelineItem["easing"]
): AnimationValue {
  const eased = easingProgress(progress, easing);
  if (typeof from === "number" && typeof to === "number") {
    return interpolateNumber(from, to, eased);
  }

  // Non-numeric values such as fill/stroke/path/chartData are discrete for now.
  // Later we can add color interpolation and path morphing behind this function.
  return eased < 1 ? from : to;
}

function objectPatchFromSample(sample: AnimationSample): Partial<StudioCanvasObject> {
  const value = sample.value;

  switch (sample.property) {
    case "x":
    case "y":
    case "width":
    case "height":
    case "opacity":
    case "rotation":
    case "fontSize":
      return typeof value === "number" ? { [sample.property]: value } : {};
    case "scale":
      return typeof value === "number" ? { scaleX: value, scaleY: value } : {};
    case "fill":
    case "stroke":
      return typeof value === "string" ? { [sample.property]: value } : {};
    case "chartData":
      return value && typeof value === "object"
        ? { chartData: value as unknown as StudioCanvasObject["chartData"] }
        : {};
    case "velocity":
      return value && typeof value === "object"
        ? { gameData: { velocity: value as unknown as { x: number; y: number } } }
        : {};
    case "shadow":
    case "path":
    case "camera":
    case "sheetRange":
    default:
      return {};
  }
}

async function getNextTrackOrder(sceneId: string) {
  const tracks = await studioDb.timelineTracks.where("sceneId").equals(sceneId).toArray();
  return tracks.filter((track) => !track.isDeleted).length;
}

/**
 * Creates a timeline track for a scene or artboard.
 */
export async function createTimelineTrack(input: CreateTimelineTrackInput) {
  const orderIndex = input.orderIndex ?? (await getNextTrackOrder(input.sceneId));

  const track: StudioTimelineTrack = {
    ...base("track"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    artboardId: input.artboardId ?? null,
    name: input.name?.trim() || `Track ${orderIndex + 1}`,
    orderIndex,
    muted: input.muted ?? false,
    locked: input.locked ?? false,
    collapsed: input.collapsed ?? false,
  };

  await studioDb.timelineTracks.put(track);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId,
    operation: "create",
    label: `Created timeline track ${track.name}`,
    after: track,
  });

  return track;
}

/**
 * Lists active timeline tracks for one scene.
 */
export async function listTimelineTracks(sceneId: string, artboardId?: string | null) {
  const rows = await studioDb.timelineTracks.where("sceneId").equals(sceneId).toArray();

  return rows
    .filter((track) => !track.isDeleted)
    .filter((track) => artboardId === undefined || (track.artboardId ?? null) === (artboardId ?? null))
    .sort(sortByOrderAndTime);
}

/**
 * Updates a timeline track.
 */
export async function updateTimelineTrack(trackId: string, updates: UpdateTimelineTrackInput) {
  const before = await studioDb.timelineTracks.get(trackId);
  if (!before || before.isDeleted) return null;

  const next: StudioTimelineTrack = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    updatedAt: now(),
  };

  await studioDb.timelineTracks.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    operation: "update",
    label: `Updated timeline track ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Soft-deletes a timeline track and its items.
 */
export async function softDeleteTimelineTrack(trackId: string) {
  const track = await studioDb.timelineTracks.get(trackId);
  if (!track || track.isDeleted) return null;

  const timestamp = now();
  const items = await studioDb.timelineItems.where("trackId").equals(trackId).toArray();

  await studioDb.transaction("rw", [studioDb.timelineTracks, studioDb.timelineItems], async () => {
    await studioDb.timelineTracks.update(trackId, { isDeleted: true, updatedAt: timestamp });
    await Promise.all(
      items.map((item) =>
        studioDb.timelineItems.update(item.localId, { isDeleted: true, updatedAt: timestamp })
      )
    );
  });

  await touchProject(track.projectId);
  await addHistory({
    projectId: track.projectId,
    sceneId: track.sceneId,
    operation: "delete",
    label: `Deleted timeline track ${track.name}`,
    before: { track, items },
  });

  return { ...track, isDeleted: true, updatedAt: timestamp };
}

/**
 * Creates one timeline item for property animation or media timing.
 */
export async function createTimelineItem(input: CreateTimelineItemInput) {
  const item: StudioTimelineItem = {
    ...base("timeline"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    trackId: input.trackId,
    objectId: input.objectId ?? null,
    label: input.label?.trim() || input.property || "Timeline item",
    startMs: normalizeTime(input.startMs),
    durationMs: normalizeDuration(input.durationMs),
    property: input.property,
    fromValue: input.fromValue ?? null,
    toValue: input.toValue ?? null,
    easing: input.easing ?? "linear",
  };

  await studioDb.timelineItems.put(item);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    operation: "create",
    label: `Created timeline item ${item.label}`,
    after: item,
  });

  return item;
}

/**
 * Lists active timeline items for a scene, track or object.
 */
export async function listTimelineItems(input: {
  sceneId: string;
  trackId?: string | null;
  objectId?: string | null;
}) {
  const rows = await studioDb.timelineItems.where("sceneId").equals(input.sceneId).toArray();

  return rows
    .filter((item) => !item.isDeleted)
    .filter((item) => !input.trackId || item.trackId === input.trackId)
    .filter((item) => input.objectId === undefined || (item.objectId ?? null) === (input.objectId ?? null))
    .sort(sortByOrderAndTime);
}

/**
 * Updates one timeline item.
 */
export async function updateTimelineItem(itemId: string, updates: UpdateTimelineItemInput) {
  const before = await studioDb.timelineItems.get(itemId);
  if (!before || before.isDeleted) return null;

  const next: StudioTimelineItem = {
    ...before,
    ...updates,
    label: updates.label?.trim() || before.label,
    startMs: updates.startMs === undefined ? before.startMs : normalizeTime(updates.startMs),
    durationMs: updates.durationMs === undefined ? before.durationMs : normalizeDuration(updates.durationMs),
    updatedAt: now(),
  };

  await studioDb.timelineItems.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.objectId ?? null,
    operation: "update",
    label: `Updated timeline item ${next.label}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Soft-deletes one timeline item.
 */
export async function softDeleteTimelineItem(itemId: string) {
  const before = await studioDb.timelineItems.get(itemId);
  if (!before || before.isDeleted) return null;

  const next = { ...before, isDeleted: true, updatedAt: now() };
  await studioDb.timelineItems.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.objectId ?? null,
    operation: "delete",
    label: `Deleted timeline item ${next.label}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Creates a StudioAnimation row. Keyframes can be attached separately.
 */
export async function createAnimation(input: CreateAnimationInput) {
  const animation: StudioAnimation = {
    ...base("animation"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    name: input.name?.trim() || "Animation",
    durationMs: normalizeDuration(input.durationMs, 1000),
    delayMs: normalizeTime(input.delayMs),
    loop: input.loop ?? false,
    autoplay: input.autoplay ?? false,
    keyframeIds: input.keyframeIds ?? [],
    motionPathObjectId: input.motionPathObjectId ?? null,
  };

  await studioDb.animations.put(animation);
  await touchProject(input.projectId);

  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId ?? null,
    operation: "create",
    label: `Created animation ${animation.name}`,
    after: animation,
  });

  return animation;
}

/**
 * Gets one active animation.
 */
export async function getAnimation(animationId: string) {
  const animation = await studioDb.animations.get(animationId);
  return animation && !animation.isDeleted ? animation : null;
}

/**
 * Lists active animations by project, scene or object.
 */
export async function listAnimations(input: {
  projectId?: string;
  sceneId?: string;
  objectId?: string | null;
}) {
  const rows = input.sceneId
    ? await studioDb.animations.where("sceneId").equals(input.sceneId).toArray()
    : input.projectId
      ? await studioDb.animations.where("projectId").equals(input.projectId).toArray()
      : await studioDb.animations.toArray();

  return rows
    .filter((animation) => !animation.isDeleted)
    .filter((animation) => !input.projectId || animation.projectId === input.projectId)
    .filter((animation) => input.objectId === undefined || (animation.objectId ?? null) === (input.objectId ?? null))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Updates one animation.
 */
export async function updateAnimation(animationId: string, updates: UpdateAnimationInput) {
  const before = await getAnimation(animationId);
  if (!before) return null;

  const next: StudioAnimation = {
    ...before,
    ...updates,
    name: updates.name?.trim() || before.name,
    durationMs: updates.durationMs === undefined ? before.durationMs : normalizeDuration(updates.durationMs),
    delayMs: updates.delayMs === undefined ? before.delayMs : normalizeTime(updates.delayMs),
    updatedAt: now(),
  };

  await studioDb.animations.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.objectId ?? null,
    operation: "update",
    label: `Updated animation ${next.name}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Soft-deletes one animation. Keyframes are kept unless deleteKeyframes is true.
 */
export async function softDeleteAnimation(animationId: string, deleteKeyframes = false) {
  const animation = await getAnimation(animationId);
  if (!animation) return null;

  const timestamp = now();
  const keyframeIds = animation.keyframeIds ?? [];

  await studioDb.transaction("rw", [studioDb.animations, studioDb.keyframes], async () => {
    await studioDb.animations.update(animationId, { isDeleted: true, updatedAt: timestamp });

    if (deleteKeyframes && keyframeIds.length) {
      await Promise.all(
        keyframeIds.map((keyframeId) =>
          studioDb.keyframes.update(keyframeId, { isDeleted: true, updatedAt: timestamp })
        )
      );
    }
  });

  await touchProject(animation.projectId);
  await addHistory({
    projectId: animation.projectId,
    sceneId: animation.sceneId,
    objectId: animation.objectId ?? null,
    operation: "delete",
    label: `Deleted animation ${animation.name}`,
    before: animation,
  });

  return { ...animation, isDeleted: true, updatedAt: timestamp };
}

/**
 * Creates one keyframe and optionally attaches it to an animation.
 */
export async function createKeyframe(input: CreateKeyframeInput) {
  const keyframe: StudioKeyframe = {
    ...base("keyframe"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    property: input.property,
    timeMs: normalizeTime(input.timeMs),
    value: input.value,
    easing: input.easing ?? "linear",
  };

  await studioDb.transaction("rw", [studioDb.keyframes, studioDb.animations], async () => {
    await studioDb.keyframes.put(keyframe);

    if (input.animationId) {
      const animation = await studioDb.animations.get(input.animationId);
      if (animation && !animation.isDeleted) {
        await studioDb.animations.update(input.animationId, {
          keyframeIds: Array.from(new Set([...(animation.keyframeIds ?? []), keyframe.localId])),
          updatedAt: now(),
        });
      }
    }
  });

  await touchProject(input.projectId);
  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    operation: "create",
    label: `Created ${input.property} keyframe`,
    after: keyframe,
  });

  return keyframe;
}

/**
 * Creates several keyframes in one transaction.
 */
export async function createKeyframes(inputs: CreateKeyframeInput[]) {
  if (!inputs.length) return [];

  const rows: StudioKeyframe[] = inputs.map((input) => ({
    ...base("keyframe"),
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    property: input.property,
    timeMs: normalizeTime(input.timeMs),
    value: input.value,
    easing: input.easing ?? "linear",
  }));

  await studioDb.keyframes.bulkPut(rows);
  await touchProject(inputs[0].projectId);

  await addHistory({
    projectId: inputs[0].projectId,
    sceneId: inputs[0].sceneId,
    objectId: inputs[0].objectId,
    operation: "create",
    label: `Created ${rows.length} keyframes`,
    after: rows,
  });

  return rows;
}

/**
 * Lists active keyframes by scene, object, property or animation.
 */
export async function listKeyframes(input: {
  sceneId: string;
  objectId?: string | null;
  property?: AnimationProperty;
  animationId?: string | null;
}) {
  let allowedIds: Set<string> | null = null;

  if (input.animationId) {
    const animation = await getAnimation(input.animationId);
    allowedIds = new Set(animation?.keyframeIds ?? []);
  }

  const rows = await studioDb.keyframes.where("sceneId").equals(input.sceneId).toArray();

  return rows
    .filter((keyframe) => !keyframe.isDeleted)
    .filter((keyframe) => !input.objectId || keyframe.objectId === input.objectId)
    .filter((keyframe) => !input.property || keyframe.property === input.property)
    .filter((keyframe) => !allowedIds || allowedIds.has(keyframe.localId))
    .sort(sortByOrderAndTime);
}

/**
 * Updates one keyframe.
 */
export async function updateKeyframe(keyframeId: string, updates: UpdateKeyframeInput) {
  const before = await studioDb.keyframes.get(keyframeId);
  if (!before || before.isDeleted) return null;

  const next: StudioKeyframe = {
    ...before,
    ...updates,
    timeMs: updates.timeMs === undefined ? before.timeMs : normalizeTime(updates.timeMs),
    updatedAt: now(),
  };

  await studioDb.keyframes.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.objectId,
    operation: "update",
    label: `Updated ${next.property} keyframe`,
    before,
    after: next,
  });

  return next;
}

/**
 * Moves one keyframe to a new time.
 */
export function moveKeyframe(keyframeId: string, timeMs: number) {
  return updateKeyframe(keyframeId, { timeMs });
}

/**
 * Soft-deletes one keyframe and removes it from animations that reference it.
 */
export async function softDeleteKeyframe(keyframeId: string) {
  const keyframe = await studioDb.keyframes.get(keyframeId);
  if (!keyframe || keyframe.isDeleted) return null;

  const animations = await studioDb.animations.where("sceneId").equals(keyframe.sceneId).toArray();
  const timestamp = now();

  await studioDb.transaction("rw", [studioDb.keyframes, studioDb.animations], async () => {
    await studioDb.keyframes.update(keyframeId, { isDeleted: true, updatedAt: timestamp });
    await Promise.all(
      animations
        .filter((animation) => animation.keyframeIds?.includes(keyframeId))
        .map((animation) =>
          studioDb.animations.update(animation.localId, {
            keyframeIds: (animation.keyframeIds ?? []).filter((idValue) => idValue !== keyframeId),
            updatedAt: timestamp,
          })
        )
    );
  });

  await touchProject(keyframe.projectId);
  await addHistory({
    projectId: keyframe.projectId,
    sceneId: keyframe.sceneId,
    objectId: keyframe.objectId,
    operation: "delete",
    label: `Deleted ${keyframe.property} keyframe`,
    before: keyframe,
  });

  return { ...keyframe, isDeleted: true, updatedAt: timestamp };
}

/**
 * Attaches existing keyframes to an animation.
 */
export async function attachKeyframesToAnimation(animationId: string, keyframeIds: string[]) {
  const animation = await getAnimation(animationId);
  if (!animation) return null;

  return updateAnimation(animationId, {
    keyframeIds: Array.from(new Set([...(animation.keyframeIds ?? []), ...keyframeIds])),
  });
}

/**
 * Removes keyframe links from an animation without deleting the keyframes.
 */
export async function detachKeyframesFromAnimation(animationId: string, keyframeIds: string[]) {
  const animation = await getAnimation(animationId);
  if (!animation) return null;

  const removeIds = new Set(keyframeIds);
  return updateAnimation(animationId, {
    keyframeIds: (animation.keyframeIds ?? []).filter((keyframeId) => !removeIds.has(keyframeId)),
  });
}

/**
 * Duplicates one animation and its referenced keyframes.
 */
export async function duplicateAnimation(animationId: string, name?: string) {
  const source = await getAnimation(animationId);
  if (!source) return null;

  const sourceKeyframes = source.keyframeIds?.length
    ? await studioDb.keyframes.bulkGet(source.keyframeIds)
    : [];

  const timestamp = now();
  const idMap = new Map<string, string>();
  const clonedKeyframes = sourceKeyframes
    .filter((keyframe): keyframe is StudioKeyframe => Boolean(keyframe && !keyframe.isDeleted))
    .map((keyframe) => {
      const localId = base("keyframe").localId;
      idMap.set(keyframe.localId, localId);
      return {
        ...keyframe,
        localId,
        createdAt: timestamp,
        updatedAt: timestamp,
        isDeleted: false,
      } satisfies StudioKeyframe;
    });

  const clonedAnimation: StudioAnimation = {
    ...source,
    localId: base("animation").localId,
    name: name?.trim() || `${source.name} Copy`,
    keyframeIds: clonedKeyframes.map((keyframe) => keyframe.localId),
    createdAt: timestamp,
    updatedAt: timestamp,
    isDeleted: false,
  };

  await studioDb.transaction("rw", [studioDb.animations, studioDb.keyframes], async () => {
    await studioDb.animations.put(clonedAnimation);
    await studioDb.keyframes.bulkPut(clonedKeyframes);
  });

  await touchProject(clonedAnimation.projectId);
  await addHistory({
    projectId: clonedAnimation.projectId,
    sceneId: clonedAnimation.sceneId,
    objectId: clonedAnimation.objectId ?? null,
    operation: "duplicate",
    label: `Duplicated animation ${source.name}`,
    before: source,
    after: { animation: clonedAnimation, keyframes: clonedKeyframes, idMap: Object.fromEntries(idMap) },
  });

  return clonedAnimation;
}

/**
 * Samples timeline items at a specific scene time.
 */
export async function sampleTimelineItems(input: SampleAnimationInput): Promise<AnimationSample[]> {
  const items = await listTimelineItems({ sceneId: input.sceneId, objectId: input.objectId ?? undefined });

  return items
    .filter((item) => item.property && item.objectId)
    .filter((item) => input.timeMs >= item.startMs && input.timeMs <= item.startMs + item.durationMs)
    .map((item) => {
      const progress = (input.timeMs - item.startMs) / item.durationMs;
      return {
        objectId: item.objectId as string,
        property: item.property as AnimationProperty,
        value: sampleValue(item.fromValue ?? null, item.toValue ?? null, progress, item.easing),
        source: "timelineItem" as const,
      };
    });
}

/**
 * Samples keyframes at a specific scene time.
 */
export async function sampleKeyframes(input: SampleAnimationInput): Promise<AnimationSample[]> {
  const keyframes = await listKeyframes({ sceneId: input.sceneId, objectId: input.objectId ?? undefined });
  const grouped = new Map<string, StudioKeyframe[]>();

  keyframes.forEach((keyframe) => {
    if (!keyframe.property) return;
    const key = `${keyframe.objectId}:${keyframe.property}`;
    grouped.set(key, [...(grouped.get(key) ?? []), keyframe]);
  });

  const samples: AnimationSample[] = [];

  grouped.forEach((rows) => {
    const sorted = rows.slice().sort((a, b) => a.timeMs - b.timeMs);
    if (!sorted.length) return;

    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (input.timeMs <= first.timeMs) {
      samples.push({
        objectId: first.objectId,
        property: first.property as AnimationProperty,
        value: first.value,
        source: "keyframe",
      });
      return;
    }

    if (input.timeMs >= last.timeMs) {
      samples.push({
        objectId: last.objectId,
        property: last.property as AnimationProperty,
        value: last.value,
        source: "keyframe",
      });
      return;
    }

    for (let index = 0; index < sorted.length - 1; index += 1) {
      const left = sorted[index];
      const right = sorted[index + 1];
      if (input.timeMs < left.timeMs || input.timeMs > right.timeMs) continue;

      const duration = Math.max(1, right.timeMs - left.timeMs);
      const progress = (input.timeMs - left.timeMs) / duration;
      samples.push({
        objectId: left.objectId,
        property: left.property as AnimationProperty,
        value: sampleValue(left.value, right.value, progress, right.easing ?? left.easing),
        source: "keyframe",
      });
      break;
    }
  });

  return samples;
}

/**
 * Samples both keyframes and timeline items. Timeline items override keyframes.
 */
export async function sampleSceneAnimations(input: SampleAnimationInput): Promise<AnimationSample[]> {
  const includeKeyframes = input.includeKeyframes ?? true;
  const includeTimelineItems = input.includeTimelineItems ?? true;

  const [keyframeSamples, timelineSamples] = await Promise.all([
    includeKeyframes ? sampleKeyframes(input) : Promise.resolve([]),
    includeTimelineItems ? sampleTimelineItems(input) : Promise.resolve([]),
  ]);

  const merged = new Map<string, AnimationSample>();
  keyframeSamples.forEach((sample) => merged.set(`${sample.objectId}:${sample.property}`, sample));
  timelineSamples.forEach((sample) => merged.set(`${sample.objectId}:${sample.property}`, sample));
  return Array.from(merged.values());
}

/**
 * Builds object patches from sampled animation values.
 */
export function samplesToObjectPatches(samples: AnimationSample[]) {
  return samples.reduce<Record<string, Partial<StudioCanvasObject>>>((acc, sample) => {
    acc[sample.objectId] = {
      ...(acc[sample.objectId] ?? {}),
      ...objectPatchFromSample(sample),
    };
    return acc;
  }, {});
}

/**
 * Applies sampled values to objects in IndexedDB.
 *
 * Use this only when the user intentionally bakes animation state into objects.
 * Preview playback should usually stay runtime-only.
 */
export async function applyAnimationSamplesToObjects(samples: AnimationSample[]) {
  const patches = samplesToObjectPatches(samples);
  const objectIds = Object.keys(patches);
  if (!objectIds.length) return [];

  const timestamp = now();
  const updated: StudioCanvasObject[] = [];

  await studioDb.transaction("rw", studioDb.canvasObjects, async () => {
    for (const objectId of objectIds) {
      const before = await studioDb.canvasObjects.get(objectId);
      if (!before || before.isDeleted) continue;

      const next: StudioCanvasObject = {
        ...before,
        ...patches[objectId],
        updatedAt: timestamp,
      };

      await studioDb.canvasObjects.put(next);
      updated.push(next);
    }
  });

  if (updated[0]) await touchProject(updated[0].projectId);
  return updated;
}

/**
 * Creates a simple two-point property animation for one object.
 */
export async function createSimpleObjectAnimation(input: {
  projectId: string;
  sceneId: string;
  objectId: string;
  property: AnimationProperty;
  fromValue: AnimationValue;
  toValue: AnimationValue;
  durationMs?: number;
  easing?: StudioTimelineItem["easing"];
  name?: string;
  autoplay?: boolean;
  loop?: boolean;
}) {
  const groupId = createHistoryGroupId("animation");
  const durationMs = normalizeDuration(input.durationMs);
  const animation = await createAnimation({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    name: input.name ?? `${input.property} animation`,
    durationMs,
    autoplay: input.autoplay ?? false,
    loop: input.loop ?? false,
  });

  const keyframes = await createKeyframes([
    {
      projectId: input.projectId,
      sceneId: input.sceneId,
      objectId: input.objectId,
      property: input.property,
      timeMs: 0,
      value: input.fromValue,
      easing: input.easing ?? "linear",
    },
    {
      projectId: input.projectId,
      sceneId: input.sceneId,
      objectId: input.objectId,
      property: input.property,
      timeMs: durationMs,
      value: input.toValue,
      easing: input.easing ?? "linear",
    },
  ]);

  const next = await updateAnimation(animation.localId, {
    keyframeIds: keyframes.map((keyframe) => keyframe.localId),
  });

  await addHistory({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    operation: "create",
    label: `Created simple ${input.property} animation`,
    after: { animation: next ?? animation, keyframes },
    groupId,
  });

  return { animation: next ?? animation, keyframes };
}

/**
 * Returns a compact animation dashboard summary for one scene.
 */
export async function getSceneAnimationSummary(sceneId: string) {
  const [tracks, items, keyframes, animations] = await Promise.all([
    studioDb.timelineTracks.where("sceneId").equals(sceneId).toArray(),
    studioDb.timelineItems.where("sceneId").equals(sceneId).toArray(),
    studioDb.keyframes.where("sceneId").equals(sceneId).toArray(),
    studioDb.animations.where("sceneId").equals(sceneId).toArray(),
  ]);

  const activeTracks = tracks.filter((track) => !track.isDeleted);
  const activeItems = items.filter((item) => !item.isDeleted);
  const activeKeyframes = keyframes.filter((keyframe) => !keyframe.isDeleted);
  const activeAnimations = animations.filter((animation) => !animation.isDeleted);

  return {
    sceneId,
    tracks: activeTracks.length,
    timelineItems: activeItems.length,
    keyframes: activeKeyframes.length,
    animations: activeAnimations.length,
    animatedObjects: new Set([
      ...activeItems.map((item) => item.objectId).filter(Boolean),
      ...activeKeyframes.map((keyframe) => keyframe.objectId).filter(Boolean),
      ...activeAnimations.map((animation) => animation.objectId).filter(Boolean),
    ]).size,
    durationMs: Math.max(
      0,
      ...activeItems.map((item) => item.startMs + item.durationMs),
      ...activeKeyframes.map((keyframe) => keyframe.timeMs),
      ...activeAnimations.map((animation) => (animation.delayMs ?? 0) + animation.durationMs)
    ),
  };
}

/**
 * Permanently deletes all animation data owned by one scene.
 */
export async function deleteSceneAnimationDataPermanently(sceneId: string) {
  const [tracks, items, keyframes, animations] = await Promise.all([
    studioDb.timelineTracks.where("sceneId").equals(sceneId).primaryKeys(),
    studioDb.timelineItems.where("sceneId").equals(sceneId).primaryKeys(),
    studioDb.keyframes.where("sceneId").equals(sceneId).primaryKeys(),
    studioDb.animations.where("sceneId").equals(sceneId).primaryKeys(),
  ]);

  await studioDb.transaction(
    "rw",
    [studioDb.timelineTracks, studioDb.timelineItems, studioDb.keyframes, studioDb.animations],
    async () => {
      await studioDb.timelineTracks.bulkDelete(tracks as string[]);
      await studioDb.timelineItems.bulkDelete(items as string[]);
      await studioDb.keyframes.bulkDelete(keyframes as string[]);
      await studioDb.animations.bulkDelete(animations as string[]);
    }
  );

  return {
    sceneId,
    tracks: tracks.length,
    timelineItems: items.length,
    keyframes: keyframes.length,
    animations: animations.length,
  };
}
