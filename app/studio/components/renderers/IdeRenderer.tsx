"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type {
  StudioAsset,
  StudioCanvasObject,
  StudioCodeLanguage,
  StudioIdeAssetData,
  StudioIdeConsoleEntry,
  StudioIdeFile,
  StudioIdeRunStatus,
} from "../../../../lib/studio/types";

export interface IdeRendererProps {
  object: StudioCanvasObject;
}

const s: Record<string, CSSProperties> = {
  shell: {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    boxSizing: "border-box",
    background: "#0f172a",
    color: "#e2e8f0",
    fontFamily:
      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, monospace",
    fontSize: 11,
  },
  header: {
    flex: "0 0 auto",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: "7px 9px",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "rgba(148, 163, 184, 0.22)",
    background: "rgba(2, 6, 23, 0.74)",
    minWidth: 0,
  },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: 950,
    color: "#f8fafc",
  },
  status: {
    flex: "0 0 auto",
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    padding: "3px 7px",
    background: "rgba(148, 163, 184, 0.16)",
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: 900,
  },
  body: {
    flex: "1 1 auto",
    minHeight: 0,
    display: "grid",
    gridTemplateColumns: "minmax(92px, 0.25fr) minmax(0, 1fr)",
    overflow: "hidden",
  },
  sidebar: {
    minWidth: 0,
    borderRightWidth: 1,
    borderRightStyle: "solid",
    borderRightColor: "rgba(148, 163, 184, 0.18)",
    background: "rgba(15, 23, 42, 0.88)",
    overflow: "hidden",
  },
  sideTitle: {
    padding: "7px 8px 4px",
    color: "#94a3b8",
    fontSize: 9,
    fontWeight: 950,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  fileItem: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    minWidth: 0,
    padding: "5px 8px",
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: 800,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fileDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    flex: "0 0 auto",
  },
  editor: {
    minWidth: 0,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  editorTop: {
    flex: "0 0 auto",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: "5px 8px",
    background: "rgba(15, 23, 42, 0.65)",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "rgba(148, 163, 184, 0.16)",
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: 900,
    minWidth: 0,
  },
  code: {
    flex: "1 1 auto",
    margin: 0,
    padding: 10,
    overflow: "hidden",
    color: "#e2e8f0",
    whiteSpace: "pre-wrap",
    tabSize: 2,
  },
  lower: {
    flex: "0 0 auto",
    maxHeight: "38%",
    minHeight: 42,
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "rgba(148, 163, 184, 0.18)",
    overflow: "hidden",
  },
  panel: {
    minWidth: 0,
    minHeight: 0,
    overflow: "hidden",
    borderRightWidth: 1,
    borderRightStyle: "solid",
    borderRightColor: "rgba(148, 163, 184, 0.14)",
  },
  panelTitle: {
    padding: "5px 7px",
    color: "#94a3b8",
    background: "rgba(2, 6, 23, 0.42)",
    fontSize: 9,
    fontWeight: 950,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  panelBody: {
    padding: 7,
    overflow: "hidden",
    color: "#cbd5e1",
    fontSize: 10,
    lineHeight: 1.35,
  },
  previewFrame: {
    width: "100%",
    height: "100%",
    borderWidth: 0,
    background: "#ffffff",
  },
  empty: {
    width: "100%",
    height: "100%",
    display: "grid",
    placeItems: "center",
    padding: 12,
    boxSizing: "border-box",
    background: "#0f172a",
    color: "#94a3b8",
    textAlign: "center",
    fontSize: 12,
    fontWeight: 900,
  },
  testRow: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
    marginBottom: 4,
  },
  testBadge: {
    flex: "0 0 auto",
    borderRadius: 999,
    padding: "2px 5px",
    background: "rgba(37, 99, 235, 0.18)",
    color: "#93c5fd",
    fontSize: 9,
    fontWeight: 950,
  },
};

export function IdeRenderer({ object }: IdeRendererProps) {
  const asset = useLiveQuery<StudioAsset | null>(async () => {
    if (!object.assetId) return null;
    return (await studioDb.assets.get(object.assetId)) ?? null;
  }, [object.assetId]);

  if (asset === undefined) {
    return <EmptyIde title={object.name || "Code Lab"} subtitle="Loading IDE asset..." />;
  }

  if (asset?.ideData) {
    return <IdeAssetPreview object={object} asset={asset} ide={asset.ideData} />;
  }

  const fallbackIde = createFallbackIde(object);
  return <IdeAssetPreview object={object} ide={fallbackIde} />;
}

export function IdeAssetPreview({
  object,
  asset,
  ide,
}: {
  object: StudioCanvasObject;
  asset?: StudioAsset;
  ide: StudioIdeAssetData;
}) {
  const visibleFiles = useMemo(
    () => ide.starterFiles.filter((file) => !file.hidden).sort((a, b) => a.orderIndex - b.orderIndex),
    [ide.starterFiles],
  );

  const activeFile =
    visibleFiles.find((file) => file.id === ide.activeFileId) ??
    visibleFiles[0];

  const runtime = ide.runtime;
  const consoleEntries =
    runtime?.consoleEntries ??
    parseConsoleOutput(ide.consoleOutput) ??
    parseConsoleOutput(object.metadata?.consoleOutput) ??
    [];

  const previewHtml =
    runtime?.previewHtml ??
    ide.previewHtml ??
    (typeof object.metadata?.previewHtml === "string" ? object.metadata.previewHtml : null) ??
    buildBrowserPreviewFromFiles(visibleFiles);

  const status = runtime?.status ?? "idle";

  if (!activeFile) {
    return <EmptyIde title={ide.title || asset?.name || object.name || "Code Lab"} subtitle="No starter files" />;
  }

  return (
    <div style={s.shell}>
      <div style={s.header}>
        <div style={s.title}>{ide.title || asset?.name || object.name || "Code Lab"}</div>
        <div style={s.status}>
          <StatusDot status={status} />
          {statusLabel(status)}
        </div>
      </div>

      <div style={s.body}>
        <aside style={s.sidebar}>
          <div style={s.sideTitle}>Files</div>
          {visibleFiles.slice(0, 12).map((file) => (
            <div
              key={file.id}
              style={{
                ...s.fileItem,
                background:
                  file.id === activeFile.id
                    ? "rgba(245, 158, 11, 0.14)"
                    : "transparent",
                color: file.id === activeFile.id ? "#fde68a" : "#cbd5e1",
              }}
              title={file.name}
            >
              <span
                style={{
                  ...s.fileDot,
                  background: languageColor(file.language),
                }}
              />
              {file.name}
            </div>
          ))}

          {ide.tests?.length ? (
            <>
              <div style={s.sideTitle}>Tests</div>
              {ide.tests.slice(0, 5).map((test, index) => (
                <div key={test.id} style={s.fileItem} title={test.description ?? test.label}>
                  <span style={s.testBadge}>{test.points ?? index + 1}</span>
                  {test.label}
                </div>
              ))}
            </>
          ) : null}
        </aside>

        <main style={s.editor}>
          <div style={s.editorTop}>
            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {activeFile.name}
            </span>
            <span>{activeFile.language}</span>
          </div>

          <pre style={s.code}>{activeFile.content || ide.instructions || "No code yet"}</pre>

          <div style={s.lower}>
            <Panel title="Instructions">
              {ide.instructions || object.text || "Use this code lab to teach, test, and preview code."}
            </Panel>

            {previewHtml ? (
              <PreviewPanel html={previewHtml} />
            ) : (
              <Panel title="Console">
                <ConsoleLines entries={consoleEntries} />
              </Panel>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section style={s.panel}>
      <div style={s.panelTitle}>{title}</div>
      <div style={s.panelBody}>{children}</div>
    </section>
  );
}

function PreviewPanel({ html }: { html: string }) {
  return (
    <section style={{ ...s.panel, borderRightWidth: 0 }}>
      <div style={s.panelTitle}>Preview</div>
      <iframe
        title="IDE preview"
        srcDoc={html}
        sandbox="allow-scripts allow-same-origin"
        style={s.previewFrame}
      />
    </section>
  );
}

function ConsoleLines({ entries }: { entries: StudioIdeConsoleEntry[] }) {
  if (!entries.length) return <>Console ready.</>;

  return (
    <>
      {entries.slice(-8).map((entry) => (
        <div key={entry.id} style={{ color: consoleColor(entry.level), marginBottom: 2 }}>
          [{entry.level}] {entry.message}
        </div>
      ))}
    </>
  );
}

function StatusDot({ status }: { status: StudioIdeRunStatus }) {
  return (
    <span
      style={{
        width: 7,
        height: 7,
        borderRadius: 999,
        background: statusColor(status),
        flex: "0 0 auto",
      }}
    />
  );
}

function EmptyIde({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={s.empty}>
      <div>
        <div style={{ color: "#e2e8f0", fontWeight: 950 }}>{title}</div>
        <div style={{ marginTop: 5, fontSize: 10 }}>{subtitle}</div>
      </div>
    </div>
  );
}

function createFallbackIde(object: StudioCanvasObject): StudioIdeAssetData {
  const language = guessLanguage(object.metadata?.language);
  const code = object.text || defaultCodeForLanguage(language);

  return {
    mode: "playground",
    runMode: language === "html" ? "browser" : language === "javascript" ? "javascript" : "none",
    title: object.name || "Code Lab",
    instructions: "Attach an IDE asset for full starter files, tests, preview, and runtime state.",
    starterFiles: [
      {
        id: `${object.localId}-main`,
        name: defaultFileName(language),
        language,
        content: code,
        orderIndex: 0,
      },
    ],
    activeFileId: `${object.localId}-main`,
    allowRun: false,
    allowReset: false,
  };
}

function buildBrowserPreviewFromFiles(files: StudioIdeFile[]) {
  const htmlFile = files.find((file) => file.language === "html");
  const cssFile = files.find((file) => file.language === "css");
  const jsFile = files.find((file) => file.language === "javascript" || file.language === "typescript");

  if (!htmlFile && !cssFile && !jsFile) return null;

  const html = htmlFile?.content || "<main id=\"app\"></main>";
  const css = cssFile?.content ? `<style>${cssFile.content}</style>` : "";
  const js = jsFile?.content ? `<script>${jsFile.content}</script>` : "";

  if (html.includes("</head>")) {
    return html.replace("</head>", `${css}</head>`).replace("</body>", `${js}</body>`);
  }

  return `<!doctype html><html><head>${css}</head><body>${html}${js}</body></html>`;
}

function parseConsoleOutput(value: unknown): StudioIdeConsoleEntry[] | null {
  if (typeof value !== "string" || !value.trim()) return null;

  return value.split("\n").slice(-12).map((line, index) => ({
    id: `line-${index}`,
    level: "log",
    message: line,
    createdAt: Date.now() + index,
  }));
}

function guessLanguage(value: unknown): StudioCodeLanguage {
  if (
    value === "html" ||
    value === "css" ||
    value === "javascript" ||
    value === "typescript" ||
    value === "python" ||
    value === "java" ||
    value === "cpp" ||
    value === "csharp" ||
    value === "sql" ||
    value === "json" ||
    value === "markdown" ||
    value === "text"
  ) {
    return value;
  }

  return "javascript";
}

function defaultFileName(language: StudioCodeLanguage) {
  const map: Record<StudioCodeLanguage, string> = {
    html: "index.html",
    css: "style.css",
    javascript: "script.js",
    typescript: "main.ts",
    python: "main.py",
    java: "Main.java",
    cpp: "main.cpp",
    csharp: "Program.cs",
    sql: "query.sql",
    json: "data.json",
    markdown: "README.md",
    text: "notes.txt",
  };

  return map[language];
}

function defaultCodeForLanguage(language: StudioCodeLanguage) {
  if (language === "html") return "<h1>Hello Eleeveon Studio</h1>";
  if (language === "python") return "print('Hello Eleeveon Studio')";
  if (language === "css") return "body { font-family: system-ui; }";
  if (language === "json") return "{\n  \"name\": \"Eleeveon Studio\"\n}";
  return "console.log('Hello Eleeveon Studio');";
}

function languageColor(language: StudioCodeLanguage) {
  const map: Record<StudioCodeLanguage, string> = {
    html: "#f97316",
    css: "#3b82f6",
    javascript: "#facc15",
    typescript: "#38bdf8",
    python: "#22c55e",
    java: "#ef4444",
    cpp: "#8b5cf6",
    csharp: "#a855f7",
    sql: "#14b8a6",
    json: "#f59e0b",
    markdown: "#94a3b8",
    text: "#cbd5e1",
  };

  return map[language];
}

function statusColor(status: StudioIdeRunStatus) {
  if (status === "running") return "#f59e0b";
  if (status === "success") return "#22c55e";
  if (status === "failed") return "#ef4444";
  if (status === "stopped") return "#94a3b8";
  return "#64748b";
}

function statusLabel(status: StudioIdeRunStatus) {
  if (status === "running") return "Running";
  if (status === "success") return "Passed";
  if (status === "failed") return "Failed";
  if (status === "stopped") return "Stopped";
  return "Idle";
}

function consoleColor(level: StudioIdeConsoleEntry["level"]) {
  if (level === "error") return "#fca5a5";
  if (level === "warn") return "#fde68a";
  if (level === "result") return "#86efac";
  if (level === "info") return "#93c5fd";
  return "#cbd5e1";
}

export default IdeRenderer;
