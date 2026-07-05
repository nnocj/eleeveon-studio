"use client";

import type { ChangeEvent, CSSProperties } from "react";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  assetKindFromMimeType,
  countAssetUsages,
  createAssetFromDataUrl,
  createObjectFromAsset,
  duplicateAsset,
  listAssets,
  searchAssets,
  softDeleteAsset,
} from "../../../../lib/studio/local";
import type {
  StudioAsset,
  StudioAssetKind,
  StudioCanvasObject,
  StudioScene,
} from "../../../../lib/studio/types";
import { STUDIO_ASSET_KIND_LABELS } from "../../../../lib/studio/modules";
import { studioDb } from "../../../../lib/studio/db";
import { Panel, Row, StudioButton } from "./StudioPanels";

export interface StudioAssetPanelProps {
  projectId: string;
  scene: StudioScene;
  artboardId?: string | null;
  layerId?: string | null;
  selectedObject?: StudioCanvasObject | null;
  onInserted?: (objectId: string) => void;
}

type FilterKind = "all" | StudioAssetKind;

const FILTERS: FilterKind[] = [
  "all",
  "image",
  "video",
  "audio",
  "svg",
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "csv",
  "json",
  "html",
  "ide",
  "codePackage",
  "model3d",
  "icon",
  "template",
  "other",
];

const s: Record<string, CSSProperties> = {
  grid: {
    display: "grid",
    gap: 10,
  },
  tabs: {
    display: "flex",
    gap: 6,
    overflowX: "auto",
    scrollbarWidth: "thin",
  },
  search: {
    width: "100%",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 999,
    padding: "8px 10px",
    fontSize: 12,
    boxSizing: "border-box",
    outline: "none",
  },
  groupTitle: {
    fontSize: 10,
    fontWeight: 950,
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: 0.35,
  },
  card: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 14,
    padding: 9,
    background: "#fff",
    display: "grid",
    gap: 8,
    minWidth: 0,
  },
  preview: {
    width: "100%",
    height: 90,
    borderRadius: 12,
    background: "#f8fafc",
    display: "grid",
    placeItems: "center",
    overflow: "hidden",
    color: "#94a3b8",
    fontWeight: 950,
    fontSize: 12,
  },
  img: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  },
  title: {
    fontSize: 11,
    fontWeight: 950,
    color: "#111827",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  sub: {
    fontSize: 10,
    fontWeight: 800,
    color: "#94a3b8",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fileLabel: {
    fontSize: 11,
    fontWeight: 900,
    color: "#475569",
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

export function StudioAssetPanel({
  projectId,
  scene,
  artboardId,
  layerId,
  selectedObject,
  onInserted,
}: StudioAssetPanelProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKind>("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const assets =
    useLiveQuery<StudioAsset[]>(async () => {
      if (query.trim()) {
        const found = await searchAssets(projectId, query.trim());
        return filter === "all"
          ? found
          : found.filter((asset) => asset.kind === filter);
      }

      return listAssets(projectId, filter === "all" ? {} : { kind: filter });
    }, [projectId, query, filter]) ?? [];

  const grouped = useMemo(
    () =>
      assets.reduce<Record<string, StudioAsset[]>>((acc, asset) => {
        const key = asset.kind;
        (acc[key] ??= []).push(asset);
        return acc;
      }, {}),
    [assets],
  );

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);

    for (const file of files) {
      const dataUrl = await fileToDataUrl(file);

      await createAssetFromDataUrl({
        projectId,
        file: {
            name: file.name,
            type: file.type || "application/octet-stream",
            size: file.size,
        },
        dataUrl,
        kind: assetKindFromMimeType(file.type || file.name),
        });
    }

    event.currentTarget.value = "";
  }

  async function place(asset: StudioAsset) {
    setBusyId(asset.localId);

    try {
      const object = await createObjectFromAsset({
        projectId,
        sceneId: scene.localId,
        artboardId: artboardId ?? null,
        layerId: layerId ?? null,
        assetId: asset.localId,
        x: 90,
        y: 90,
      });

      if (object?.localId) onInserted?.(object.localId);
    } finally {
      setBusyId(null);
    }
  }

  async function replaceSelected(asset: StudioAsset) {
    if (!selectedObject) return;

    setBusyId(asset.localId);

    try {
      await studioDb.canvasObjects.update(selectedObject.localId, {
        assetId: asset.localId,
        updatedAt: Date.now(),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function copy(asset: StudioAsset) {
    setBusyId(asset.localId);

    try {
      await duplicateAsset(asset.localId);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(asset: StudioAsset) {
    setBusyId(asset.localId);

    try {
      await softDeleteAsset(asset.localId);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Panel
      title="Assets"
      subtitle={`${assets.length} item${assets.length === 1 ? "" : "s"}`}
      bodyStyle={s.grid}
      actions={
        <label style={{ ...s.fileLabel, cursor: "pointer" }}>
          Upload
          <input
            type="file"
            multiple
            onChange={handleUpload}
            style={{ display: "none" }}
          />
        </label>
      }
    >
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        style={s.search}
        placeholder="Search assets..."
      />

      <div style={s.tabs}>
        {FILTERS.map((kind) => (
          <StudioButton
            key={kind}
            tone={filter === kind ? "dark" : "mini"}
            onClick={() => setFilter(kind)}
          >
            {kind === "all" ? "All" : kind}
          </StudioButton>
        ))}
      </div>

      {Object.keys(grouped).length ? (
        Object.entries(grouped).map(([kind, items]) => (
          <section key={kind} style={s.grid}>
            <div style={s.groupTitle}>
              {STUDIO_ASSET_KIND_LABELS[kind as StudioAssetKind] ?? kind}
            </div>

            {items.map((asset) => (
              <AssetCard
                key={asset.localId}
                asset={asset}
                busy={busyId === asset.localId}
                selectedObject={selectedObject}
                onPlace={place}
                onReplace={replaceSelected}
                onCopy={copy}
                onDelete={remove}
              />
            ))}
          </section>
        ))
      ) : (
        <div style={s.empty}>No assets found.</div>
      )}
    </Panel>
  );
}

function AssetCard({
  asset,
  busy,
  selectedObject,
  onPlace,
  onReplace,
  onCopy,
  onDelete,
}: {
  asset: StudioAsset;
  busy: boolean;
  selectedObject?: StudioCanvasObject | null;
  onPlace: (asset: StudioAsset) => void;
  onReplace: (asset: StudioAsset) => void;
  onCopy: (asset: StudioAsset) => void;
  onDelete: (asset: StudioAsset) => void;
}) {
  const usages = useLiveQuery(() => countAssetUsages(asset.localId), [
    asset.localId,
  ]) ?? 0;

  return (
    <div style={{ ...s.card, opacity: busy ? 0.65 : 1 }}>
      <div style={s.preview}>
        {isPreviewableImage(asset) ? (
          <img src={asset.dataUrl} alt={asset.name} style={s.img} />
        ) : (
          asset.kind.toUpperCase()
        )}
      </div>

      <div style={s.title}>{asset.name}</div>

      <div style={s.sub}>
        {asset.mimeType} · {formatBytes(asset.sizeBytes)} · {usages} use
        {usages === 1 ? "" : "s"}
      </div>

      <Row>
        <StudioButton tone="tiny" onClick={() => onPlace(asset)} disabled={busy}>
          Place
        </StudioButton>
        <StudioButton
          tone="tiny"
          onClick={() => onReplace(asset)}
          disabled={busy || !selectedObject}
        >
          Replace
        </StudioButton>
        <StudioButton tone="tiny" onClick={() => onCopy(asset)} disabled={busy}>
          Copy
        </StudioButton>
        <StudioButton tone="tiny" onClick={() => onDelete(asset)} disabled={busy}>
          Delete
        </StudioButton>
      </Row>
    </div>
  );
}

function isPreviewableImage(asset: StudioAsset) {
  return (
    Boolean(asset.dataUrl) &&
    (asset.mimeType.startsWith("image/") ||
      asset.kind === "image" ||
      asset.kind === "svg" ||
      asset.kind === "icon")
  );
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default StudioAssetPanel;
