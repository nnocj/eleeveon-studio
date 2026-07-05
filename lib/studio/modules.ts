import type {
  StudioAssetKind,
  StudioModule,
  StudioModuleKind,
  StudioObjectKind,
  StudioProjectKind,
} from "./types";

export interface StudioProjectKindConfig {
  kind: StudioProjectKind;
  label: string;
  sceneLabel: string;
  singleSceneLabel: string;
  description: string;
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  suggestedExports: string[];
  starterObjects: StudioObjectKind[];
  recommendedAssets: StudioAssetKind[];
  learningUse?: string;
  layoutUse?: string;
  importUse?: string;
  runtimeUse?: string;
}

/**
 * Eleeveon Studio project defaults.
 *
 * These defaults match Studio Engine v2:
 * - Word/document style projects: pages, margins, headers, footers, tables, styles and masters.
 * - Excel/spreadsheet style projects: workbooks, sheets, typed cells, formulas, charts and pivots.
 * - PowerPoint/Canva/Figma style projects: slides, artboards, layers, components, shapes and themes.
 * - IDE/code-lab projects: browser previews, console capture, reset, files, tests and future runners.
 * - Game/simulation projects: entities, physics, cameras, runtime variables, interactions and timeline.
 */
export const STUDIO_PROJECT_KINDS: StudioProjectKindConfig[] = [
  {
    kind: "animation",
    label: "Animation",
    sceneLabel: "Scenes",
    singleSceneLabel: "Scene",
    description: "Animated stories, explainers, motion graphics and interactive media scenes.",
    width: 1280,
    height: 720,
    fps: 30,
    durationMs: 10_000,
    suggestedExports: ["video", "gif", "html", "json", "svg"],
    starterObjects: ["text", "shape", "line", "arrow", "image", "audio", "sprite"],
    recommendedAssets: ["image", "audio", "video", "svg", "model3d"],
    layoutUse: "Use layers, artboards, guides, alignment and motion-safe layouts for animated compositions.",
    runtimeUse: "Use keyframes, timelines, audio cues and object animation for explainers and motion scenes.",
  },
  {
    kind: "book",
    label: "Book",
    sceneLabel: "Pages",
    singleSceneLabel: "Page",
    description: "Interactive books, textbooks, printable workbooks and PDFs.",
    width: 794,
    height: 1123,
    fps: 30,
    durationMs: 5_000,
    suggestedExports: ["pdf", "docx", "html", "json"],
    starterObjects: ["richText", "heading", "paragraph", "image", "shape", "table", "chart", "link", "quiz", "ide"],
    recommendedAssets: ["image", "document", "docx", "pdf", "svg", "font", "ide"],
    learningUse: "Add runnable code labs, quizzes, diagrams and examples inside textbooks.",
    layoutUse: "Use page size, margins, columns, headers, footers, masters, paragraph styles and spacing.",
    importUse: "Import DOCX, PDF, images, SVG diagrams, HTML and JSON project backups.",
  },
  {
    kind: "document",
    label: "Document",
    sceneLabel: "Pages",
    singleSceneLabel: "Page",
    description: "Word-style documents, reports, worksheets, letters, notes and printable pages.",
    width: 794,
    height: 1123,
    fps: 30,
    durationMs: 5_000,
    suggestedExports: ["docx", "pdf", "html", "json"],
    starterObjects: ["richText", "heading", "paragraph", "list", "quote", "table", "chart", "shape", "line", "image", "link"],
    recommendedAssets: ["document", "docx", "pdf", "image", "svg", "font", "csv"],
    layoutUse: "Use styles, themes, masters, margins, columns, spacing, headers, footers, tables and charts.",
    importUse: "Import DOCX, PDF, HTML, images, CSV tables and JSON project backups.",
  },
  {
    kind: "spreadsheet",
    label: "Spreadsheet",
    sceneLabel: "Sheets",
    singleSceneLabel: "Sheet",
    description: "Excel-style workbooks with editable cells, formulas, ranges, charts, pivots and data import.",
    width: 1400,
    height: 900,
    fps: 30,
    durationMs: 5_000,
    suggestedExports: ["xlsx", "csv", "pdf", "json"],
    starterObjects: ["spreadsheet", "table", "chart", "pivotTable", "text", "shape"],
    recommendedAssets: ["spreadsheet", "xlsx", "csv", "json", "document", "image"],
    layoutUse: "Use workbook sheets, row/column sizing, frozen panes, filters, formulas, named ranges and chart areas.",
    importUse: "Import XLSX, CSV and JSON datasets.",
  },
  {
    kind: "game",
    label: "Game",
    sceneLabel: "Levels",
    singleSceneLabel: "Level",
    description: "Simple games, menus, levels, sprites, interaction zones and playable activities.",
    width: 1280,
    height: 720,
    fps: 60,
    durationMs: 30_000,
    suggestedExports: ["html", "zip", "json", "codePackage"],
    starterObjects: ["sprite", "entity", "physicsBody", "sensor", "controller", "button", "text", "image", "shape", "line", "arrow", "ide"],
    recommendedAssets: ["image", "audio", "video", "json", "ide", "codePackage", "model3d"],
    learningUse: "Teach game programming through embedded code labs and runnable examples.",
    layoutUse: "Use artboards, layers, grouping, snapping, components and interaction layers for menus and levels.",
    runtimeUse: "Use entities, collision triggers, physics data, cameras, variables and timeline events.",
  },
  {
    kind: "simulation",
    label: "Simulation",
    sceneLabel: "Stages",
    singleSceneLabel: "Stage",
    description: "Science, math, engineering, business and process simulations.",
    width: 1280,
    height: 720,
    fps: 60,
    durationMs: 20_000,
    suggestedExports: ["html", "video", "json", "codePackage"],
    starterObjects: ["text", "shape", "line", "connector", "chart", "table", "button", "sensor", "controller", "image", "ide"],
    recommendedAssets: ["image", "audio", "video", "json", "ide", "model3d", "csv", "xlsx"],
    learningUse: "Teach simulation logic with editable code, variables, charts and visual previews.",
    layoutUse: "Use diagrams, connectors, charts, variables and layered objects for systems and processes.",
    runtimeUse: "Use tick events, runtime variables, sensors, controllers, physics and charts that update from data.",
  },
  {
    kind: "lesson",
    label: "Lesson",
    sceneLabel: "Steps",
    singleSceneLabel: "Step",
    description: "Lessons, quizzes, learning flows, worksheets and programming labs.",
    width: 1280,
    height: 720,
    fps: 30,
    durationMs: 10_000,
    suggestedExports: ["html", "pdf", "pptx", "json", "codePackage"],
    starterObjects: ["text", "richText", "heading", "image", "button", "quiz", "table", "chart", "video", "link", "ide", "browserPreview", "console"],
    recommendedAssets: ["image", "video", "audio", "document", "docx", "pdf", "ide", "svg", "codePackage"],
    learningUse: "Create teaching scenes with embedded IDEs, exercises, tests, console output and live previews.",
    layoutUse: "Use clean lesson layouts with columns, spacing, callouts, tables, styles and readable text formatting.",
  },
  {
    kind: "presentation",
    label: "Presentation",
    sceneLabel: "Slides",
    singleSceneLabel: "Slide",
    description: "Pitch decks, school presentations, reports, demos and interactive slides.",
    width: 1280,
    height: 720,
    fps: 30,
    durationMs: 8_000,
    suggestedExports: ["pptx", "pdf", "html", "json"],
    starterObjects: ["text", "richText", "heading", "image", "shape", "line", "arrow", "chart", "table", "embed", "ide"],
    recommendedAssets: ["image", "video", "audio", "svg", "font", "presentation", "pptx", "ide"],
    learningUse: "Present programming concepts with live code snippets and examples.",
    layoutUse: "Use slide masters, themes, components, alignment, distribution, charts and slide-safe spacing.",
    importUse: "Import PPTX, images, SVG, PDF references and JSON project backups.",
  },
  {
    kind: "design",
    label: "Design",
    sceneLabel: "Canvases",
    singleSceneLabel: "Canvas",
    description: "Posters, thumbnails, social posts, graphics, labels and visual designs.",
    width: 1080,
    height: 1080,
    fps: 30,
    durationMs: 5_000,
    suggestedExports: ["png", "jpg", "svg", "pdf", "json"],
    starterObjects: ["text", "richText", "heading", "image", "shape", "path", "line", "arrow", "icon", "chart", "component"],
    recommendedAssets: ["image", "svg", "icon", "font", "template", "document"],
    layoutUse: "Use Canva/Figma-style artboards, components, object alignment, snapping, vector shapes, themes and effects.",
  },
  {
    kind: "video",
    label: "Video",
    sceneLabel: "Shots",
    singleSceneLabel: "Shot",
    description: "Video compositions, timed media, captions, overlays and teaching recordings.",
    width: 1920,
    height: 1080,
    fps: 30,
    durationMs: 15_000,
    suggestedExports: ["video", "gif", "html", "json"],
    starterObjects: ["video", "audio", "text", "richText", "image", "shape", "line", "embed", "ide"],
    recommendedAssets: ["video", "audio", "image", "svg", "ide"],
    learningUse: "Combine coding demos with video lessons, captions and narration.",
    layoutUse: "Use safe areas, captions, overlays, timeline timing, media layers and scene templates.",
    runtimeUse: "Use audio/video timing, keyframes, transitions and timeline tracks.",
  },
  {
    kind: "website",
    label: "Website",
    sceneLabel: "Pages",
    singleSceneLabel: "Page",
    description: "Website mockups, landing pages, interactive HTML exports and code-backed layouts.",
    width: 1440,
    height: 1000,
    fps: 30,
    durationMs: 8_000,
    suggestedExports: ["html", "zip", "json", "codePackage"],
    starterObjects: ["frame", "component", "richText", "heading", "paragraph", "image", "button", "link", "shape", "table", "chart", "ide", "browserPreview"],
    recommendedAssets: ["image", "svg", "icon", "html", "json", "ide", "font", "codePackage"],
    learningUse: "Build web design lessons with runnable HTML/CSS/JS previews.",
    layoutUse: "Use frames, responsive constraints, auto-layout, spacing, grids, buttons and embedded browser previews.",
    importUse: "Import HTML, SVG, images, JSON and code packages.",
  },
  {
    kind: "dashboard",
    label: "Dashboard",
    sceneLabel: "Dashboards",
    singleSceneLabel: "Dashboard",
    description: "Data dashboards with workbook ranges, tables, charts, cards and interactive filters.",
    width: 1440,
    height: 900,
    fps: 30,
    durationMs: 8_000,
    suggestedExports: ["html", "pdf", "png", "json"],
    starterObjects: ["chart", "table", "spreadsheet", "pivotTable", "text", "heading", "shape", "button", "link"],
    recommendedAssets: ["csv", "json", "spreadsheet", "xlsx", "image", "svg"],
    layoutUse: "Use cards, grids, charts, tables, filters and summary blocks for data storytelling.",
    importUse: "Import CSV, XLSX and JSON data sources.",
    runtimeUse: "Use filters, chart refresh actions and table/sheet calculation events.",
  },
];

export const STUDIO_ASSET_KIND_LABELS: Record<StudioAssetKind, string> = {
  image: "Images",
  video: "Videos",
  ide: "IDE / Code Labs",
  audio: "Audio",
  font: "Fonts",
  document: "Documents",
  spreadsheet: "Spreadsheets",
  presentation: "Presentations",
  pdf: "PDF Files",
  docx: "Word Documents / DOCX",
  xlsx: "Excel Workbooks / XLSX",
  pptx: "PowerPoint Decks / PPTX",
  svg: "SVG / Vector",
  html: "HTML Files",
  json: "JSON / Data",
  csv: "CSV / Data Tables",
  codePackage: "Code Packages",
  model3d: "3D Models",
  icon: "Icons",
  template: "Templates",
  other: "Other",
};

export const STUDIO_OBJECT_KIND_LABELS: Record<StudioObjectKind, string> = {
  text: "Text",
  richText: "Rich Text",
  heading: "Heading",
  paragraph: "Paragraph",
  list: "List",
  quote: "Quote",
  equation: "Equation",
  signature: "Signature",
  pageBreak: "Page Break",
  sectionBreak: "Section Break",
  header: "Header",
  footer: "Footer",
  column: "Column",
  frame: "Frame / Container",

  rect: "Rectangle",
  circle: "Circle",
  shape: "Shape",
  line: "Line",
  arrow: "Arrow",
  connector: "Connector",
  freehand: "Freehand Drawing",
  pen: "Pen",
  highlighter: "Highlighter",
  path: "Custom Path",

  image: "Image",
  video: "Video",
  audio: "Audio",
  sprite: "Sprite",
  icon: "Icon",
  embed: "Embed",
  link: "Link",
  qrCode: "QR Code",

  table: "Word Table",
  spreadsheet: "Spreadsheet / Workbook",
  chart: "Chart",
  pivotTable: "Pivot Table",

  button: "Button",
  quiz: "Quiz",
  ide: "IDE / Code Lab",
  console: "Console",
  browserPreview: "Browser Preview",

  entity: "Game Entity",
  particle: "Particle",
  physicsBody: "Physics Body",
  sensor: "Sensor",
  controller: "Controller",

  group: "Group",
  component: "Component",
  symbol: "Symbol",
  model3d: "3D Object",
  scene3d: "3D Scene",
  camera3d: "3D Camera",
  light3d: "3D Light",
};

function moduleItem(input: {
  id: string;
  label: string;
  kind: StudioModuleKind;
  phase: number;
  description: string;
  enabled?: boolean;
}): StudioModule {
  return {
    enabled: input.enabled ?? true,
    ...input,
  };
}

export const STUDIO_MODULES: StudioModule[] = [
  moduleItem({
    id: "projects",
    label: "Project System",
    kind: "core",
    phase: 1,
    description: "Local projects, project types, thumbnails, settings and workspace opening.",
  }),
  moduleItem({
    id: "scenes-artboards",
    label: "Scenes and Artboards",
    kind: "core",
    phase: 2,
    description: "Pages, slides, sheets, levels, steps, shots, artboards and document sections.",
  }),
  moduleItem({
    id: "layers",
    label: "Layers",
    kind: "layout",
    phase: 2,
    description: "Layer ordering, visibility, locking, opacity, blend modes, nested layers and object organization.",
  }),
  moduleItem({
    id: "layout-engine",
    label: "Layout Engine",
    kind: "layout",
    phase: 3,
    description: "Page size, orientation, margins, columns, rulers, guides, snapping, baseline grids, spacing and indentation.",
  }),
  moduleItem({
    id: "styles-themes",
    label: "Styles and Themes",
    kind: "document",
    phase: 3,
    description: "Word-style named styles, document themes, color tokens, default fonts, table styles, chart styles and shape styles.",
  }),
  moduleItem({
    id: "masters",
    label: "Master Pages and Slide Masters",
    kind: "template",
    phase: 3,
    description: "Reusable page/slide/screen masters for headers, footers, page numbers, logos, backgrounds and layouts.",
  }),
  moduleItem({
    id: "object-engine",
    label: "Object Engine",
    kind: "object",
    phase: 4,
    description: "Text, rich text, real shapes, lines, arrows, media objects, quizzes, embeds, frames, IDE objects and game entities.",
  }),
  moduleItem({
    id: "component-system",
    label: "Components and Symbols",
    kind: "object",
    phase: 4,
    description: "Figma-style reusable components, symbols, instances, component props and shared object snapshots.",
  }),
  moduleItem({
    id: "constraints-autolayout",
    label: "Constraints and Auto Layout",
    kind: "layout",
    phase: 4,
    description: "Responsive constraints, row/column auto-layout, wrap, gap, padding, clipping and resize-to-fit behavior.",
  }),
  moduleItem({
    id: "shape-engine",
    label: "Real Shape and Vector Engine",
    kind: "shape",
    phase: 5,
    description: "Rectangles, circles, triangles, stars, diamonds, arrows, bubbles, hearts, clouds, path nodes and vector operations.",
  }),
  moduleItem({
    id: "alignment-arrange",
    label: "Alignment and Arrange Tools",
    kind: "layout",
    phase: 5,
    description: "Align, distribute, group, ungroup, lock, hide, reorder, bring forward/backward and layer object controls.",
  }),
  moduleItem({
    id: "asset-library",
    label: "Asset Library",
    kind: "asset",
    phase: 5,
    description: "Upload, place, edit and delete images, audio, video, SVG, fonts, DOCX, XLSX, PPTX, PDFs, 3D files and IDE assets locally.",
  }),
  moduleItem({
    id: "document-rich-text",
    label: "Rich Text and Document Engine",
    kind: "document",
    phase: 6,
    description: "Headings, paragraphs, lists, quotes, page breaks, section breaks, headers, footers, styles and document layout controls.",
  }),
  moduleItem({
    id: "document-tables",
    label: "Word-style Tables",
    kind: "table",
    phase: 6,
    description: "Rows, columns, cell editing, borders, fills, alignment, sizing, merged cells, captions, sorting and filtering.",
  }),
  moduleItem({
    id: "spreadsheet-workbooks",
    label: "Workbook and Spreadsheet Engine",
    kind: "spreadsheet",
    phase: 7,
    description: "Multiple sheets, editable cells, typed values, formulas, ranges, named ranges, sorting, filtering, pivots and recalculation.",
  }),
  moduleItem({
    id: "chart-engine",
    label: "Chart Engine",
    kind: "chart",
    phase: 7,
    description: "Convert table/workbook data into bar, column, stacked, line, area, pie, doughnut, scatter, radar, combo and summary charts.",
  }),
  moduleItem({
    id: "links-embeds",
    label: "Links and Embeds",
    kind: "interaction",
    phase: 8,
    description: "Clickable links, embedded web content, external URLs, scene jumps, asset links and interactive hotspots.",
  }),
  moduleItem({
    id: "ide-runtime",
    label: "IDE Runtime and Preview",
    kind: "ide",
    phase: 8,
    description: "Browser code preview, files, console output, errors, reset, run state, tests and future JavaScript/Python/server runners.",
  }),
  moduleItem({
    id: "runtime-engine",
    label: "Runtime Engine",
    kind: "runtime",
    phase: 9,
    description: "Scene ticks, runtime variables, object state, command actions, interaction events and live preview state.",
  }),
  moduleItem({
    id: "game-engine",
    label: "Game Engine",
    kind: "game",
    phase: 9,
    description: "Entities, sprites, physics bodies, sensors, controllers, velocity, collisions, cameras and object scripts.",
  }),
  moduleItem({
    id: "simulation-engine",
    label: "Simulation Engine",
    kind: "simulation",
    phase: 9,
    description: "Simulation variables, tick events, sensors, controllers, charts, physics and data-driven visual systems.",
  }),
  moduleItem({
    id: "timeline",
    label: "Timeline",
    kind: "timeline",
    phase: 10,
    description: "Scene duration, tracks, media timing, property animation, keyframes, easing and preview playback.",
  }),
  moduleItem({
    id: "animation-engine",
    label: "Animation and Keyframes",
    kind: "animation",
    phase: 10,
    description: "Animations, keyframes, transitions, motion paths, looping, autoplay, delays and timeline sequencing.",
  }),
  moduleItem({
    id: "interactions",
    label: "Interactions",
    kind: "interaction",
    phase: 11,
    description: "Buttons, clicks, keyboard events, variables, scene jumps, code events, sheet events, chart refreshes and runtime commands.",
  }),
  moduleItem({
    id: "imports",
    label: "Office and Data Imports",
    kind: "import",
    phase: 12,
    description: "Import DOCX, PPTX, XLSX, CSV, PDF, SVG, HTML, JSON, images, videos and reusable code packages.",
  }),
  moduleItem({
    id: "export",
    label: "Export Pipeline",
    kind: "export",
    phase: 13,
    description: "Job-based JSON backups, PNG/JPG/SVG, PDF/DOCX/XLSX/PPTX, HTML, ZIP, code packages and future video exports.",
  }),
  moduleItem({
    id: "templates",
    label: "Templates",
    kind: "template",
    phase: 14,
    description: "Reusable lesson, animation, game, book, document, workbook, presentation, dashboard, master and IDE templates.",
  }),
  moduleItem({
    id: "history",
    label: "History, Undo and Redo",
    kind: "history",
    phase: 15,
    description: "History entries, undo/redo snapshots, grouped operations, diffs, rollback and command tracking.",
  }),
  moduleItem({
    id: "plugins",
    label: "Plugin System",
    kind: "plugin",
    phase: 16,
    description: "Plugin-defined commands, toolbars, panels, object types, importers, exporters and custom engine extensions.",
  }),
  moduleItem({
    id: "ai",
    label: "AI Assistant and Revisions",
    kind: "ai",
    phase: 17,
    description: "AI-ready prompts, generated object tracking, before/after snapshots, revision history and regeneration workflows.",
  }),
];

export function sceneLabelForKind(kind: StudioProjectKind) {
  return defaultsForKind(kind).sceneLabel;
}

export function singleSceneLabelForKind(kind: StudioProjectKind) {
  return defaultsForKind(kind).singleSceneLabel;
}

export function defaultsForKind(kind: StudioProjectKind) {
  return STUDIO_PROJECT_KINDS.find((item) => item.kind === kind) ?? STUDIO_PROJECT_KINDS[0];
}

export function objectLabelForKind(kind: StudioObjectKind) {
  return STUDIO_OBJECT_KIND_LABELS[kind] ?? kind;
}

export function assetLabelForKind(kind: StudioAssetKind) {
  return STUDIO_ASSET_KIND_LABELS[kind] ?? kind;
}

export function recommendedAssetsForKind(kind: StudioProjectKind) {
  return defaultsForKind(kind).recommendedAssets;
}

export function starterObjectsForKind(kind: StudioProjectKind) {
  return defaultsForKind(kind).starterObjects;
}

export function suggestedExportsForKind(kind: StudioProjectKind) {
  return defaultsForKind(kind).suggestedExports;
}
