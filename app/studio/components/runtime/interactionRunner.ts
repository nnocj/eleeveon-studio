"use client";

import {
  createRuntimeState,
  dispatchRuntimeEvent,
  listRuntimeInteractions,
  setActiveScene,
  type StudioRuntimeState,
} from "../../../../lib/studio/local";
import type {
  StudioInteraction,
  StudioInteractionTrigger,
} from "../../../../lib/studio/types";

/**
 * Runtime bridge for Eleeveon Studio preview/play mode.
 *
 * Keep this file as the boundary between:
 * - editor UI events from StudioCanvas / StudioCanvasObject
 * - the real runtime engine in lib/studio/local/runtime.ts
 *
 * The canvas should only say:
 *   "this object was clicked"
 *   "this scene started"
 *   "this key was pressed"
 *
 * This runner then:
 * - dispatches the event to the local runtime
 * - returns the next runtime state
 * - applies editor-visible consequences such as scene navigation
 * - handles safe browser-only side effects such as opening URLs
 */

export interface StudioInteractionRunnerResult {
  state: StudioRuntimeState | null;
  interactions: StudioInteraction[];
  sceneChanged: boolean;
  nextSceneId: string | null;
  openedUrls: string[];
  trigger: StudioInteractionTrigger;
  objectId: string | null;
}

export interface StudioInteractionEventPayload {
  value?: string | number | boolean | null;
  timeMs?: number | null;
  key?: string | null;
  pointerX?: number | null;
  pointerY?: number | null;
  metadata?: Record<string, unknown> | null;
}

export interface RunStudioInteractionInput extends StudioInteractionEventPayload {
  projectId: string;
  sceneId: string;
  trigger: StudioInteractionTrigger;
  objectId?: string | null;
  persist?: boolean;
  state?: StudioRuntimeState | null;

  /**
   * Called when an interaction changes state.sceneId.
   * StudioWorkspace should use this to refresh active scene UI.
   */
  onSceneChange?: (sceneId: string) => void | Promise<void>;

  /**
   * Optional external URL handler.
   * If omitted, openUrl/downloadFile actions use window.open safely.
   */
  onOpenUrl?: (url: string, interaction: StudioInteraction) => void | Promise<void>;

  /**
   * Optional hook for logs/debug panels.
   */
  onAfterRun?: (result: StudioInteractionRunnerResult) => void | Promise<void>;
}

export interface StartStudioRuntimeInput {
  projectId: string;
  sceneId: string;
  persist?: boolean;
  onSceneChange?: (sceneId: string) => void | Promise<void>;
  onOpenUrl?: (url: string, interaction: StudioInteraction) => void | Promise<void>;
  onAfterRun?: (result: StudioInteractionRunnerResult) => void | Promise<void>;
}

export interface StopStudioRuntimeInput {
  projectId: string;
  sceneId: string;
  state?: StudioRuntimeState | null;
  persist?: boolean;
  onSceneChange?: (sceneId: string) => void | Promise<void>;
  onOpenUrl?: (url: string, interaction: StudioInteraction) => void | Promise<void>;
  onAfterRun?: (result: StudioInteractionRunnerResult) => void | Promise<void>;
}

/**
 * Create a fresh runtime state for the current scene.
 * Use this when entering Preview / Play mode.
 */
export async function createStudioPreviewState(
  projectId: string,
  sceneId: string,
): Promise<StudioRuntimeState | null> {
  const state = await createRuntimeState(projectId, sceneId);
  if (!state) return null;

  const now = Date.now();

  return {
    ...state,
    running: true,
    paused: false,
    startedAt: now,
    updatedAt: now,
    elapsedMs: 0,
    sceneId,
  };
}

/**
 * Start preview mode and dispatch sceneStart.
 */
export async function startStudioRuntime(
  input: StartStudioRuntimeInput,
): Promise<StudioInteractionRunnerResult> {
  const state = await createStudioPreviewState(input.projectId, input.sceneId);

  if (!state) {
    return emptyResult({
      trigger: "sceneStart",
      objectId: null,
      state: null,
    });
  }

  return runStudioInteractionEvent({
    ...input,
    trigger: "sceneStart",
    state,
  });
}

/**
 * Stop preview mode and dispatch sceneEnd.
 */
export async function stopStudioRuntime(
  input: StopStudioRuntimeInput,
): Promise<StudioInteractionRunnerResult> {
  return runStudioInteractionEvent({
    ...input,
    trigger: "sceneEnd",
    state: input.state ?? null,
  });
}

/**
 * Dispatch any Studio interaction trigger from canvas/workspace.
 */
export async function runStudioInteractionEvent(
  input: RunStudioInteractionInput,
): Promise<StudioInteractionRunnerResult> {
  const beforeSceneId = input.state?.sceneId ?? input.sceneId;
  const objectId = input.objectId ?? null;

  const interactions = await listRuntimeInteractions({
    projectId: input.projectId,
    sceneId: beforeSceneId,
    trigger: input.trigger,
    objectId,
  });

  const nextState = await dispatchRuntimeEvent({
    projectId: input.projectId,
    sceneId: beforeSceneId,
    trigger: input.trigger,
    objectId,
    value: input.value ?? input.key ?? null,
    timeMs: input.timeMs ?? null,
    persist: input.persist ?? false,
    state: input.state ?? null,
  });

  const openedUrls = await runBrowserSideEffects({
    interactions,
    onOpenUrl: input.onOpenUrl,
  });

  const nextSceneId =
    nextState && nextState.sceneId !== beforeSceneId ? nextState.sceneId : null;

  if (nextSceneId) {
    await setActiveScene(nextSceneId);
    await input.onSceneChange?.(nextSceneId);
  }

  const result: StudioInteractionRunnerResult = {
    state: nextState,
    interactions,
    sceneChanged: Boolean(nextSceneId),
    nextSceneId,
    openedUrls,
    trigger: input.trigger,
    objectId,
  };

  await input.onAfterRun?.(result);

  return result;
}

/**
 * Convenience helper for object events from StudioCanvasObject.
 */
export async function runObjectInteractionEvent(input: {
  projectId: string;
  sceneId: string;
  objectId: string;
  trigger: StudioInteractionTrigger;
  state?: StudioRuntimeState | null;
  persist?: boolean;
  value?: string | number | boolean | null;
  timeMs?: number | null;
  key?: string | null;
  pointerX?: number | null;
  pointerY?: number | null;
  metadata?: Record<string, unknown> | null;
  onSceneChange?: (sceneId: string) => void | Promise<void>;
  onOpenUrl?: (url: string, interaction: StudioInteraction) => void | Promise<void>;
  onAfterRun?: (result: StudioInteractionRunnerResult) => void | Promise<void>;
}) {
  return runStudioInteractionEvent({
    projectId: input.projectId,
    sceneId: input.sceneId,
    objectId: input.objectId,
    trigger: input.trigger,
    state: input.state ?? null,
    persist: input.persist ?? false,
    value: input.value ?? null,
    timeMs: input.timeMs ?? null,
    key: input.key ?? null,
    pointerX: input.pointerX ?? null,
    pointerY: input.pointerY ?? null,
    metadata: input.metadata ?? null,
    onSceneChange: input.onSceneChange,
    onOpenUrl: input.onOpenUrl,
    onAfterRun: input.onAfterRun,
  });
}

/**
 * Convenience helper for scene-level events from StudioWorkspace/StudioCanvas.
 */
export async function runSceneInteractionEvent(input: {
  projectId: string;
  sceneId: string;
  trigger: StudioInteractionTrigger;
  state?: StudioRuntimeState | null;
  persist?: boolean;
  value?: string | number | boolean | null;
  timeMs?: number | null;
  key?: string | null;
  pointerX?: number | null;
  pointerY?: number | null;
  metadata?: Record<string, unknown> | null;
  onSceneChange?: (sceneId: string) => void | Promise<void>;
  onOpenUrl?: (url: string, interaction: StudioInteraction) => void | Promise<void>;
  onAfterRun?: (result: StudioInteractionRunnerResult) => void | Promise<void>;
}) {
  return runStudioInteractionEvent({
    projectId: input.projectId,
    sceneId: input.sceneId,
    trigger: input.trigger,
    state: input.state ?? null,
    persist: input.persist ?? false,
    value: input.value ?? null,
    timeMs: input.timeMs ?? null,
    key: input.key ?? null,
    pointerX: input.pointerX ?? null,
    pointerY: input.pointerY ?? null,
    metadata: input.metadata ?? null,
    onSceneChange: input.onSceneChange,
    onOpenUrl: input.onOpenUrl,
    onAfterRun: input.onAfterRun,
  });
}

/**
 * Keyboard helper for preview mode.
 */
export async function runKeyboardInteractionEvent(input: {
  projectId: string;
  sceneId: string;
  trigger: Extract<StudioInteractionTrigger, "keyDown" | "keyUp">;
  key: string;
  state?: StudioRuntimeState | null;
  persist?: boolean;
  onSceneChange?: (sceneId: string) => void | Promise<void>;
  onAfterRun?: (result: StudioInteractionRunnerResult) => void | Promise<void>;
}) {
  return runSceneInteractionEvent({
    projectId: input.projectId,
    sceneId: input.sceneId,
    trigger: input.trigger,
    key: input.key,
    value: input.key,
    state: input.state ?? null,
    persist: input.persist ?? false,
    onSceneChange: input.onSceneChange,
    onAfterRun: input.onAfterRun,
  });
}

/**
 * Browser-side effects are intentionally kept small and safe.
 *
 * Most interaction behavior belongs in lib/studio/local/runtime.ts.
 * This function only performs UI/browser effects that the local runtime
 * cannot do by itself, such as opening a URL.
 */
async function runBrowserSideEffects({
  interactions,
  onOpenUrl,
}: {
  interactions: StudioInteraction[];
  onOpenUrl?: (url: string, interaction: StudioInteraction) => void | Promise<void>;
}) {
  const openedUrls: string[] = [];

  for (const interaction of interactions) {
    if (interaction.action !== "openUrl" && interaction.action !== "downloadFile") {
      continue;
    }

    const url = interaction.url?.trim();
    if (!url || !isSafeRuntimeUrl(url)) continue;

    openedUrls.push(url);

    if (onOpenUrl) {
      await onOpenUrl(url, interaction);
      continue;
    }

    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  return openedUrls;
}

function emptyResult({
  trigger,
  objectId,
  state,
}: {
  trigger: StudioInteractionTrigger;
  objectId: string | null;
  state: StudioRuntimeState | null;
}): StudioInteractionRunnerResult {
  return {
    state,
    interactions: [],
    sceneChanged: false,
    nextSceneId: null,
    openedUrls: [],
    trigger,
    objectId,
  };
}

function isSafeRuntimeUrl(url: string) {
  try {
    const parsed = new URL(url);

    return (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:" ||
      parsed.protocol === "tel:"
    );
  } catch {
    return false;
  }
}

export type { StudioRuntimeState };
