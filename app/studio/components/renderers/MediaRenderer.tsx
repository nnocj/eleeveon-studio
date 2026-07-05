"use client";

import type { CSSProperties } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type {
  StudioAsset,
  StudioCanvasObject,
} from "../../../../lib/studio/types";

export interface MediaRendererProps {
  object: StudioCanvasObject;
}

const s: Record<string, CSSProperties> = {
  wrap: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    boxSizing: "border-box",
    background: "#f8fafc",
    color: "#334155",
  },
  center: {
    width: "100%",
    height: "100%",
    display: "grid",
    placeItems: "center",
    boxSizing: "border-box",
    overflow: "hidden",
    padding: 10,
    textAlign: "center",
  },
  media: {
    width: "100%",
    height: "100%",
    display: "block",
  },
  placeholder: {
    width: "100%",
    height: "100%",
    display: "grid",
    placeItems: "center",
    padding: 12,
    boxSizing: "border-box",
    background: "#f8fafc",
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: 900,
    textAlign: "center",
  },
  placeholderTitle: {
    color: "#475569",
    fontSize: 12,
    fontWeight: 950,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: "100%",
  },
  placeholderSub: {
    marginTop: 4,
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: 800,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: "100%",
  },
  audioCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e2e8f0",
    background: "#ffffff",
    padding: 10,
    boxSizing: "border-box",
    boxShadow: "0 12px 28px rgba(15, 23, 42, 0.10)",
  },
  audioTitle: {
    marginBottom: 8,
    fontSize: 12,
    fontWeight: 950,
    color: "#475569",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fileCard: {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 12,
    boxSizing: "border-box",
    background: "#ffffff",
    color: "#475569",
    textAlign: "center",
  },
  fileIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    display: "grid",
    placeItems: "center",
    background: "#fef3c7",
    color: "#92400e",
    fontSize: 20,
    fontWeight: 950,
  },
  embedFrame: {
    width: "100%",
    height: "100%",
    borderWidth: 0,
    background: "#ffffff",
  },
  modelBox: {
    width: "100%",
    height: "100%",
    display: "grid",
    placeItems: "center",
    background: "linear-gradient(135deg, #f8fafc, #e0f2fe)",
    color: "#0369a1",
    textAlign: "center",
    padding: 12,
    boxSizing: "border-box",
  },
};

export function MediaRenderer({ object }: MediaRendererProps) {
  const asset = useLiveQuery<StudioAsset | null>(async () => {
    if (!object.assetId) return null;
    return (await studioDb.assets.get(object.assetId)) ?? null;
  }, [object.assetId]);

  if (object.kind === "embed") {
    return <EmbedObject object={object} />;
  }

  if (object.kind === "model3d") {
    return <ModelObject object={object} asset={asset} />;
  }

  if (!object.assetId) {
    return <InlineMediaFallback object={object} />;
  }

  if (asset === undefined) {
    return <MediaPlaceholder label="Loading asset..." sub={object.kind} />;
  }

  if (!asset) {
    return <MediaPlaceholder label="Missing asset" sub={object.assetId} />;
  }

  return <AssetMediaView object={object} asset={asset} />;
}

export function AssetMediaView({
  object,
  asset,
}: {
  object: StudioCanvasObject;
  asset: StudioAsset;
}) {
  const mime = asset.mimeType ?? "";
  const src = asset.dataUrl || object.metadata?.src;

  if (asset.kind === "image" || asset.kind === "svg" || asset.kind === "icon" || mime.startsWith("image/")) {
    if (!src || typeof src !== "string") {
      return <MediaPlaceholder label={asset.name} sub="No image data" />;
    }

    return (
      <img
        src={src}
        alt={asset.name || object.name || "Studio media"}
        style={{ ...s.media, objectFit: mediaFit(object) }}
        draggable={false}
      />
    );
  }

  if (asset.kind === "video" || mime.startsWith("video/")) {
    if (!src || typeof src !== "string") {
      return <MediaPlaceholder label={asset.name} sub="No video data" />;
    }

    return (
      <video
        src={src}
        style={{ ...s.media, objectFit: mediaFit(object) }}
        controls={object.metadata?.controls !== false}
        autoPlay={object.metadata?.autoPlay === true}
        muted={object.metadata?.muted === true}
        loop={object.metadata?.loop === true}
        playsInline
      />
    );
  }

  if (asset.kind === "audio" || mime.startsWith("audio/")) {
    if (!src || typeof src !== "string") {
      return <MediaPlaceholder label={asset.name} sub="No audio data" />;
    }

    return (
      <div style={{ ...s.center, background: "#f8fafc" }}>
        <div style={s.audioCard}>
          <div style={s.audioTitle}>{asset.name || object.name || "Audio"}</div>
          <audio
            src={src}
            controls={object.metadata?.controls !== false}
            autoPlay={object.metadata?.autoPlay === true}
            loop={object.metadata?.loop === true}
            style={{ width: "100%" }}
          />
        </div>
      </div>
    );
  }

  if (asset.kind === "html") {
    return <HtmlAssetPreview object={object} asset={asset} />;
  }

  if (asset.kind === "pdf") {
    return <DocumentAssetPreview object={object} asset={asset} icon="PDF" />;
  }

  if (asset.kind === "docx" || asset.kind === "document") {
    return <DocumentAssetPreview object={object} asset={asset} icon="DOC" />;
  }

  if (asset.kind === "xlsx" || asset.kind === "spreadsheet" || asset.kind === "csv") {
    return <DocumentAssetPreview object={object} asset={asset} icon="XLS" />;
  }

  if (asset.kind === "pptx" || asset.kind === "presentation") {
    return <DocumentAssetPreview object={object} asset={asset} icon="PPT" />;
  }

  if (asset.kind === "json") {
    return <DocumentAssetPreview object={object} asset={asset} icon="JSON" />;
  }

  if (asset.kind === "codePackage") {
    return <DocumentAssetPreview object={object} asset={asset} icon="ZIP" />;
  }

  if (asset.kind === "model3d") {
    return <ModelObject object={object} asset={asset} />;
  }

  return <DocumentAssetPreview object={object} asset={asset} icon={asset.kind.toUpperCase().slice(0, 4)} />;
}

function InlineMediaFallback({ object }: { object: StudioCanvasObject }) {
  const src = object.metadata?.src;
  const label = object.name || object.kind;

  if (typeof src === "string" && object.kind === "image") {
    return (
      <img
        src={src}
        alt={label}
        style={{ ...s.media, objectFit: mediaFit(object) }}
        draggable={false}
      />
    );
  }

  if (typeof src === "string" && object.kind === "video") {
    return <video src={src} style={{ ...s.media, objectFit: mediaFit(object) }} controls playsInline />;
  }

  if (typeof src === "string" && object.kind === "audio") {
    return (
      <div style={{ ...s.center, background: "#f8fafc" }}>
        <div style={s.audioCard}>
          <div style={s.audioTitle}>{label}</div>
          <audio src={src} controls style={{ width: "100%" }} />
        </div>
      </div>
    );
  }

  if (object.kind === "icon" || object.kind === "sprite") {
    return (
      <div style={{ ...s.center, background: object.fill ?? "#f8fafc", color: object.stroke ?? "#475569" }}>
        <div style={{ fontSize: Math.max(18, Math.min(object.width, object.height) * 0.32), fontWeight: 950 }}>
          {object.text || object.name || (object.kind === "sprite" ? "●" : "◆")}
        </div>
      </div>
    );
  }

  return <MediaPlaceholder label={label} sub="No asset attached" />;
}

function EmbedObject({ object }: { object: StudioCanvasObject }) {
  const html = object.metadata?.embedHtml ?? object.metadata?.previewHtml;
  const url = object.metadata?.url ?? object.linkData?.url ?? object.text;

  if (typeof html === "string" && html.trim()) {
    return (
      <iframe
        title={object.name || "Embed"}
        srcDoc={html}
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        style={s.embedFrame}
      />
    );
  }

  if (typeof url === "string" && isSafeEmbedUrl(url)) {
    return (
      <iframe
        title={object.name || "Embed"}
        src={url}
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        style={s.embedFrame}
      />
    );
  }

  return <MediaPlaceholder label={object.name || "Embed"} sub="Add embed HTML or a safe URL" />;
}

function HtmlAssetPreview({
  object,
  asset,
}: {
  object: StudioCanvasObject;
  asset: StudioAsset;
}) {
  const html =
    (typeof asset.metadata?.html === "string" ? asset.metadata.html : null) ??
    (asset.dataUrl?.startsWith("data:text/html") ? asset.dataUrl : null) ??
    (typeof object.metadata?.previewHtml === "string" ? object.metadata.previewHtml : null);

  if (html && html.startsWith("data:text/html")) {
    return (
      <iframe
        title={asset.name || object.name || "HTML preview"}
        src={html}
        sandbox="allow-scripts allow-same-origin"
        style={s.embedFrame}
      />
    );
  }

  if (html) {
    return (
      <iframe
        title={asset.name || object.name || "HTML preview"}
        srcDoc={html}
        sandbox="allow-scripts allow-same-origin"
        style={s.embedFrame}
      />
    );
  }

  return <DocumentAssetPreview object={object} asset={asset} icon="HTML" />;
}

function DocumentAssetPreview({
  object,
  asset,
  icon,
}: {
  object: StudioCanvasObject;
  asset: StudioAsset;
  icon: string;
}) {
  return (
    <div style={s.fileCard}>
      <div style={s.fileIcon}>{icon}</div>
      <div style={s.placeholderTitle}>{asset.name || object.name || "File"}</div>
      <div style={s.placeholderSub}>{asset.mimeType || asset.kind}</div>
    </div>
  );
}

function ModelObject({
  object,
  asset,
}: {
  object: StudioCanvasObject;
  asset?: StudioAsset | null;
}) {
  const title = asset?.name || object.name || "3D Object";
  const sub = asset ? asset.kind : object.assetId ? "Loading 3D asset..." : "No 3D asset attached";

  return (
    <div style={s.modelBox}>
      <div>
        <div style={{ fontSize: 34, fontWeight: 950, lineHeight: 1 }}>◈</div>
        <div style={{ marginTop: 8, fontSize: 12, fontWeight: 950 }}>{title}</div>
        <div style={{ marginTop: 4, fontSize: 10, fontWeight: 800, color: "#0284c7" }}>{sub}</div>
      </div>
    </div>
  );
}

function MediaPlaceholder({ label, sub }: { label: string; sub?: string }) {
  return (
    <div style={s.placeholder}>
      <div style={{ minWidth: 0, maxWidth: "100%" }}>
        <div style={s.placeholderTitle}>{label}</div>
        {sub ? <div style={s.placeholderSub}>{sub}</div> : null}
      </div>
    </div>
  );
}

function mediaFit(object: StudioCanvasObject): CSSProperties["objectFit"] {
  const fit = object.metadata?.objectFit;
  if (
    fit === "contain" ||
    fit === "cover" ||
    fit === "fill" ||
    fit === "scale-down" ||
    fit === "none"
  ) {
    return fit;
  }

  if (object.kind === "icon" || object.kind === "model3d") return "contain";
  return "cover";
}

function isSafeEmbedUrl(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export default MediaRenderer;
