"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import {
  createArtboard,
  duplicateArtboard,
  setActiveArtboard,
  softDeleteArtboard,
  updateArtboard,
} from "../../../../lib/studio/local";
import type {
  StudioArtboard,
  StudioCanvasObject,
  StudioLayer,
  StudioProject,
  StudioScene,
} from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioArtboardPanelProps {
  project: StudioProject;
  activeScene: StudioScene;
  artboards?: StudioArtboard[];
  activeArtboard?: StudioArtboard | null;
  onArtboardChange?: (artboardId: string) => void;
}

type ArtboardStats = Record<
  string,
  {
    layers: number;
    objects: number;
    visibleObjects: number;
    lockedLayers: number;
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
    boxSizing: "border-box",
  },
  activeRow: {
    borderColor: "#f59e0b",
    background: "#fffbeb",
    boxShadow: "0 10px 24px rgba(245, 158, 11, 0.12)",
  },
  main: {
    display: "grid",
    gridTemplateColumns: "54px minmax(0, 1fr)",
    gap: 8,
    alignItems: "center",
  },
  previewButton: {
    width: 54,
    height: 40,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 10,
    padding: 0,
    overflow: "hidden",
    background: "#f8fafc",
    cursor: "pointer",
    display: "grid",
    placeItems: "center",
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: 950,
  },
  previewActive: {
    borderColor: "#f59e0b",
    background: "#fef3c7",
    color: "#92400e",
  },
  previewInner: {
    width: "74%",
    height: "68%",
    borderRadius: 5,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(148, 163, 184, 0.45)",
    boxShadow: "0 8px 18px rgba(15, 23, 42, 0.10)",
  },
  titleButton: {
    display: "block",
    width: "100%",
    minWidth: 0,
    borderWidth: 0,
    background: "transparent",
    padding: 0,
    margin: 0,
    textAlign: "left",
    cursor: "pointer",
  },
  titleLine: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  index: {
    flex: "0 0 auto",
    width: 18,
    height: 18,
    display: "grid",
    placeItems: "center",
    borderRadius: 999,
    background: "#f1f5f9",
    color: "#64748b",
    fontSize: 10,
    fontWeight: 950,
  },
  activeIndex: {
    background: "#f59e0b",
    color: "#111827",
  },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: 12,
    fontWeight: 950,
    color: "#1f2937",
  },
  meta: {
    marginTop: 4,
    display: "flex",
    flexWrap: "wrap",
    gap: 5,
  },
  chip: {
    maxWidth: 130,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    borderRadius: 999,
    padding: "2px 6px",
    background: "#f8fafc",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    color: "#64748b",
    fontSize: 9,
    fontWeight: 900,
  },
  activeChip: {
    background: "#ffffff",
    borderColor: "#fde68a",
    color: "#92400e",
  },
  actions: {
    marginTop: 7,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 6,
  },
  actionGroup: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    minWidth: 0,
  },
  editGrid: {
    marginTop: 8,
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 6,
  },
  input: {
    width: "100%",
    minWidth: 0,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 9,
    padding: "6px 7px",
    fontSize: 11,
    fontWeight: 800,
    color: "#334155",
    background: "#ffffff",
    boxSizing: "border-box",
    outline: "none",
  },
  colorInput: {
    width: "100%",
    height: 30,
    minWidth: 0,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 9,
    padding: 3,
    background: "#ffffff",
    boxSizing: "border-box",
  },
  empty: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#cbd5e1",
    background: "#f8fafc",
    color: "#94a3b8",
    textAlign: "center",
    fontSize: 12,
    fontWeight: 900,
  },
};

export function StudioArtboardPanel({
  project,
  activeScene,
  artboards,
  activeArtboard,
  onArtboardChange,
}: StudioArtboardPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    width: "",
    height: "",
    background: "",
  });

  const liveArtboards = useLiveQuery<StudioArtboard[]>(async () => {
    if (artboards) return artboards;
    const rows = await studioDb.artboards
      .where("sceneId")
      .equals(activeScene.localId)
      .toArray();

    return rows
      .filter((row) => !row.isDeleted)
      .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
  }, [artboards, activeScene.localId]);

  const rows = useMemo(
    () =>
      [...(artboards ?? liveArtboards ?? [])]
        .filter((row) => !row.isDeleted && row.sceneId === activeScene.localId)
        .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt),
    [artboards, liveArtboards, activeScene.localId],
  );

  const resolvedActiveArtboard =
    activeArtboard ??
    rows.find((row) => row.localId === project.activeArtboardId) ??
    rows[0] ??
    null;

  const artboardIds = useMemo(() => rows.map((row) => row.localId), [rows]);

  const stats = useLiveQuery<ArtboardStats>(async () => {
    if (!artboardIds.length) return {};

    const [layers, objects] = await Promise.all([
      studioDb.layers
        .where("sceneId")
        .equals(activeScene.localId)
        .toArray(),
      studioDb.canvasObjects
        .where("sceneId")
        .equals(activeScene.localId)
        .toArray(),
    ]);

    return buildArtboardStats(artboardIds, layers, objects);
  }, [activeScene.localId, artboardIds.join("|")]);

  async function addArtboard() {
    if (creating) return;

    setCreating(true);
    try {
      const created = await createArtboard({
        projectId: project.localId,
        sceneId: activeScene.localId,
        name: `Artboard ${rows.length + 1}`,
        x: nextArtboardX(rows),
        y: 0,
        width: activeScene.width ?? project.width,
        height: activeScene.height ?? project.height,
        background: activeScene.background ?? "#ffffff",
        makeActive: true,
        createBaseLayer: true,
      });

      const createdId = created.artboard.localId;

      onArtboardChange?.(createdId);
    } finally {
      setCreating(false);
    }
  }

  async function openArtboard(artboardId: string) {
    if (busyId || artboardId === resolvedActiveArtboard?.localId) return;

    setBusyId(artboardId);
    try {
      const artboard = await setActiveArtboard(artboardId);
      if (artboard?.localId) onArtboardChange?.(artboard.localId);
    } finally {
      setBusyId(null);
    }
  }

  async function copyArtboard(artboardId: string) {
    if (busyId) return;

    setBusyId(artboardId);
    try {
      const copied = await duplicateArtboard(artboardId, {
        name: "Copy",
        xOffset: 40,
        yOffset: 40,
        makeActive: true,
      });

      const copiedId = copied?.artboard.localId;

      if (copiedId) onArtboardChange?.(copiedId);
    } finally {
      setBusyId(null);
    }
  }

  async function deleteArtboard(artboardId: string) {
    if (rows.length <= 1 || busyId) return;

    setBusyId(artboardId);
    try {
      await softDeleteArtboard(artboardId);

      if (resolvedActiveArtboard?.localId === artboardId) {
        const next = rows.find((row) => row.localId !== artboardId);
        if (next) {
          await setActiveArtboard(next.localId);
          onArtboardChange?.(next.localId);
        }
      }
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(artboard: StudioArtboard) {
    setEditingId(artboard.localId);
    setDraft({
      name: artboard.name,
      width: String(artboard.width),
      height: String(artboard.height),
      background: artboard.background ?? "#ffffff",
    });
  }

  async function saveEdit(artboard: StudioArtboard) {
    const width = Number(draft.width);
    const height = Number(draft.height);

    setBusyId(artboard.localId);
    try {
      await updateArtboard(artboard.localId, {
        name: draft.name.trim() || artboard.name,
        width: Number.isFinite(width) && width > 0 ? Math.round(width) : artboard.width,
        height: Number.isFinite(height) && height > 0 ? Math.round(height) : artboard.height,
        background: draft.background.trim() || null,
      });
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Panel
      title="Artboards"
      subtitle={`${rows.length} on ${activeScene.name}`}
      actions={
        <StudioButton
          tone="tiny"
          onClick={addArtboard}
          title="Add artboard"
          disabled={creating}
        >
          {creating ? "…" : "+"}
        </StudioButton>
      }
      bodyStyle={s.list}
    >
      {rows.length ? (
        rows.map((artboard, index) => {
          const isActive = artboard.localId === resolvedActiveArtboard?.localId;
          const busy = busyId === artboard.localId;
          const rowStats = stats?.[artboard.localId];
          const isEditing = editingId === artboard.localId;

          return (
            <div
              key={artboard.localId}
              style={{
                ...s.row,
                ...(isActive ? s.activeRow : null),
                opacity: busy ? 0.72 : 1,
              }}
            >
              <div style={s.main}>
                <button
                  type="button"
                  onClick={() => openArtboard(artboard.localId)}
                  style={{
                    ...s.previewButton,
                    ...(isActive ? s.previewActive : null),
                  }}
                  disabled={busy}
                  aria-current={isActive ? "true" : undefined}
                  aria-label={`Open ${artboard.name}`}
                >
                  {artboard.thumbnailDataUrl ? (
                    <img
                      src={artboard.thumbnailDataUrl}
                      alt=""
                      draggable={false}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    <span
                      style={{
                        ...s.previewInner,
                        background: artboard.background ?? "#ffffff",
                      }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => openArtboard(artboard.localId)}
                  style={s.titleButton}
                  disabled={busy}
                  aria-current={isActive ? "true" : undefined}
                >
                  <div style={s.titleLine}>
                    <span style={{ ...s.index, ...(isActive ? s.activeIndex : null) }}>
                      {index + 1}
                    </span>
                    <span style={s.title}>{artboard.name}</span>
                  </div>

                  <div style={s.meta}>
                    <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                      {artboard.width}×{artboard.height}
                    </span>
                    <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                      x:{Math.round(artboard.x)} y:{Math.round(artboard.y)}
                    </span>
                    <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                      {rowStats?.layers ?? 0} layers
                    </span>
                    <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                      {rowStats?.visibleObjects ?? 0}/{rowStats?.objects ?? 0} objects
                    </span>
                    {artboard.masterId ? (
                      <span style={{ ...s.chip, ...(isActive ? s.activeChip : null) }}>
                        master
                      </span>
                    ) : null}
                  </div>
                </button>
              </div>

              {isEditing ? (
                <div style={s.editGrid}>
                  <input
                    value={draft.name}
                    onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                    style={{ ...s.input, gridColumn: "1 / -1" }}
                    placeholder="Artboard name"
                  />
                  <input
                    value={draft.width}
                    onChange={(event) => setDraft((current) => ({ ...current, width: event.target.value }))}
                    style={s.input}
                    inputMode="numeric"
                    placeholder="Width"
                  />
                  <input
                    value={draft.height}
                    onChange={(event) => setDraft((current) => ({ ...current, height: event.target.value }))}
                    style={s.input}
                    inputMode="numeric"
                    placeholder="Height"
                  />
                  <input
                    value={draft.background}
                    onChange={(event) => setDraft((current) => ({ ...current, background: event.target.value }))}
                    style={{ ...s.input, gridColumn: "1 / -1" }}
                    placeholder="#ffffff or transparent"
                  />
                  <Row style={{ gridColumn: "1 / -1" }}>
                    <StudioButton tone="tiny" onClick={() => saveEdit(artboard)} disabled={busy}>
                      Save
                    </StudioButton>
                    <StudioButton tone="tiny" onClick={() => setEditingId(null)} disabled={busy}>
                      Cancel
                    </StudioButton>
                  </Row>
                </div>
              ) : (
                <div style={s.actions}>
                  <div style={s.actionGroup}>
                    {isActive ? (
                      <span style={{ ...s.chip, ...s.activeChip }}>Active</span>
                    ) : (
                      <StudioButton
                        tone="tiny"
                        onClick={() => openArtboard(artboard.localId)}
                        disabled={busy}
                      >
                        Open
                      </StudioButton>
                    )}
                  </div>

                  <div style={s.actionGroup}>
                    <StudioButton
                      tone="tiny"
                      onClick={() => startEdit(artboard)}
                      disabled={busy}
                    >
                      Edit
                    </StudioButton>
                    <StudioButton
                      tone="tiny"
                      onClick={() => copyArtboard(artboard.localId)}
                      disabled={busy}
                    >
                      Copy
                    </StudioButton>
                    {rows.length > 1 ? (
                      <StudioButton
                        tone="tiny"
                        onClick={() => deleteArtboard(artboard.localId)}
                        disabled={busy}
                      >
                        Delete
                      </StudioButton>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          );
        })
      ) : (
        <div style={s.empty}>
          No artboards in this scene.
          <div style={{ marginTop: 8 }}>
            <StudioButton tone="tiny" onClick={addArtboard} disabled={creating}>
              Create first artboard
            </StudioButton>
          </div>
        </div>
      )}
    </Panel>
  );
}

function buildArtboardStats(
  artboardIds: string[],
  layers: StudioLayer[],
  objects: StudioCanvasObject[],
): ArtboardStats {
  const stats: ArtboardStats = Object.fromEntries(
    artboardIds.map((id) => [
      id,
      {
        layers: 0,
        objects: 0,
        visibleObjects: 0,
        lockedLayers: 0,
      },
    ]),
  );

  for (const layer of layers) {
    if (layer.isDeleted || !layer.artboardId) continue;
    const entry = stats[layer.artboardId];
    if (!entry) continue;

    entry.layers += 1;
    if (layer.locked) entry.lockedLayers += 1;
  }

  for (const object of objects) {
    if (object.isDeleted || !object.artboardId) continue;
    const entry = stats[object.artboardId];
    if (!entry) continue;

    entry.objects += 1;
    if (!object.hidden && object.visibility !== "hidden") {
      entry.visibleObjects += 1;
    }
  }

  return stats;
}

function nextArtboardX(rows: StudioArtboard[]) {
  if (!rows.length) return 0;
  return Math.max(...rows.map((row) => row.x + row.width)) + 40;
}

export default StudioArtboardPanel;
