import Dexie, { type Table } from "dexie";
import type {
  StudioAIRevision,
  StudioAnimation,
  StudioArtboard,
  StudioAsset,
  StudioCanvasObject,
  StudioComponentDefinition,
  StudioExportJob,
  StudioHistoryEntry,
  StudioImportJob,
  StudioInteraction,
  StudioKeyframe,
  StudioLayer,
  StudioMasterPage,
  StudioNamedStyle,
  StudioPlugin,
  StudioProject,
  StudioScene,
  StudioTemplate,
  StudioTheme,
  StudioTimelineItem,
  StudioTimelineTrack,
  StudioVariable,
} from "./types";

/**
 * Eleeveon Studio local-first database.
 *
 * Studio Engine v2 storage goals:
 * - Preserve old local projects from schema versions 1–4.
 * - Keep the flexible canvasObjects table for all placed objects.
 * - Add first-class tables for systems that should not be buried in object metadata:
 *   layers, artboards, styles, themes, masters, components, imports, animations,
 *   keyframes, plugins, AI revisions and history.
 * - Store rich object-specific data as nested fields inside StudioCanvasObject:
 *   shapeData, lineData, tableData, sheetData, workbookData, chartData, linkData,
 *   effects, gameData, cameraData, importData, metadata and style.
 *
 * Dexie can save nested fields without indexes. Indexes are only added for fields
 * used by panels, filters, galleries, project dashboards, timelines and sync tools.
 */
export class EleeveonStudioDB extends Dexie {
  projects!: Table<StudioProject, string>;
  scenes!: Table<StudioScene, string>;
  canvasObjects!: Table<StudioCanvasObject, string>;
  assets!: Table<StudioAsset, string>;
  timelineTracks!: Table<StudioTimelineTrack, string>;
  timelineItems!: Table<StudioTimelineItem, string>;
  interactions!: Table<StudioInteraction, string>;
  variables!: Table<StudioVariable, string>;
  templates!: Table<StudioTemplate, string>;
  exportJobs!: Table<StudioExportJob, string>;

  // Studio Engine v2 tables.
  layers!: Table<StudioLayer, string>;
  artboards!: Table<StudioArtboard, string>;
  namedStyles!: Table<StudioNamedStyle, string>;
  themes!: Table<StudioTheme, string>;
  masterPages!: Table<StudioMasterPage, string>;
  components!: Table<StudioComponentDefinition, string>;
  importJobs!: Table<StudioImportJob, string>;
  keyframes!: Table<StudioKeyframe, string>;
  animations!: Table<StudioAnimation, string>;
  plugins!: Table<StudioPlugin, string>;
  aiRevisions!: Table<StudioAIRevision, string>;
  historyEntries!: Table<StudioHistoryEntry, string>;

  constructor() {
    super("eleeveon_studio_local_first_db");

    
    /**
     * Version 5: complete Studio Engine v2 schema.
     *
     * New first-class tables:
     * - layers: Photoshop/Figma-like object organization.
     * - artboards: multiple canvases/pages/screens within a scene.
     * - namedStyles + themes: Word/Figma/PowerPoint style systems.
     * - masterPages: reusable page/slide/screen masters.
     * - components: reusable component/symbol definitions.
     * - importJobs: import pipeline for DOCX/XLSX/PPTX/PDF/CSV/SVG/HTML/JSON/code packages.
     * - keyframes + animations: animation system beyond simple timeline items.
     * - plugins: future extension system.
     * - aiRevisions: prompt/result tracking for generated content.
     * - historyEntries: undo/redo and grouped operation history.
     *
     * Existing core tables are also extended with artboard/layer/component indexes.
     */
    this.version(5).stores({
      projects:
        "&localId, kind, [kind+updatedAt], activeSceneId, activeArtboardId, activeThemeId, updatedAt, isDeleted",

      scenes:
        "&localId, projectId, [projectId+orderIndex], [projectId+updatedAt], updatedAt, isDeleted",

      artboards:
        "&localId, projectId, sceneId, [sceneId+orderIndex], [projectId+sceneId], masterId, updatedAt, isDeleted",

      layers:
        "&localId, projectId, sceneId, artboardId, parentLayerId, [sceneId+orderIndex], [artboardId+orderIndex], visible, locked, updatedAt, isDeleted",

      canvasObjects:
        "&localId, projectId, sceneId, artboardId, layerId, masterId, componentId, componentInstanceId, [sceneId+zIndex], [artboardId+zIndex], [layerId+zIndex], [sceneId+kind], [projectId+kind], [sceneId+parentObjectId], [assetId+kind], [kind+updatedAt], kind, assetId, parentObjectId, updatedAt, isDeleted",

      assets:
        "&localId, projectId, kind, [projectId+kind], [projectId+mimeType], [kind+updatedAt], [mimeType+updatedAt], mimeType, name, updatedAt, isDeleted",

      namedStyles:
        "&localId, projectId, kind, name, [projectId+kind], [projectId+name], updatedAt, isDeleted",

      themes:
        "&localId, projectId, name, [projectId+updatedAt], updatedAt, isDeleted",

      masterPages:
        "&localId, projectId, kind, name, [projectId+kind], [kind+updatedAt], updatedAt, isDeleted",

      components:
        "&localId, projectId, name, sourceObjectId, [projectId+updatedAt], updatedAt, isDeleted",

      timelineTracks:
        "&localId, projectId, sceneId, artboardId, [sceneId+orderIndex], [artboardId+orderIndex], updatedAt, isDeleted",

      timelineItems:
        "&localId, projectId, sceneId, trackId, objectId, startMs, [sceneId+startMs], [objectId+property], property, updatedAt, isDeleted",

      keyframes:
        "&localId, projectId, sceneId, objectId, property, timeMs, [objectId+timeMs], [objectId+property], [sceneId+timeMs], updatedAt, isDeleted",

      animations:
        "&localId, projectId, sceneId, objectId, name, [sceneId+updatedAt], [objectId+updatedAt], updatedAt, isDeleted",

      interactions:
        "&localId, projectId, sceneId, objectId, [objectId+trigger], [sceneId+trigger], trigger, action, timeMs, variableName, commandId, updatedAt, isDeleted",

      variables:
        "&localId, projectId, sceneId, name, scope, [projectId+name], [sceneId+name], [projectId+scope], updatedAt, isDeleted",

      templates:
        "&localId, kind, name, [kind+updatedAt], updatedAt, isDeleted",

      importJobs:
        "&localId, projectId, assetId, sourceFormat, status, [projectId+status], [sourceFormat+updatedAt], updatedAt, isDeleted",

      exportJobs:
        "&localId, projectId, format, status, [projectId+status], [format+updatedAt], updatedAt, isDeleted",

      plugins:
        "&localId, projectId, name, version, enabled, [projectId+enabled], updatedAt, isDeleted",

      aiRevisions:
        "&localId, projectId, sceneId, objectId, status, [projectId+status], [sceneId+updatedAt], updatedAt, isDeleted",

      historyEntries:
        "&localId, projectId, sceneId, objectId, operation, groupId, [projectId+updatedAt], [sceneId+updatedAt], [objectId+updatedAt], updatedAt, isDeleted",
    });
  }
}

export const studioDb = new EleeveonStudioDB();
