"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import {
  createLayer,
  duplicateLayer,
  reorderLayers,
  setLayerLocked,
  setLayerOpacity,
  setLayerVisible,
  softDeleteLayer,
  updateLayer,
} from "../../../../lib/studio/local";
import type {
  StudioArtboard,
  StudioBlendMode,
  StudioCanvasObject,
  StudioLayer,
  StudioProject,
  StudioScene,
} from "../../../../lib/studio/types";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioLayersPanelProps {
  project: StudioProject;
  activeScene: StudioScene;
  activeArtboard?: StudioArtboard | null;
  layers?: StudioLayer[];
  selectedLayerId?: string | null;
  selectedObjectId?: string | null;
  onLayerSelect?: (layerId: string | null) => void;
}

interface LayerTreeNode extends StudioLayer {
  children: LayerTreeNode[];
  depth: number;
}

type LayerStats = Record<
  string,
  {
    objects: number;
    visibleObjects: number;
    selectedObjectInside: boolean;
  }
>;

const BLEND_MODES: StudioBlendMode[] = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "colorDodge",
  "colorBurn",
  "difference",
  "exclusion",
];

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
  selectedObjectRow: {
    borderColor: "#60a5fa",
    background: "#eff6ff",
  },
  top: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    gap: 8,
    alignItems: "center",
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
  disclosure: {
    width: 16,
    height: 16,
    flex: "0 0 auto",
    display: "grid",
    placeItems: "center",
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: 950,
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: 999,
    flex: "0 0 auto",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(15, 23, 42, 0.14)",
    background: "#f59e0b",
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
    gap: 5,
    flexWrap: "wrap",
  },
  chip: {
    maxWidth: 128,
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
  iconActions: {
    display: "flex",
    alignItems: "center",
    gap: 4,
  },
  iconButton: {
    width: 26,
    height: 26,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    background: "#ffffff",
    color: "#475569",
    display: "grid",
    placeItems: "center",
    cursor: "pointer",
    fontSize: 11,
    fontWeight: 950,
  },
  iconButtonOff: {
    color: "#cbd5e1",
    background: "#f8fafc",
  },
  actions: {
    marginTop: 7,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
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
  select: {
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
  range: {
    width: "100%",
    minWidth: 0,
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

export function StudioLayersPanel({
  project,
  activeScene,
  activeArtboard,
  layers,
  selectedLayerId,
  selectedObjectId,
  onLayerSelect,
}: StudioLayersPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [draft, setDraft] = useState({
    name: "",
    opacity: "100",
    blendMode: "normal" as StudioBlendMode,
    color: "#f59e0b",
  });

  const scopedArtboardId = activeArtboard?.localId ?? null;

  const liveLayers = useLiveQuery<StudioLayer[]>(async () => {
    if (layers) return layers;

    const rows = await studioDb.layers
      .where("projectId")
      .equals(project.localId)
      .toArray();

    return rows
      .filter((layer) => {
        if (layer.isDeleted) return false;
        if ((layer.sceneId ?? null) !== activeScene.localId) return false;
        if (scopedArtboardId !== null) return (layer.artboardId ?? null) === scopedArtboardId;
        return true;
      })
      .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
  }, [layers, project.localId, activeScene.localId, scopedArtboardId]);

  const scopedLayers = useMemo(
    () =>
      [...(layers ?? liveLayers ?? [])]
        .filter((layer) => {
          if (layer.isDeleted) return false;
          if ((layer.sceneId ?? null) !== activeScene.localId) return false;
          if (scopedArtboardId !== null) return (layer.artboardId ?? null) === scopedArtboardId;
          return true;
        })
        .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt),
    [layers, liveLayers, activeScene.localId, scopedArtboardId],
  );

  const tree = useMemo(() => buildLayerTree(scopedLayers), [scopedLayers]);
  const flatRows = useMemo(() => flattenTree(tree, expandedIds), [tree, expandedIds]);

  const layerIds = useMemo(() => scopedLayers.map((layer) => layer.localId), [scopedLayers]);

  const stats = useLiveQuery<LayerStats>(async () => {
    if (!layerIds.length) return {};

    const objects = await studioDb.canvasObjects
      .where("sceneId")
      .equals(activeScene.localId)
      .toArray();

    return buildLayerStats(layerIds, objects, selectedObjectId ?? null);
  }, [activeScene.localId, layerIds.join("|"), selectedObjectId]);

  async function addLayer(parentLayerId?: string | null) {
    if (creating) return;

    setCreating(true);
    try {
      const layer = await createLayer({
        projectId: project.localId,
        sceneId: activeScene.localId,
        artboardId: scopedArtboardId,
        parentLayerId: parentLayerId ?? null,
        name: `Layer ${scopedLayers.length + 1}`,
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: "normal",
      });

      onLayerSelect?.(layer.localId);

      if (parentLayerId) {
        setExpandedIds((current) => {
          const next = new Set(current);
          next.add(parentLayerId);
          return next;
        });
      }
    } finally {
      setCreating(false);
    }
  }

  async function selectLayer(layerId: string) {
    onLayerSelect?.(layerId);
  }

  async function toggleVisible(layer: StudioLayer) {
    if (busyId) return;
    setBusyId(layer.localId);
    try {
      await setLayerVisible(layer.localId, !layer.visible);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleLocked(layer: StudioLayer) {
    if (busyId) return;
    setBusyId(layer.localId);
    try {
      await setLayerLocked(layer.localId, !layer.locked);
    } finally {
      setBusyId(null);
    }
  }

  async function copyLayer(layer: StudioLayer) {
    if (busyId) return;
    setBusyId(layer.localId);
    try {
      const copied = await duplicateLayer(layer.localId);
      if (copied?.localId) onLayerSelect?.(copied.localId);
    } finally {
      setBusyId(null);
    }
  }

  async function deleteLayer(layer: StudioLayer) {
    if (scopedLayers.length <= 1 || busyId) return;

    const targetLayer = scopedLayers.find((item) => item.localId !== layer.localId);

    setBusyId(layer.localId);
    try {
      await softDeleteLayer(layer.localId, {
        objectMode: "reassignObjects",
        targetLayerId: targetLayer?.localId ?? null,
      });

      if (selectedLayerId === layer.localId) {
        onLayerSelect?.(targetLayer?.localId ?? null);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function moveLayerOrder(layer: StudioLayer, direction: "up" | "down") {
    if (busyId) return;

    const siblings = scopedLayers
      .filter((item) => (item.parentLayerId ?? null) === (layer.parentLayerId ?? null))
      .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);

    const index = siblings.findIndex((item) => item.localId === layer.localId);
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    const swap = siblings[swapIndex];

    if (!swap) return;

    const nextIds = [...siblings.map((item) => item.localId)];
    nextIds[index] = swap.localId;
    nextIds[swapIndex] = layer.localId;

    setBusyId(layer.localId);
    try {
      await reorderLayers(nextIds);
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(layer: StudioLayer) {
    setEditingId(layer.localId);
    setDraft({
      name: layer.name,
      opacity: String(Math.round((layer.opacity ?? 1) * 100)),
      blendMode: layer.blendMode ?? "normal",
      color: layer.color ?? "#f59e0b",
    });
  }

  async function saveEdit(layer: StudioLayer) {
    const opacityPercent = Number(draft.opacity);
    const opacity = Number.isFinite(opacityPercent) ? opacityPercent / 100 : layer.opacity ?? 1;

    setBusyId(layer.localId);
    try {
      await updateLayer(layer.localId, {
        name: draft.name.trim() || layer.name,
        opacity,
        blendMode: draft.blendMode,
        color: draft.color.trim() || null,
      });
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  }

  function toggleExpanded(layerId: string) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(layerId)) next.delete(layerId);
      else next.add(layerId);
      return next;
    });
  }

  return (
    <Panel
      title="Layers"
      subtitle={`${scopedLayers.length} ${activeArtboard ? "artboard" : "scene"} layer${scopedLayers.length === 1 ? "" : "s"}`}
      actions={
        <StudioButton
          tone="tiny"
          onClick={() => addLayer(null)}
          title="Add layer"
          disabled={creating}
        >
          {creating ? "…" : "+"}
        </StudioButton>
      }
      bodyStyle={s.list}
    >
      {flatRows.length ? (
        flatRows.map((layer) => {
          const selected = selectedLayerId === layer.localId;
          const rowStats = stats?.[layer.localId];
          const hasSelectedObject = rowStats?.selectedObjectInside === true;
          const busy = busyId === layer.localId;
          const isEditing = editingId === layer.localId;
          const hasChildren = layer.children.length > 0;
          const expanded = expandedIds.has(layer.localId);

          return (
            <div
              key={layer.localId}
              style={{
                ...s.row,
                ...(selected ? s.activeRow : null),
                ...(hasSelectedObject && !selected ? s.selectedObjectRow : null),
                marginLeft: layer.depth ? Math.min(24, layer.depth * 12) : 0,
                opacity: busy ? 0.72 : layer.visible ? 1 : 0.55,
              }}
            >
              <div style={s.top}>
                <button
                  type="button"
                  style={s.titleButton}
                  onClick={() => selectLayer(layer.localId)}
                  aria-current={selected ? "true" : undefined}
                  disabled={busy}
                >
                  <div style={s.titleLine}>
                    <span style={s.disclosure}>
                      {hasChildren ? (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleExpanded(layer.localId);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleExpanded(layer.localId);
                            }
                          }}
                        >
                          {expanded ? "▾" : "▸"}
                        </span>
                      ) : (
                        "•"
                      )}
                    </span>

                    <span
                      style={{
                        ...s.swatch,
                        background: layer.color ?? "#f59e0b",
                      }}
                    />

                    <span style={s.title}>{layer.name}</span>
                  </div>

                  <div style={s.meta}>
                    <span style={{ ...s.chip, ...(selected ? s.activeChip : null) }}>
                      {rowStats?.visibleObjects ?? 0}/{rowStats?.objects ?? 0} objects
                    </span>
                    <span style={{ ...s.chip, ...(selected ? s.activeChip : null) }}>
                      {Math.round((layer.opacity ?? 1) * 100)}%
                    </span>
                    <span style={{ ...s.chip, ...(selected ? s.activeChip : null) }}>
                      {layer.blendMode ?? "normal"}
                    </span>
                    {layer.locked ? (
                      <span style={{ ...s.chip, ...(selected ? s.activeChip : null) }}>
                        locked
                      </span>
                    ) : null}
                  </div>
                </button>

                <div style={s.iconActions}>
                  <button
                    type="button"
                    style={{ ...s.iconButton, ...(!layer.visible ? s.iconButtonOff : null) }}
                    onClick={() => toggleVisible(layer)}
                    title={layer.visible ? "Hide layer" : "Show layer"}
                    disabled={busy}
                  >
                    {layer.visible ? "👁" : "—"}
                  </button>
                  <button
                    type="button"
                    style={{ ...s.iconButton, ...(layer.locked ? null : s.iconButtonOff) }}
                    onClick={() => toggleLocked(layer)}
                    title={layer.locked ? "Unlock layer" : "Lock layer"}
                    disabled={busy}
                  >
                    {layer.locked ? "🔒" : "🔓"}
                  </button>
                </div>
              </div>

              {isEditing ? (
                <div style={s.editGrid}>
                  <input
                    value={draft.name}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, name: event.target.value }))
                    }
                    style={{ ...s.input, gridColumn: "1 / -1" }}
                    placeholder="Layer name"
                  />

                  <select
                    value={draft.blendMode}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        blendMode: event.target.value as StudioBlendMode,
                      }))
                    }
                    style={s.select}
                  >
                    {BLEND_MODES.map((mode) => (
                      <option key={mode} value={mode}>
                        {mode}
                      </option>
                    ))}
                  </select>

                  <input
                    value={draft.color}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, color: event.target.value }))
                    }
                    style={s.input}
                    placeholder="#f59e0b"
                  />

                  <div style={{ gridColumn: "1 / -1" }}>
                    <input
                      value={draft.opacity}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, opacity: event.target.value }))
                      }
                      style={s.range}
                      type="range"
                      min={0}
                      max={100}
                    />
                    <div style={{ ...s.meta, marginTop: 2 }}>
                      <span style={s.chip}>Opacity: {draft.opacity}%</span>
                    </div>
                  </div>

                  <Row style={{ gridColumn: "1 / -1" }}>
                    <StudioButton tone="tiny" onClick={() => saveEdit(layer)} disabled={busy}>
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
                    {selected ? (
                      <span style={{ ...s.chip, ...s.activeChip }}>Selected</span>
                    ) : (
                      <StudioButton
                        tone="tiny"
                        onClick={() => selectLayer(layer.localId)}
                        disabled={busy}
                      >
                        Select
                      </StudioButton>
                    )}
                    <StudioButton
                      tone="tiny"
                      onClick={() => addLayer(layer.localId)}
                      disabled={busy || creating}
                    >
                      Child
                    </StudioButton>
                  </div>

                  <div style={s.actionGroup}>
                    <StudioButton
                      tone="tiny"
                      onClick={() => moveLayerOrder(layer, "up")}
                      disabled={busy}
                    >
                      ↑
                    </StudioButton>
                    <StudioButton
                      tone="tiny"
                      onClick={() => moveLayerOrder(layer, "down")}
                      disabled={busy}
                    >
                      ↓
                    </StudioButton>
                    <StudioButton tone="tiny" onClick={() => startEdit(layer)} disabled={busy}>
                      Edit
                    </StudioButton>
                    <StudioButton tone="tiny" onClick={() => copyLayer(layer)} disabled={busy}>
                      Copy
                    </StudioButton>
                    {scopedLayers.length > 1 ? (
                      <StudioButton tone="tiny" onClick={() => deleteLayer(layer)} disabled={busy}>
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
          No layers yet.
          <div style={{ marginTop: 8 }}>
            <StudioButton tone="tiny" onClick={() => addLayer(null)} disabled={creating}>
              Create first layer
            </StudioButton>
          </div>
        </div>
      )}
    </Panel>
  );
}

function buildLayerTree(layers: StudioLayer[]): LayerTreeNode[] {
  const map = new Map<string, LayerTreeNode>();

  for (const layer of layers) {
    map.set(layer.localId, {
      ...layer,
      children: [],
      depth: 0,
    });
  }

  const roots: LayerTreeNode[] = [];

  for (const node of map.values()) {
    const parent = node.parentLayerId ? map.get(node.parentLayerId) : null;
    if (parent) {
      node.depth = parent.depth + 1;
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  sortTree(roots);
  assignDepth(roots, 0);

  return roots;
}

function sortTree(nodes: LayerTreeNode[]) {
  nodes.sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
  for (const node of nodes) sortTree(node.children);
}

function assignDepth(nodes: LayerTreeNode[], depth: number) {
  for (const node of nodes) {
    node.depth = depth;
    assignDepth(node.children, depth + 1);
  }
}

function flattenTree(nodes: LayerTreeNode[], expandedIds: Set<string>): LayerTreeNode[] {
  const result: LayerTreeNode[] = [];

  for (const node of nodes) {
    result.push(node);
    if (expandedIds.has(node.localId)) {
      result.push(...flattenTree(node.children, expandedIds));
    }
  }

  return result;
}

function buildLayerStats(
  layerIds: string[],
  objects: StudioCanvasObject[],
  selectedObjectId: string | null,
): LayerStats {
  const stats: LayerStats = Object.fromEntries(
    layerIds.map((id) => [
      id,
      {
        objects: 0,
        visibleObjects: 0,
        selectedObjectInside: false,
      },
    ]),
  );

  for (const object of objects) {
    if (object.isDeleted || !object.layerId) continue;
    const entry = stats[object.layerId];
    if (!entry) continue;

    entry.objects += 1;
    if (!object.hidden && object.visibility !== "hidden") {
      entry.visibleObjects += 1;
    }

    if (selectedObjectId && object.localId === selectedObjectId) {
      entry.selectedObjectInside = true;
    }
  }

  return stats;
}

export default StudioLayersPanel;
