"use client";

import type { CSSProperties, Dispatch, SetStateAction } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../lib/studio/db";
import { defaultsForKind } from "../../../lib/studio/modules";
import {
  createScene,
  getProject,
  listArtboardObjects,
  listSceneArtboards,
  listScenes,
  setActiveArtboard,
  setActiveScene,
} from "../../../lib/studio/local";
import type {
  StudioArtboard,
  StudioCanvasObject,
  StudioLayer,
  StudioProject,
  StudioScene,
} from "../../../lib/studio/types";
import {
  runSceneInteractionEvent,
  startStudioRuntime,
  type StudioRuntimeState,
} from "./runtime/interactionRunner";
import { StudioCanvas } from "./StudioCanvas";
import { StudioTopbar } from "./StudioTopbar";
import { Panel, StudioButton } from "./panels/StudioPanels";
import { StudioAlignmentPanel } from "./panels/StudioAlignmentPanel";
import { StudioArtboardPanel } from "./panels/StudioArtboardPanel";
import { StudioAssetPanel } from "./panels/StudioAssetPanel";
import { StudioChartPanel } from "./panels/StudioChartPanel";
import { StudioComponentsPanel } from "./panels/StudioComponentsPanel";
import { StudioHistoryPanel } from "./panels/StudioHistoryPanel";
import { StudioIdePanel } from "./panels/StudioIdePanel";
import { StudioImportExportPanel } from "./panels/StudioImportExportPanel";
import { StudioInsertPanel } from "./panels/StudioInsertPanel";
import { StudioInspector } from "./StudioInspector";
import { StudioInteractionPanel } from "./panels/StudioInteractionPanel";
import { StudioLayersPanel } from "./panels/StudioLayersPanel";
import { StudioModulesPanel } from "./panels/StudioModulesPanel";
import { StudioSceneList } from "./StudioSceneList";
import { StudioTablePanel } from "./panels/StudioTablePanel";
import { StudioTimeline } from "./StudioTimeline";
import { StudioVariablesPanel } from "./panels/StudioVariablesPanel";

export interface StudioWorkspaceProps {
  project: StudioProject;
  onBack: () => void;
}

type LeftTab = "scenes" | "artboards" | "layers" | "insert" | "align";

type RightTab =
  | "inspect"
  | "assets"
  | "actions"
  | "modules"
  | "variables"
  | "components"
  | "history";

type BottomTab =
  | "timeline"
  | "tables"
  | "charts"
  | "ide"
  | "importExport"
  | "objects"
  | "stats";

const s: Record<string, CSSProperties> = {
  workspace: {
    height: "100vh",
    display: "grid",
    gridTemplateRows: "54px minmax(0, 1fr)",
    overflow: "hidden",
    background: "#f8fafc",
  },
  grid: {
    minHeight: 0,
    display: "grid",
    gap: 10,
    padding: 10,
    boxSizing: "border-box",
  },
  side: {
    minHeight: 0,
    overflow: "auto",
    display: "grid",
    alignContent: "start",
    gap: 10,
    scrollbarWidth: "thin",
  },
  center: {
    minWidth: 0,
    minHeight: 0,
    display: "grid",
    gridTemplateRows: "minmax(0, 1fr)",
    position: "relative",
  },
  tabs: {
    display: "flex",
    gap: 6,
    overflowX: "auto",
    paddingBottom: 2,
    scrollbarWidth: "thin",
  },
  floating: {
    position: "absolute",
    left: "50%",
    top: 10,
    transform: "translateX(-50%)",
    zIndex: 4,
    display: "flex",
    gap: 6,
    padding: 6,
    borderRadius: 999,
    background: "rgba(255,255,255,.88)",
    boxShadow: "0 10px 30px rgba(15,23,42,.10)",
    backdropFilter: "blur(14px)",
  },
  playBadge: {
    position: "absolute",
    left: 14,
    top: 14,
    zIndex: 5,
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    padding: "7px 10px",
    background: "rgba(17, 24, 39, 0.9)",
    color: "#ffffff",
    fontSize: 11,
    fontWeight: 950,
    boxShadow: "0 12px 30px rgba(15,23,42,.18)",
    pointerEvents: "none",
  },
  playDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    background: "#22c55e",
  },
  previewSide: {
    minHeight: 0,
    overflow: "auto",
    display: "grid",
    alignContent: "start",
    gap: 10,
    scrollbarWidth: "thin",
    borderRadius: 16,
    background: "rgba(255,255,255,0.62)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(226,232,240,0.85)",
    padding: 8,
    boxSizing: "border-box",
    backdropFilter: "blur(14px)",
  },
  emptyWrap: {
    padding: 12,
    minHeight: 0,
    overflow: "auto",
  },
  note: {
    margin: "0 0 12px",
    color: "#64748b",
    fontSize: 13,
    lineHeight: 1.5,
  },
  bottom: {
    minWidth: 0,
    minHeight: 0,
    display: "grid",
    gridTemplateRows: "auto minmax(0, 1fr)",
    gap: 6,
  },
  objectMiniList: {
    height: "100%",
    overflow: "auto",
    display: "grid",
    alignContent: "start",
    gap: 6,
  },
  objectRow: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    background: "#fff",
    borderRadius: 10,
    padding: "6px 8px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
    cursor: "pointer",
  },
  objectRowActive: {
    borderColor: "#f59e0b",
    background: "#fffbeb",
  },
  objectName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: "#334155",
    fontSize: 11,
    fontWeight: 900,
  },
  objectKind: {
    flex: "0 0 auto",
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: 900,
  },
  statGrid: {
    height: "100%",
    display: "grid",
    gridTemplateColumns: "repeat(4,minmax(0,1fr))",
    gap: 8,
  },
  statCard: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    background: "#fff",
    borderRadius: 12,
    padding: 10,
    minWidth: 0,
  },
  statValue: {
    fontSize: 18,
    fontWeight: 950,
    color: "#111827",
  },
  statLabel: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: 900,
    color: "#94a3b8",
    textTransform: "uppercase",
    letterSpacing: 0.35,
  },
};

export function StudioWorkspace({
  project: initialProject,
  onBack,
}: StudioWorkspaceProps) {
  const [fallbackProject, setFallbackProject] = useState(initialProject);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [showTimeline, setShowTimeline] = useState(true);
  const [leftTab, setLeftTab] = useState<LeftTab>("scenes");
  const [rightTab, setRightTab] = useState<RightTab>("inspect");
  const [bottomTab, setBottomTab] = useState<BottomTab>("timeline");
  const [refreshKey, setRefreshKey] = useState(0);
  const [isCreatingScene, setIsCreatingScene] = useState(false);

  /**
   * Preview / Play mode.
   *
   * Edit mode:
   * - click selects
   * - drag moves
   * - double-click can edit text
   *
   * Preview mode:
   * - click/double-click dispatch runtime interactions
   * - editor selection/dragging should be disabled by StudioCanvasObject
   */
  const [previewMode, setPreviewMode] = useState(false);
  const [showPreviewScenes, setShowPreviewScenes] = useState(true);
  const [runtimeState, setRuntimeState] = useState<StudioRuntimeState | null>(null);

  useEffect(() => {
    setFallbackProject(initialProject);
  }, [initialProject]);

  /**
   * Reset editor/runtime state only when the actual project changes.
   *
   * Important:
   * setActiveScene() updates the project record. That can create a new
   * initialProject object even though we are still inside the same project.
   * If preview state resets on every initialProject object change, clicking a
   * scene inside Preview mode incorrectly drops the user back into edit mode.
   */
  useEffect(() => {
    setSelectedObjectId(null);
    setSelectedLayerId(null);
    setPreviewMode(false);
    setShowPreviewScenes(true);
    setRuntimeState(null);
  }, [initialProject.localId]);

  const project =
    useLiveQuery(
      async () => (await getProject(initialProject.localId)) ?? null,
      [initialProject.localId, refreshKey],
    ) ?? fallbackProject;

  const scenes =
    useLiveQuery(
      async () => listScenes(initialProject.localId),
      [initialProject.localId, refreshKey],
    ) ?? [];

  const activeScene = useMemo(
    () =>
      scenes.find((scene) => scene.localId === project.activeSceneId) ??
      scenes[0] ??
      null,
    [project.activeSceneId, scenes],
  );

  const artboards =
    useLiveQuery(
      async () => (activeScene ? listSceneArtboards(activeScene.localId) : []),
      [activeScene?.localId, refreshKey],
    ) ?? [];

  const activeArtboard = useMemo(
    () =>
      activeScene
        ? artboards.find((artboard) => artboard.localId === project.activeArtboardId) ??
          artboards[0] ??
          null
        : null,
    [activeScene, artboards, project.activeArtboardId],
  );

  const layers =
    useLiveQuery<StudioLayer[]>(async () => {
      if (!activeScene) return [];

      const rows = await studioDb.layers
        .where("sceneId")
        .equals(activeScene.localId)
        .toArray();

      return rows
        .filter(
          (layer) =>
            !layer.isDeleted &&
            (!activeArtboard?.localId ||
              (layer.artboardId ?? null) === activeArtboard.localId),
        )
        .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
    }, [activeScene?.localId, activeArtboard?.localId, refreshKey]) ?? [];

  const objects =
    useLiveQuery<StudioCanvasObject[]>(async () => {
      if (!activeScene) return [];
      if (activeArtboard?.localId) return listArtboardObjects(activeArtboard.localId);

      const rows = await studioDb.canvasObjects
        .where("sceneId")
        .equals(activeScene.localId)
        .toArray();

      return rows.filter((object) => !object.isDeleted);
    }, [activeScene?.localId, activeArtboard?.localId, refreshKey]) ?? [];

  const selectedObject = useMemo(
    () =>
      selectedObjectId
        ? objects.find((object) => object.localId === selectedObjectId) ?? null
        : null,
    [objects, selectedObjectId],
  );

  const selectedLayer = useMemo(
    () =>
      selectedLayerId
        ? layers.find((layer) => layer.localId === selectedLayerId) ?? null
        : null,
    [layers, selectedLayerId],
  );

  const visibleObjects = useMemo(
    () => objects.filter((object) => !object.hidden && object.visibility !== "hidden"),
    [objects],
  );

  const defaults = defaultsForKind(project.kind);

  const refresh = useCallback(async () => {
    setRefreshKey((value) => value + 1);
  }, []);

  const handleRuntimeSceneChange = useCallback(
    async (sceneId: string) => {
      await setActiveScene(sceneId);
      setSelectedObjectId(null);
      setSelectedLayerId(null);
      setPreviewMode(true);
      setFocusMode(false);
      setLeftTab("scenes");
      await refresh();
    },
    [refresh],
  );

  const handleStartPreview = useCallback(async () => {
    if (!activeScene) return;

    setFocusMode(false);
    setShowPreviewScenes(true);
    setShowTimeline(false);
    setLeftTab("scenes");
    setSelectedObjectId(null);
    setSelectedLayerId(null);
    setPreviewMode(true);

    const result = await startStudioRuntime({
      projectId: project.localId,
      sceneId: activeScene.localId,
      persist: false,
      onSceneChange: handleRuntimeSceneChange,
      onAfterRun: async (runtimeResult) => {
        setRuntimeState(runtimeResult.state);
      },
    });

    setRuntimeState(result.state);
  }, [activeScene, handleRuntimeSceneChange, project.localId]);

  const handleStopPreview = useCallback(async () => {
    if (runtimeState && activeScene) {
      await runSceneInteractionEvent({
        projectId: project.localId,
        sceneId: activeScene.localId,
        trigger: "sceneEnd",
        state: runtimeState,
        persist: false,
        onSceneChange: handleRuntimeSceneChange,
        onAfterRun: async (runtimeResult) => {
          setRuntimeState(runtimeResult.state);
        },
      });
    }

    setPreviewMode(false);
    setShowPreviewScenes(true);
    setRuntimeState(null);
  }, [activeScene, handleRuntimeSceneChange, project.localId, runtimeState]);

  const togglePreviewMode = useCallback(async () => {
    if (previewMode) await handleStopPreview();
    else await handleStartPreview();
  }, [handleStartPreview, handleStopPreview, previewMode]);

  const handleSceneChange = useCallback(
    async (sceneId: string) => {
      await setActiveScene(sceneId);
      setSelectedObjectId(null);
      setSelectedLayerId(null);

      if (previewMode) {
        setPreviewMode(true);
        setFocusMode(false);
        setLeftTab("scenes");

        const now = Date.now();
        const nextRuntimeState: StudioRuntimeState | null = runtimeState
          ? {
              ...runtimeState,
              sceneId,
              running: true,
              paused: false,
              updatedAt: now,
            }
          : null;

        setRuntimeState(nextRuntimeState);
      }

      await refresh();
    },
    [previewMode, refresh, runtimeState],
  );

  const handleArtboardChange = useCallback(
    async (artboardId: string) => {
      await setActiveArtboard(artboardId);
      setSelectedObjectId(null);
      setSelectedLayerId(null);
      await refresh();
    },
    [refresh],
  );

  const handleObjectInserted = useCallback((objectId: string) => {
    setSelectedObjectId(objectId);
    setRightTab("inspect");
  }, []);

  const handleLayerSelect = useCallback((layerId: string | null) => {
    setSelectedLayerId(layerId);
  }, []);

  const handleCanvasObjectSelect = useCallback(
    (objectId: string | null) => {
      if (previewMode) return;
      setSelectedObjectId(objectId);
    },
    [previewMode],
  );

  const handleRuntimeStateChange = useCallback(
    (nextState: StudioRuntimeState | null) => {
      setRuntimeState(nextState);
    },
    [],
  );

  const handleCreateFirstScene = useCallback(async () => {
    if (isCreatingScene) return;

    setIsCreatingScene(true);

    try {
      const created = await createScene({
        projectId: project.localId,
        name: `${defaults.singleSceneLabel ?? "Scene"} 1`,
        width: project.width,
        height: project.height,
        makeActive: true,
      });

      if (created?.scene?.localId) await handleSceneChange(created.scene.localId);
      else await refresh();
    } finally {
      setIsCreatingScene(false);
    }
  }, [
    defaults.singleSceneLabel,
    handleSceneChange,
    isCreatingScene,
    project.height,
    project.localId,
    project.width,
    refresh,
  ]);

  useEffect(() => {
    if (
      selectedObjectId &&
      !objects.some((object) => object.localId === selectedObjectId)
    ) {
      setSelectedObjectId(null);
    }
  }, [objects, selectedObjectId]);

  useEffect(() => {
    if (
      selectedLayerId &&
      !layers.some((layer) => layer.localId === selectedLayerId)
    ) {
      setSelectedLayerId(null);
    }
  }, [layers, selectedLayerId]);

  useEffect(() => {
    if (selectedObject?.layerId && selectedObject.layerId !== selectedLayerId) {
      setSelectedLayerId(selectedObject.layerId);
    }
  }, [selectedObject?.layerId, selectedLayerId]);

  /**
   * If the active scene changes from outside this component while preview is on,
   * keep runtime state aligned.
   */
  useEffect(() => {
    if (!previewMode || !activeScene || !runtimeState) return;
    if (runtimeState.sceneId === activeScene.localId) return;

    setRuntimeState({
      ...runtimeState,
      sceneId: activeScene.localId,
      updatedAt: Date.now(),
    });
  }, [activeScene, previewMode, runtimeState]);

  if (!project || project.isDeleted) {
    return (
      <UnavailableProject
        project={fallbackProject}
        focusMode={focusMode}
        setFocusMode={setFocusMode}
        showTimeline={showTimeline}
        setShowTimeline={setShowTimeline}
        onBack={onBack}
      />
    );
  }

  if (!activeScene) {
    return (
      <StartProject
        project={project}
        focusMode={focusMode}
        setFocusMode={setFocusMode}
        showTimeline={showTimeline}
        setShowTimeline={setShowTimeline}
        onBack={onBack}
        label={defaults.singleSceneLabel ?? "scene"}
        creating={isCreatingScene}
        onCreate={() => void handleCreateFirstScene()}
      />
    );
  }

  const showLeftSidebar = previewMode ? showPreviewScenes : !focusMode;
  const showRightSidebar = !previewMode && !focusMode;
  const showBottomPanel = showTimeline && !previewMode;
  const leftColumn = previewMode ? "minmax(190px,250px)" : "minmax(220px,270px)";
  const gridTemplateColumns = focusMode
    ? "minmax(0,1fr)"
    : showLeftSidebar && showRightSidebar
      ? `${leftColumn} minmax(0,1fr) minmax(255px,330px)`
      : showLeftSidebar
        ? `${leftColumn} minmax(0,1fr)`
        : showRightSidebar
          ? `minmax(0,1fr) minmax(255px,330px)`
          : "minmax(0,1fr)";

  const canvasColumn = showLeftSidebar ? "2" : "1";
  const timelineColumn = showLeftSidebar ? "2" : "1";

  return (
    <section style={s.workspace}>
      <StudioTopbar
        project={project}
        focusMode={focusMode}
        setFocusMode={setFocusMode}
        showTimeline={showTimeline}
        setShowTimeline={setShowTimeline}
        onBack={onBack}
      />

      <div
        style={{
          ...s.grid,
          gridTemplateColumns,
          gridTemplateRows: showBottomPanel ? "minmax(0,1fr) 170px" : "minmax(0,1fr)",
        }}
      >
        {showLeftSidebar ? (
          <aside
            style={{
              ...(previewMode ? s.previewSide : s.side),
              gridRow: showBottomPanel ? "1 / 3" : undefined,
            }}
          >
            {previewMode ? (
              <StudioSceneList
                project={project}
                activeScene={activeScene}
                scenes={scenes}
                sceneLabel={defaults.sceneLabel}
                onSceneChange={(sceneId) => void handleSceneChange(sceneId)}
              />
            ) : (
              <>
                <TabStrip
                  tabs={["scenes", "artboards", "layers", "insert", "align"]}
                  active={leftTab}
                  onChange={(tab) => setLeftTab(tab as LeftTab)}
                />

                {leftTab === "scenes" ? (
                  <StudioSceneList
                    project={project}
                    activeScene={activeScene}
                    scenes={scenes}
                    sceneLabel={defaults.sceneLabel}
                    onSceneChange={(sceneId) => void handleSceneChange(sceneId)}
                  />
                ) : null}

                {leftTab === "artboards" ? (
                  <StudioArtboardPanel
                    project={project}
                    activeScene={activeScene}
                    artboards={artboards}
                    activeArtboard={activeArtboard}
                    onArtboardChange={(id) => void handleArtboardChange(id)}
                  />
                ) : null}

                {leftTab === "layers" ? (
                  <StudioLayersPanel
                    project={project}
                    activeScene={activeScene}
                    activeArtboard={activeArtboard}
                    layers={layers}
                    selectedLayerId={selectedLayerId}
                    selectedObjectId={selectedObjectId}
                    onLayerSelect={handleLayerSelect}
                  />
                ) : null}

                {leftTab === "insert" ? (
                  <StudioInsertPanel
                    project={project}
                    scene={activeScene}
                    artboardId={activeArtboard?.localId ?? project.activeArtboardId ?? null}
                    layerId={selectedLayer?.localId ?? null}
                    onInserted={handleObjectInserted}
                  />
                ) : null}

                {leftTab === "align" ? (
                  <StudioAlignmentPanel
                    scene={activeScene}
                    object={selectedObject}
                    selectedObjects={selectedObject ? [selectedObject] : []}
                    onChanged={refresh}
                  />
                ) : null}
              </>
            )}
          </aside>
        ) : null}

        <main style={{ ...s.center, gridColumn: canvasColumn }}>
          <div style={s.floating}>
            <StudioButton
              tone={previewMode ? "dark" : "mini"}
              onClick={() => void togglePreviewMode()}
              title={previewMode ? "Stop preview" : "Start preview"}
            >
              {previewMode ? "■ Stop" : "▶ Play"}
            </StudioButton>

            {previewMode ? (
              <StudioButton
                tone={showPreviewScenes ? "dark" : "mini"}
                onClick={() => setShowPreviewScenes((value) => !value)}
                title={showPreviewScenes ? "Hide scenes panel" : "Show scenes panel"}
              >
                {showPreviewScenes ? "Hide Scenes" : "☰ Scenes"}
              </StudioButton>
            ) : null}

            <StudioButton
              tone={leftTab === "insert" && !focusMode ? "dark" : "mini"}
              onClick={() => {
                if (previewMode) void handleStopPreview();
                setFocusMode(false);
                setLeftTab("insert");
              }}
            >
              + Insert
            </StudioButton>

            <StudioButton
              tone={leftTab === "layers" && !focusMode ? "dark" : "mini"}
              onClick={() => {
                if (previewMode) void handleStopPreview();
                setFocusMode(false);
                setLeftTab("layers");
              }}
            >
              Layers
            </StudioButton>

            <StudioButton
              tone={rightTab === "inspect" && !focusMode ? "dark" : "mini"}
              onClick={() => {
                if (previewMode) void handleStopPreview();
                setFocusMode(false);
                setRightTab("inspect");
              }}
            >
              Inspect
            </StudioButton>
          </div>

          {previewMode ? (
            <div style={s.playBadge}>
              <span style={s.playDot} />
              Preview mode
            </div>
          ) : null}

          <StudioCanvas
            projectId={project.localId}
            scene={activeScene}
            artboard={activeArtboard}
            objects={objects}
            selectedObjectId={selectedObjectId}
            onSelectObject={handleCanvasObjectSelect}
            previewMode={previewMode}
            runtimeState={runtimeState}
            onRuntimeStateChange={handleRuntimeStateChange}
            onRuntimeSceneChange={handleRuntimeSceneChange}
          />
        </main>

        {showRightSidebar ? (
          <aside style={{ ...s.side, gridRow: showBottomPanel ? "1 / 3" : undefined }}>
            <TabStrip
              tabs={[
                "inspect",
                "assets",
                "actions",
                "modules",
                "variables",
                "components",
                "history",
              ]}
              active={rightTab}
              onChange={(tab) => setRightTab(tab as RightTab)}
            />

            {rightTab === "inspect" ? (
              <StudioInspector
                project={project}
                scene={activeScene}
                artboard={activeArtboard}
                layer={selectedLayer}
                object={selectedObject}
                onObjectDeleted={() => setSelectedObjectId(null)}
                onChanged={refresh}
              />
            ) : null}

            {rightTab === "assets" ? (
              <StudioAssetPanel
                projectId={project.localId}
                scene={activeScene}
                artboardId={activeArtboard?.localId ?? project.activeArtboardId ?? null}
                layerId={selectedLayer?.localId ?? null}
                selectedObject={selectedObject}
                onInserted={handleObjectInserted}
              />
            ) : null}

            {rightTab === "actions" ? (
              <StudioInteractionPanel
                projectId={project.localId}
                scene={activeScene}
                object={selectedObject}
                scenes={scenes}
                objects={objects}
              />
            ) : null}

            {rightTab === "modules" ? (
              <StudioModulesPanel project={project} compact />
            ) : null}

            {rightTab === "variables" ? (
              <StudioVariablesPanel
                projectId={project.localId}
                sceneId={activeScene.localId}
              />
            ) : null}

            {rightTab === "components" ? (
              <StudioComponentsPanel
                projectId={project.localId}
                selectedObject={selectedObject}
                onChanged={refresh}
              />
            ) : null}

            {rightTab === "history" ? (
              <StudioHistoryPanel
                projectId={project.localId}
                sceneId={activeScene.localId}
                objectId={selectedObjectId}
              />
            ) : null}
          </aside>
        ) : null}

        {showBottomPanel ? (
          <div style={{ gridColumn: timelineColumn, minWidth: 0, minHeight: 0 }}>
            <div style={s.bottom}>
              <TabStrip
                tabs={[
                  "timeline",
                  "tables",
                  "charts",
                  "ide",
                  "importExport",
                  "objects",
                  "stats",
                ]}
                active={bottomTab}
                onChange={(tab) => setBottomTab(tab as BottomTab)}
              />

              {bottomTab === "timeline" ? (
                <StudioTimeline
                  projectId={project.localId}
                  scene={activeScene}
                  objects={objects}
                  selectedObject={selectedObject}
                  artboardId={activeArtboard?.localId ?? project.activeArtboardId ?? null}
                  onChange={refresh}
                />
              ) : null}

              {bottomTab === "tables" ? (
                <StudioTablePanel object={selectedObject} onChanged={refresh} />
              ) : null}

              {bottomTab === "charts" ? (
                <StudioChartPanel object={selectedObject} onChanged={refresh} />
              ) : null}

              {bottomTab === "ide" ? (
                <StudioIdePanel
                  projectId={project.localId}
                  scene={activeScene}
                  object={selectedObject}
                  onChanged={refresh}
                />
              ) : null}

              {bottomTab === "importExport" ? (
                <StudioImportExportPanel project={project} scene={activeScene} />
              ) : null}

              {bottomTab === "objects" ? (
                <ObjectMiniList
                  objects={objects}
                  selectedObjectId={selectedObjectId}
                  onSelect={setSelectedObjectId}
                  disabled={previewMode}
                />
              ) : null}

              {bottomTab === "stats" ? (
                <WorkspaceStats
                  scenes={scenes}
                  artboards={artboards}
                  layers={layers}
                  objects={objects}
                  visibleObjects={visibleObjects}
                />
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function UnavailableProject({
  project,
  focusMode,
  setFocusMode,
  showTimeline,
  setShowTimeline,
  onBack,
}: {
  project: StudioProject;
  focusMode: boolean;
  setFocusMode: Dispatch<SetStateAction<boolean>>;
  showTimeline: boolean;
  setShowTimeline: Dispatch<SetStateAction<boolean>>;
  onBack: () => void;
}) {
  return (
    <section style={s.workspace}>
      <StudioTopbar
        project={project}
        focusMode={focusMode}
        setFocusMode={setFocusMode}
        showTimeline={showTimeline}
        setShowTimeline={setShowTimeline}
        onBack={onBack}
      />
      <div style={s.emptyWrap}>
        <Panel
          title="Project unavailable"
          subtitle="This project was deleted or could not be loaded."
        >
          <StudioButton tone="soft" onClick={onBack}>
            Back to projects
          </StudioButton>
        </Panel>
      </div>
    </section>
  );
}

function StartProject({
  project,
  focusMode,
  setFocusMode,
  showTimeline,
  setShowTimeline,
  onBack,
  label,
  creating,
  onCreate,
}: {
  project: StudioProject;
  focusMode: boolean;
  setFocusMode: Dispatch<SetStateAction<boolean>>;
  showTimeline: boolean;
  setShowTimeline: Dispatch<SetStateAction<boolean>>;
  onBack: () => void;
  label: string;
  creating: boolean;
  onCreate: () => void;
}) {
  return (
    <section style={s.workspace}>
      <StudioTopbar
        project={project}
        focusMode={focusMode}
        setFocusMode={setFocusMode}
        showTimeline={showTimeline}
        setShowTimeline={setShowTimeline}
        onBack={onBack}
      />
      <div style={s.emptyWrap}>
        <Panel title="Start this project" subtitle="No scene/page/slide exists yet.">
          <p style={s.note}>
            Create the first {label} with its default artboard and layer so the
            workspace can open normally.
          </p>
          <StudioButton tone="dark" onClick={onCreate} disabled={creating}>
            {creating ? "Creating..." : `Create first ${label}`}
          </StudioButton>
        </Panel>
      </div>
    </section>
  );
}

function TabStrip<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: T[];
  active: T;
  onChange: (tab: T) => void;
}) {
  return (
    <div style={s.tabs}>
      {tabs.map((tab) => (
        <StudioButton
          key={tab}
          tone={active === tab ? "dark" : "mini"}
          onClick={() => onChange(tab)}
        >
          {tabLabel(tab)}
        </StudioButton>
      ))}
    </div>
  );
}

function tabLabel(tab: string) {
  return tab.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}

function ObjectMiniList({
  objects,
  selectedObjectId,
  onSelect,
  disabled,
}: {
  objects: StudioCanvasObject[];
  selectedObjectId: string | null;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  const sorted = [...objects].sort(
    (a, b) => a.zIndex - b.zIndex || a.createdAt - b.createdAt,
  );

  return (
    <div style={s.objectMiniList}>
      {sorted.map((object) => (
        <button
          type="button"
          key={object.localId}
          style={{
            ...s.objectRow,
            ...(object.localId === selectedObjectId ? s.objectRowActive : null),
            opacity: object.hidden || object.visibility === "hidden" ? 0.5 : 1,
            cursor: disabled ? "default" : "pointer",
          }}
          disabled={disabled}
          onClick={() => onSelect(object.localId)}
        >
          <span style={s.objectName}>
            {object.name || object.text || object.kind}
          </span>
          <span style={s.objectKind}>{object.kind}</span>
        </button>
      ))}
    </div>
  );
}

function WorkspaceStats({
  scenes,
  artboards,
  layers,
  objects,
  visibleObjects,
}: {
  scenes: StudioScene[];
  artboards: StudioArtboard[];
  layers: StudioLayer[];
  objects: StudioCanvasObject[];
  visibleObjects: StudioCanvasObject[];
}) {
  return (
    <div style={s.statGrid}>
      <StatCard label="Scenes" value={scenes.length} />
      <StatCard label="Artboards" value={artboards.length} />
      <StatCard label="Layers" value={layers.length} />
      <StatCard
        label="Visible objects"
        value={`${visibleObjects.length}/${objects.length}`}
      />
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div style={s.statCard}>
      <div style={s.statValue}>{value}</div>
      <div style={s.statLabel}>{label}</div>
    </div>
  );
}

export default StudioWorkspace;
