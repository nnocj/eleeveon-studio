"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../lib/studio/db";
import {
  createScene,
  duplicateScene,
  setActiveScene,
  softDeleteScene,
} from "../../../lib/studio/local";
import type {
  StudioArtboard,
  StudioCanvasObject,
  StudioProject,
  StudioScene,
} from "../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./panels/StudioPanels";

export interface StudioSceneListProps {
  project: StudioProject;
  activeScene: StudioScene;
  scenes: StudioScene[];
  sceneLabel?: string;
  onSceneChange?: (sceneId: string) => void;
}

type SceneStats = Record<
  string,
  {
    artboards: number;
    objects: number;
    visibleObjects: number;
  }
>;

const s: Record<string, CSSProperties> = {
  list: {
    display: "grid",
    gap: 8,
  },
  row: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    background: "#ffffff",
    borderRadius: 14,
    padding: 8,
    textAlign: "left",
    boxSizing: "border-box",
    transition: "border-color 140ms ease, background 140ms ease, box-shadow 140ms ease",
  },
  activeRow: {
    borderColor: "#f59e0b",
    background: "#fffbeb",
    boxShadow: "0 10px 24px rgba(245, 158, 11, 0.12)",
  },
  top: {
    display: "grid",
    gridTemplateColumns: "46px minmax(0, 1fr)",
    gap: 8,
    alignItems: "center",
  },
  thumbnailButton: {
    width: 46,
    height: 34,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 9,
    padding: 0,
    overflow: "hidden",
    background: "linear-gradient(135deg, #f8fafc, #e5e7eb)",
    cursor: "pointer",
    display: "grid",
    placeItems: "center",
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: 900,
  },
  thumbnailActive: {
    borderColor: "#f59e0b",
    background: "linear-gradient(135deg, #fff7ed, #fef3c7)",
    color: "#92400e",
  },
  thumbnailImage: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  },
  titleButton: {
    display: "block",
    width: "100%",
    borderWidth: 0,
    background: "transparent",
    padding: 0,
    margin: 0,
    textAlign: "left",
    cursor: "pointer",
    minWidth: 0,
  },
  titleLine: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  number: {
    flex: "0 0 auto",
    width: 18,
    height: 18,
    borderRadius: 999,
    display: "grid",
    placeItems: "center",
    background: "#f1f5f9",
    color: "#64748b",
    fontSize: 10,
    fontWeight: 950,
  },
  activeNumber: {
    background: "#f59e0b",
    color: "#111827",
  },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: 12,
    fontWeight: 900,
    color: "#1f2937",
  },
  meta: {
    marginTop: 3,
    display: "flex",
    gap: 5,
    flexWrap: "wrap",
    color: "#9ca3af",
    fontSize: 10,
    fontWeight: 750,
  },
  chip: {
    borderRadius: 999,
    padding: "2px 6px",
    background: "#f8fafc",
    color: "#64748b",
    fontSize: 9,
    fontWeight: 900,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    maxWidth: 130,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  activeChip: {
    background: "#ffffff",
    borderColor: "#fde68a",
    color: "#92400e",
  },
  actions: {
    marginTop: 7,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  leftActions: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    minWidth: 0,
  },
  rightActions: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    flex: "0 0 auto",
  },
  empty: {
    padding: 12,
    borderRadius: 14,
    background: "#f8fafc",
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: 900,
    textAlign: "center",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#cbd5e1",
  },
};

export function StudioSceneList({
  project,
  activeScene,
  scenes,
  sceneLabel = "Scene",
  onSceneChange,
}: StudioSceneListProps) {
  const [busySceneId, setBusySceneId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const sortedScenes = useMemo(
    () =>
      [...scenes]
        .filter((scene) => !scene.isDeleted)
        .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt),
    [scenes],
  );

  const sceneIds = useMemo(
    () => sortedScenes.map((scene) => scene.localId),
    [sortedScenes],
  );

  const stats = useLiveQuery<SceneStats>(async () => {
    if (!sceneIds.length) return {};

    const [artboards, objects] = await Promise.all([
      studioDb.artboards
        .where("projectId")
        .equals(project.localId)
        .toArray(),
      studioDb.canvasObjects
        .where("projectId")
        .equals(project.localId)
        .toArray(),
    ]);

    return buildSceneStats(sceneIds, artboards, objects);
  }, [project.localId, sceneIds.join("|")]);

  async function addScene() {
    if (creating) return;

    setCreating(true);
    try {
      const scene = await createScene({
        projectId: project.localId,
        name: `${sceneLabel} ${sortedScenes.length + 1}`,
        makeActive: true,
      });

      if (scene?.scene.localId) {
        onSceneChange?.(scene.scene.localId);
      }
    } finally {
      setCreating(false);
    }
  }

  async function openScene(sceneId: string) {
    if (sceneId === activeScene.localId || busySceneId) return;

    setBusySceneId(sceneId);
    try {
      await setActiveScene(sceneId);
      onSceneChange?.(sceneId);
    } finally {
      setBusySceneId(null);
    }
  }

  async function copyScene(sceneId: string) {
    if (busySceneId) return;

    setBusySceneId(sceneId);
    try {
      const duplicate = await duplicateScene(sceneId);
      if (duplicate?.localId) {
        onSceneChange?.(duplicate.localId);
      }
    } finally {
      setBusySceneId(null);
    }
  }

  async function deleteScene(sceneId: string) {
    if (sortedScenes.length <= 1 || busySceneId) return;

    setBusySceneId(sceneId);
    try {
      await softDeleteScene(sceneId);

      if (sceneId === activeScene.localId) {
        const nextScene = sortedScenes.find((scene) => scene.localId !== sceneId);
        if (nextScene) {
          await setActiveScene(nextScene.localId);
          onSceneChange?.(nextScene.localId);
        }
      }
    } finally {
      setBusySceneId(null);
    }
  }

  return (
    <Panel
      title={sceneLabel}
      subtitle={`${sortedScenes.length} total`}
      actions={
        <StudioButton
          tone="tiny"
          onClick={addScene}
          title={`Add ${sceneLabel.toLowerCase()}`}
          disabled={creating}
        >
          {creating ? "…" : "+"}
        </StudioButton>
      }
      bodyStyle={s.list}
    >
      {sortedScenes.length ? (
        sortedScenes.map((scene, index) => {
          const isActive = scene.localId === activeScene.localId;
          const sceneStats = stats?.[scene.localId];
          const busy = busySceneId === scene.localId;

          return (
            <div
              key={scene.localId}
              style={{
                ...s.row,
                ...(isActive ? s.activeRow : null),
                opacity: busy ? 0.72 : 1,
              }}
            >
              <div style={s.top}>
                <button
                  type="button"
                  onClick={() => openScene(scene.localId)}
                  style={{
                    ...s.thumbnailButton,
                    ...(isActive ? s.thumbnailActive : null),
                  }}
                  aria-label={`Open ${scene.name}`}
                  aria-current={isActive ? "true" : undefined}
                  disabled={busy}
                >
                  {scene.thumbnailDataUrl ? (
                    <img
                      src={scene.thumbnailDataUrl}
                      alt=""
                      draggable={false}
                      style={s.thumbnailImage}
                    />
                  ) : (
                    sceneInitial(sceneLabel, index)
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => openScene(scene.localId)}
                  style={s.titleButton}
                  aria-current={isActive ? "true" : undefined}
                  disabled={busy}
                >
                  <div style={s.titleLine}>
                    <span style={{ ...s.number, ...(isActive ? s.activeNumber : null) }}>
                      {index + 1}
                    </span>
                    <span style={s.title}>{scene.name}</span>
                  </div>

                  <div style={s.meta}>
                    <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                      {scene.width}×{scene.height}
                    </span>
                    <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                      {scene.durationMs ?? project.durationMs ?? 0}ms
                    </span>
                    <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                      {sceneStats?.artboards ?? 0} artboard
                      {(sceneStats?.artboards ?? 0) === 1 ? "" : "s"}
                    </span>
                    <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                      {sceneStats?.visibleObjects ?? 0}/{sceneStats?.objects ?? 0} objects
                    </span>
                  </div>
                </button>
              </div>

              <div style={s.actions}>
                <div style={s.leftActions}>
                  {isActive ? (
                    <span style={{ ...s.chip, ...s.activeChip }}>Active</span>
                  ) : (
                    <StudioButton
                      tone="tiny"
                      onClick={() => openScene(scene.localId)}
                      disabled={busy}
                    >
                      Open
                    </StudioButton>
                  )}
                </div>

                <div style={s.rightActions}>
                  <StudioButton
                    tone="tiny"
                    onClick={() => copyScene(scene.localId)}
                    disabled={busy}
                  >
                    Copy
                  </StudioButton>

                  {sortedScenes.length > 1 ? (
                    <StudioButton
                      tone="tiny"
                      onClick={() => deleteScene(scene.localId)}
                      disabled={busy}
                    >
                      Delete
                    </StudioButton>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })
      ) : (
        <div style={s.empty}>
          No {sceneLabel.toLowerCase()} yet.
          <div style={{ marginTop: 8 }}>
            <StudioButton tone="tiny" onClick={addScene} disabled={creating}>
              Create first {sceneLabel.toLowerCase()}
            </StudioButton>
          </div>
        </div>
      )}
    </Panel>
  );
}

function buildSceneStats(
  sceneIds: string[],
  artboards: StudioArtboard[],
  objects: StudioCanvasObject[],
): SceneStats {
  const stats: SceneStats = Object.fromEntries(
    sceneIds.map((sceneId) => [
      sceneId,
      {
        artboards: 0,
        objects: 0,
        visibleObjects: 0,
      },
    ]),
  );

  for (const artboard of artboards) {
    if (artboard.isDeleted) continue;
    const entry = stats[artboard.sceneId];
    if (entry) entry.artboards += 1;
  }

  for (const object of objects) {
    if (object.isDeleted) continue;
    const entry = stats[object.sceneId];
    if (!entry) continue;

    entry.objects += 1;
    if (!object.hidden && object.visibility !== "hidden") {
      entry.visibleObjects += 1;
    }
  }

  return stats;
}

function sceneInitial(sceneLabel: string, index: number) {
  const first = sceneLabel.trim().charAt(0).toUpperCase() || "S";
  return `${first}${index + 1}`;
}

export default StudioSceneList;
