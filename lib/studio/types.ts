/**
 * Eleeveon Studio type foundation.
 *
 * Studio Engine v2 is designed as a central creation engine, not only a canvas editor.
 * It can support:
 * - Word-style documents, rich text, tables, styles, themes, masters and page layout.
 * - Excel-style workbooks, sheets, typed cells, formulas, sorting, filtering, charts and pivots.
 * - PowerPoint/Canva/Figma-style slides, artboards, shapes, components, symbols, layers and constraints.
 * - IDE/code labs with browser previews, console output, reset, files, tests and future server runners.
 * - Game/simulation state, runtime variables, input events, physics data, entities and cameras.
 * - Import/export readiness for DOCX, XLSX, PPTX, PDF, CSV, SVG, HTML, JSON and code packages.
 *
 * Forms are intentionally kept out of the main engine for now so the editor can focus on
 * documents, sheets, charts, IDEs, real shapes, games, simulations, dashboards and websites.
 */

/* -------------------------------------------------------------------------- */
/* Core unions                                                                */
/* -------------------------------------------------------------------------- */

export type StudioProjectKind =
  | "animation"
  | "book"
  | "document"
  | "spreadsheet"
  | "game"
  | "simulation"
  | "lesson"
  | "presentation"
  | "design"
  | "video"
  | "website"
  | "dashboard";

export type StudioObjectKind =
  // Text and document objects.
  | "text"
  | "richText"
  | "heading"
  | "paragraph"
  | "list"
  | "quote"
  | "equation"
  | "signature"
  | "pageBreak"
  | "sectionBreak"
  | "header"
  | "footer"
  | "column"
  | "frame"

  // Real vector and drawing objects.
  | "rect"
  | "circle"
  | "shape"
  | "line"
  | "arrow"
  | "connector"
  | "freehand"
  | "pen"
  | "highlighter"
  | "path"

  // Media, assets and embeds.
  | "image"
  | "video"
  | "audio"
  | "sprite"
  | "icon"
  | "embed"
  | "link"
  | "qrCode"

  // Office-style data objects.
  | "table"
  | "spreadsheet"
  | "chart"
  | "pivotTable"

  // Interactive/learning objects.
  | "button"
  | "quiz"
  | "ide"
  | "console"
  | "browserPreview"

  // Game/simulation objects.
  | "entity"
  | "particle"
  | "physicsBody"
  | "sensor"
  | "controller"

  // Advanced/grouping/3D objects.
  | "group"
  | "component"
  | "symbol"
  | "model3d"
  | "scene3d"
  | "camera3d"
  | "light3d";

export type StudioAssetKind =
  | "image"
  | "video"
  | "ide"
  | "audio"
  | "font"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "pdf"
  | "docx"
  | "xlsx"
  | "pptx"
  | "svg"
  | "html"
  | "json"
  | "csv"
  | "codePackage"
  | "model3d"
  | "icon"
  | "template"
  | "other";

export type StudioModuleKind =
  | "core"
  | "object"
  | "asset"
  | "layout"
  | "document"
  | "spreadsheet"
  | "table"
  | "shape"
  | "chart"
  | "runtime"
  | "game"
  | "simulation"
  | "timeline"
  | "animation"
  | "interaction"
  | "import"
  | "export"
  | "template"
  | "history"
  | "plugin"
  | "ai"
  | "ide";

export type StudioInteractionTrigger =
  | "click"
  | "doubleClick"
  | "hover"
  | "focus"
  | "blur"
  | "change"
  | "sceneStart"
  | "sceneEnd"
  | "time"
  | "tick"
  | "collision"
  | "keyDown"
  | "keyUp"
  | "pointerDown"
  | "pointerMove"
  | "pointerUp"
  | "drag"
  | "drop"
  | "variableChange"
  | "cellChange"
  | "formulaCalculated"
  | "codeRun"
  | "codePassed"
  | "codeFailed";

export type StudioInteractionAction =
  | "goToScene"
  | "showObject"
  | "hideObject"
  | "toggleObject"
  | "moveObject"
  | "rotateObject"
  | "scaleObject"
  | "playAnimation"
  | "pauseAnimation"
  | "playAudio"
  | "pauseAudio"
  | "setVariable"
  | "incrementVariable"
  | "decrementVariable"
  | "submitQuiz"
  | "openUrl"
  | "downloadFile"
  | "restartScene"
  | "runCode"
  | "resetCode"
  | "showConsole"
  | "hideConsole"
  | "calculateSheet"
  | "calculateTable"
  | "filterTable"
  | "sortTable"
  | "updateChart"
  | "spawnEntity"
  | "destroyEntity"
  | "setPhysics"
  | "runCommand";

export type StudioExportFormat =
  | "png"
  | "jpg"
  | "pdf"
  | "docx"
  | "xlsx"
  | "pptx"
  | "csv"
  | "html"
  | "presentation"
  | "video"
  | "gif"
  | "json"
  | "svg"
  | "zip"
  | "codePackage";

export type StudioImportFormat =
  | "docx"
  | "xlsx"
  | "pptx"
  | "pdf"
  | "csv"
  | "svg"
  | "html"
  | "json"
  | "codePackage";

export type StudioCodeLanguage =
  | "html"
  | "css"
  | "javascript"
  | "typescript"
  | "python"
  | "java"
  | "cpp"
  | "csharp"
  | "sql"
  | "json"
  | "markdown"
  | "text";

export type StudioIdeMode =
  | "lesson"
  | "playground"
  | "exercise"
  | "quiz"
  | "project"
  | "demo";

export type StudioIdeRunMode =
  | "none"
  | "browser"
  | "javascript"
  | "typescript"
  | "python"
  | "external"
  | "futureServer";

export type StudioIdeRunStatus =
  | "idle"
  | "running"
  | "success"
  | "failed"
  | "stopped";

export type StudioHorizontalAlign = "left" | "center" | "right" | "justify";
export type StudioVerticalAlign = "top" | "middle" | "bottom";
export type StudioObjectAlign = "start" | "center" | "end" | "stretch";
export type StudioDistribution = "horizontal" | "vertical";
export type StudioOrientation = "portrait" | "landscape";
export type StudioUnit = "px" | "pt" | "mm" | "cm" | "in";
export type StudioBlendMode =
  | "normal"
  | "multiply"
  | "screen"
  | "overlay"
  | "darken"
  | "lighten"
  | "colorDodge"
  | "colorBurn"
  | "difference"
  | "exclusion";
export type StudioConstraint = "min" | "center" | "max" | "stretch" | "scale";
export type StudioAutoLayoutDirection = "none" | "row" | "column";
export type StudioAutoLayoutWrap = "nowrap" | "wrap";
export type StudioVisibility = "default" | "hidden" | "locked" | "guide";
export type StudioJobStatus = "draft" | "queued" | "running" | "ready" | "failed" | "cancelled";
export type StudioHistoryOperation =
  | "create"
  | "update"
  | "delete"
  | "duplicate"
  | "move"
  | "resize"
  | "style"
  | "import"
  | "export"
  | "run"
  | "command";

/* -------------------------------------------------------------------------- */
/* Shape/chart/spreadsheet unions                                             */
/* -------------------------------------------------------------------------- */

export type StudioShapeKind =
  | "rectangle"
  | "roundedRectangle"
  | "circle"
  | "ellipse"
  | "triangle"
  | "rightTriangle"
  | "diamond"
  | "parallelogram"
  | "trapezoid"
  | "pentagon"
  | "hexagon"
  | "octagon"
  | "star"
  | "heart"
  | "cloud"
  | "speechBubble"
  | "thoughtBubble"
  | "callout"
  | "brace"
  | "bracket"
  | "plus"
  | "minus"
  | "xMark"
  | "check"
  | "cube"
  | "cylinder"
  | "pyramid"
  | "customPath";

export type StudioPathOperation = "union" | "subtract" | "intersect" | "exclude" | "flatten";
export type StudioPathNodeKind = "move" | "line" | "curve" | "quad" | "close";

export type StudioLineKind =
  | "straight"
  | "elbow"
  | "curve"
  | "freeform"
  | "arrow"
  | "doubleArrow"
  | "connector";

export type StudioChartKind =
  | "bar"
  | "column"
  | "stackedBar"
  | "stackedColumn"
  | "line"
  | "area"
  | "pie"
  | "doughnut"
  | "scatter"
  | "bubble"
  | "radar"
  | "combo"
  | "histogram"
  | "waterfall"
  | "tableSummary";

export type StudioCellValueKind =
  | "empty"
  | "text"
  | "number"
  | "boolean"
  | "date"
  | "time"
  | "currency"
  | "percentage"
  | "formula"
  | "error";

export type StudioFormulaErrorKind =
  | "DIV0"
  | "NAME"
  | "VALUE"
  | "REF"
  | "NUM"
  | "NA"
  | "CIRCULAR"
  | "PARSE";

/* -------------------------------------------------------------------------- */
/* Shared primitives                                                          */
/* -------------------------------------------------------------------------- */

export interface StudioBase {
  localId: string;
  createdAt: number;
  updatedAt: number;
  isDeleted?: boolean;
}

export interface StudioPoint {
  x: number;
  y: number;
}

export interface StudioSize {
  width: number;
  height: number;
}

export interface StudioRect extends StudioPoint, StudioSize {}

export interface StudioSpacing {
  top: number;
  right: number;
  bottom: number;
  left: number;
  unit?: StudioUnit;
}

export interface StudioTransform {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  scaleX?: number;
  scaleY?: number;
  skewX?: number;
  skewY?: number;
}

export interface StudioTransform3D {
  x?: number;
  y?: number;
  z?: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  perspective?: number;
}

export interface StudioConstraints {
  horizontal?: StudioConstraint;
  vertical?: StudioConstraint;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
}

export interface StudioAutoLayout {
  direction: StudioAutoLayoutDirection;
  wrap?: StudioAutoLayoutWrap;
  gap?: number;
  padding?: StudioSpacing;
  alignItems?: StudioObjectAlign;
  justifyContent?: "start" | "center" | "end" | "spaceBetween" | "spaceAround" | "spaceEvenly";
  clipContent?: boolean;
  resizeToFit?: boolean;
}

export interface StudioPageLayout {
  orientation: StudioOrientation;
  width: number;
  height: number;
  unit?: StudioUnit;
  margin: StudioSpacing;
  columns?: number;
  columnGap?: number;
  bleed?: StudioSpacing;
  safeArea?: StudioSpacing;
  showGrid?: boolean;
  snapToGrid?: boolean;
  gridSize?: number;
  rulers?: boolean;
  guides?: StudioPoint[];
  baselineGrid?: number;
}

export interface StudioColorToken {
  id: string;
  name: string;
  value: string;
}

export interface StudioTextStyle {
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: string;
  fontStyle?: "normal" | "italic";
  textDecoration?: "none" | "underline" | "line-through";
  color?: string;
  backgroundColor?: string;
  textAlign?: StudioHorizontalAlign;
  verticalAlign?: StudioVerticalAlign;
  lineHeight?: number;
  letterSpacing?: number;
  paragraphSpacingBefore?: number;
  paragraphSpacingAfter?: number;
  indentFirstLine?: number;
  indentLeft?: number;
  indentRight?: number;
  listStyle?: "none" | "bullet" | "number" | "check";
}

export interface StudioNamedStyle extends StudioBase {
  projectId: string;
  name: string;
  kind: "text" | "table" | "chart" | "shape" | "object";
  textStyle?: StudioTextStyle;
  fill?: string | null;
  stroke?: string | null;
  strokeWidth?: number;
  effects?: StudioObjectEffects | null;
  style?: Record<string, unknown>;
}

export interface StudioTheme extends StudioBase {
  projectId: string;
  name: string;
  fontHeading?: string;
  fontBody?: string;
  colors?: StudioColorToken[];
  defaultTextStyle?: StudioTextStyle;
  defaultTableStyle?: Record<string, unknown>;
  defaultChartStyle?: Record<string, unknown>;
  defaultShapeStyle?: Record<string, unknown>;
}

export interface StudioBorderStyle {
  color?: string;
  width?: number;
  style?: "none" | "solid" | "dash" | "dot" | "double";
}

export interface StudioObjectEffects {
  shadow?: {
    x: number;
    y: number;
    blur: number;
    spread?: number;
    color: string;
  } | null;
  blur?: number;
  brightness?: number;
  contrast?: number;
  grayscale?: number;
}

export interface StudioLinkData {
  url?: string | null;
  targetSceneId?: string | null;
  targetObjectId?: string | null;
  assetId?: string | null;
  email?: string | null;
  phone?: string | null;
  openInNewTab?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Layers, artboards, masters and components                                  */
/* -------------------------------------------------------------------------- */

export interface StudioLayer extends StudioBase {
  projectId: string;
  sceneId?: string | null;
  artboardId?: string | null;
  parentLayerId?: string | null;
  name: string;
  orderIndex: number;
  visible: boolean;
  locked: boolean;
  opacity?: number;
  blendMode?: StudioBlendMode;
  color?: string | null;
}

export interface StudioArtboard extends StudioBase {
  projectId: string;
  sceneId: string;
  name: string;
  orderIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  background?: string | null;
  layout?: Partial<StudioPageLayout>;
  masterId?: string | null;
  thumbnailDataUrl?: string | null;
}

export interface StudioMasterPage extends StudioBase {
  projectId: string;
  name: string;
  kind: "page" | "slide" | "screen" | "sheet" | "dashboard";
  width: number;
  height: number;
  background?: string | null;
  layout?: Partial<StudioPageLayout>;
  objectSnapshot?: unknown;
}

export interface StudioComponentDefinition extends StudioBase {
  projectId: string;
  name: string;
  description?: string | null;
  sourceObjectId?: string | null;
  objectSnapshot: unknown;
  props?: Array<{
    name: string;
    kind: "text" | "number" | "boolean" | "color" | "asset" | "object";
    defaultValue?: string | number | boolean | null;
  }>;
  tags?: string[];
}

/* -------------------------------------------------------------------------- */
/* Vector, table, workbook and chart data                                      */
/* -------------------------------------------------------------------------- */

export interface StudioPathNode {
  id: string;
  kind: StudioPathNodeKind;
  x: number;
  y: number;
  cp1?: StudioPoint;
  cp2?: StudioPoint;
}

export interface StudioShapeData {
  shapeKind: StudioShapeKind;
  path?: string | null;
  nodes?: StudioPathNode[];
  points?: StudioPoint[];
  cornerRadius?: number;
  sides?: number;
  innerRadius?: number;
  depth?: number;
  perspective?: number;
  operations?: StudioPathOperation[];
}

export interface StudioLineData {
  lineKind: StudioLineKind;
  points: StudioPoint[];
  startArrow?: boolean;
  endArrow?: boolean;
  dash?: "solid" | "dash" | "dot" | "dashDot";
  connectorStartObjectId?: string | null;
  connectorEndObjectId?: string | null;
}

export interface StudioTableColumn {
  id: string;
  label: string;
  width?: number;
  hidden?: boolean;
  dataType?: StudioCellValueKind;
}

export interface StudioTableRow {
  id: string;
  height?: number;
  hidden?: boolean;
  isHeader?: boolean;
}

export interface StudioTableCell {
  id: string;
  rowIndex: number;
  columnIndex: number;
  address?: string;
  value?: string | number | boolean | null;
  rawValue?: string | number | boolean | null;
  calculatedValue?: string | number | boolean | null;
  valueKind?: StudioCellValueKind;
  formula?: string | null;
  formulaError?: StudioFormulaErrorKind | null;
  rowSpan?: number;
  colSpan?: number;
  textStyle?: StudioTextStyle;
  fill?: string | null;
  borders?: {
    top?: StudioBorderStyle;
    right?: StudioBorderStyle;
    bottom?: StudioBorderStyle;
    left?: StudioBorderStyle;
  };
  style?: Record<string, unknown>;
}

export interface StudioSortRule {
  columnIndex: number;
  direction: "asc" | "desc";
}

export interface StudioFilterRule {
  columnIndex: number;
  operator:
    | "equals"
    | "notEquals"
    | "contains"
    | "startsWith"
    | "endsWith"
    | "greaterThan"
    | "lessThan"
    | "between"
    | "empty"
    | "notEmpty";
  value?: string | number | boolean | null;
  secondValue?: string | number | boolean | null;
}

export interface StudioTableData {
  rows: StudioTableRow[];
  columns: StudioTableColumn[];
  cells: StudioTableCell[];
  caption?: string | null;
  showHeader?: boolean;
  showGrid?: boolean;
  frozenRows?: number;
  frozenColumns?: number;
  mergedCells?: Array<{
    rowIndex: number;
    columnIndex: number;
    rowSpan: number;
    colSpan: number;
  }>;
  sortRules?: StudioSortRule[];
  filterRules?: StudioFilterRule[];
}

export interface StudioSheetData extends StudioTableData {
  sheetName: string;
  activeCellAddress?: string | null;
  selectedRange?: string | null;
  namedRanges?: Array<{
    name: string;
    range: string;
  }>;
  formulaMode?: boolean;
  recalculationMode?: "auto" | "manual";
}

export interface StudioWorkbookSheet {
  id: string;
  name: string;
  orderIndex: number;
  data: StudioSheetData;
  hidden?: boolean;
}

export interface StudioWorkbookData {
  activeSheetId?: string | null;
  sheets: StudioWorkbookSheet[];
  namedRanges?: Array<{
    name: string;
    sheetId: string;
    range: string;
  }>;
  calculationMode?: "auto" | "manual";
  locale?: string;
  timezone?: string;
}

export interface StudioChartSeries {
  name: string;
  values: number[];
  color?: string;
}

export interface StudioChartData {
  chartKind: StudioChartKind;
  sourceObjectId?: string | null;
  sourceRange?: string | null;
  labels?: string[];
  series?: StudioChartSeries[];
  title?: string | null;
  subtitle?: string | null;
  xAxisTitle?: string | null;
  yAxisTitle?: string | null;
  showLegend?: boolean;
  showDataLabels?: boolean;
  stacked?: boolean;
}

/* -------------------------------------------------------------------------- */
/* IDE, runtime, game and simulation data                                      */
/* -------------------------------------------------------------------------- */

export interface StudioIdeConsoleEntry {
  id: string;
  level: "log" | "info" | "warn" | "error" | "result";
  message: string;
  createdAt: number;
}

export interface StudioIdeFile {
  id: string;
  name: string;
  language: StudioCodeLanguage;
  content: string;
  orderIndex: number;
  readonly?: boolean;
  hidden?: boolean;
}

export interface StudioIdeTest {
  id: string;
  label: string;
  description?: string | null;
  expectedOutput?: string | null;
  testCode?: string | null;
  points?: number;
}

export interface StudioIdeRuntimeData {
  status: StudioIdeRunStatus;
  previewHtml?: string | null;
  previewUrl?: string | null;
  consoleEntries?: StudioIdeConsoleEntry[];
  lastRunAt?: number | null;
  lastError?: string | null;
  allowDomPreview?: boolean;
  allowConsoleCapture?: boolean;
}

export interface StudioIdeAssetData {
  mode: StudioIdeMode;
  runMode: StudioIdeRunMode;
  title: string;
  instructions?: string | null;
  starterFiles: StudioIdeFile[];
  solutionFiles?: StudioIdeFile[];
  tests?: StudioIdeTest[];
  activeFileId?: string | null;
  consoleOutput?: string | null;
  previewHtml?: string | null;
  runtime?: StudioIdeRuntimeData;
  allowRun?: boolean;
  allowReset?: boolean;
  allowSolutionReveal?: boolean;
  metadata?: Record<string, unknown>;
}

export interface StudioRuntimeVariable {
  name: string;
  value: string | number | boolean;
  kind: "text" | "number" | "boolean";
}

export interface StudioPhysicsData {
  enabled?: boolean;
  bodyType?: "static" | "dynamic" | "kinematic";
  mass?: number;
  gravityScale?: number;
  friction?: number;
  restitution?: number;
  collider?: "box" | "circle" | "polygon" | "mesh";
}

export interface StudioGameData {
  entityType?: "player" | "enemy" | "collectible" | "projectile" | "platform" | "sensor" | "custom";
  velocity?: StudioPoint;
  acceleration?: StudioPoint;
  physics?: StudioPhysicsData;
  tags?: string[];
  scripts?: Array<{
    id: string;
    name: string;
    language: StudioCodeLanguage;
    content: string;
  }>;
}

export interface StudioCameraData {
  targetObjectId?: string | null;
  zoom?: number;
  viewport?: StudioRect;
  followTarget?: boolean;
  shake?: {
    intensity: number;
    durationMs: number;
  } | null;
}

/* -------------------------------------------------------------------------- */
/* Imports, exports, plugins, AI and history                                   */
/* -------------------------------------------------------------------------- */

export interface StudioImportData {
  sourceFormat: StudioImportFormat;
  sourceName: string;
  importedAt: number;
  originalMimeType?: string | null;
  originalSizeBytes?: number | null;
  warnings?: string[];
  mapping?: Record<string, unknown>;
}

export interface StudioImportJob extends StudioBase {
  projectId: string;
  assetId?: string | null;
  sourceFormat: StudioImportFormat | StudioAssetKind;
  targetKind?: StudioProjectKind | StudioObjectKind | null;
  status: StudioJobStatus;
  progress?: number;
  message?: string | null;
  warnings?: string[];
  errors?: string[];
  outputProjectId?: string | null;
  outputSceneId?: string | null;
  outputObjectIds?: string[];
  metadata?: Record<string, unknown>;
}

export interface StudioCommand {
  id: string;
  label: string;
  group:
    | "file"
    | "edit"
    | "insert"
    | "format"
    | "arrange"
    | "layout"
    | "table"
    | "sheet"
    | "chart"
    | "run"
    | "export"
    | "plugin";
  shortcut?: string;
  enabled?: boolean;
}

export interface StudioPlugin extends StudioBase {
  projectId?: string | null;
  name: string;
  version: string;
  enabled: boolean;
  commands?: StudioCommand[];
  objectKinds?: string[];
  importFormats?: StudioImportFormat[];
  exportFormats?: StudioExportFormat[];
  metadata?: Record<string, unknown>;
}

export interface StudioAIRevision extends StudioBase {
  projectId: string;
  sceneId?: string | null;
  objectId?: string | null;
  prompt: string;
  status: StudioJobStatus;
  generatedObjectIds?: string[];
  beforeSnapshot?: unknown;
  afterSnapshot?: unknown;
  message?: string | null;
  metadata?: Record<string, unknown>;
}

export interface StudioHistoryEntry extends StudioBase {
  projectId: string;
  sceneId?: string | null;
  objectId?: string | null;
  operation: StudioHistoryOperation;
  label: string;
  before?: unknown;
  after?: unknown;
  groupId?: string | null;
  metadata?: Record<string, unknown>;
}

/* -------------------------------------------------------------------------- */
/* Main records                                                               */
/* -------------------------------------------------------------------------- */

export interface StudioProject extends StudioBase {
  name: string;
  kind: StudioProjectKind;
  description?: string | null;
  thumbnailDataUrl?: string | null;
  activeSceneId?: string | null;
  activeArtboardId?: string | null;
  activeThemeId?: string | null;

  width: number;
  height: number;
  fps: number;
  durationMs: number;

  layout?: StudioPageLayout;
  runtimeVariables?: StudioRuntimeVariable[];
  importData?: StudioImportData | null;
  settings?: Record<string, unknown>;
}

export interface StudioScene extends StudioBase {
  projectId: string;
  name: string;
  orderIndex: number;
  thumbnailDataUrl?: string | null;

  width: number;
  height: number;
  durationMs: number;
  background: string;

  layout?: Partial<StudioPageLayout>;
  runtimeVariables?: StudioRuntimeVariable[];
  importData?: StudioImportData | null;
  notes?: string | null;
  settings?: Record<string, unknown>;
}

export interface StudioCanvasObject extends StudioBase {
  projectId: string;
  sceneId: string;
  artboardId?: string | null;
  layerId?: string | null;
  masterId?: string | null;
  componentId?: string | null;
  componentInstanceId?: string | null;

  kind: StudioObjectKind;
  name: string;

  x: number;
  y: number;
  width: number;
  height: number;

  rotation: number;
  opacity: number;
  zIndex: number;

  scaleX?: number;
  scaleY?: number;
  transform3d?: StudioTransform3D | null;

  locked?: boolean;
  hidden?: boolean;
  visibility?: StudioVisibility;

  text?: string | null;
  richText?: unknown;
  styleId?: string | null;

  fill?: string | null;
  stroke?: string | null;
  strokeWidth?: number;
  blendMode?: StudioBlendMode;

  fontSize?: number;
  fontFamily?: string;
  fontWeight?: string;
  textAlign?: StudioHorizontalAlign;
  verticalAlign?: StudioVerticalAlign;
  textStyle?: StudioTextStyle;

  assetId?: string | null;

  radius?: number;
  borderRadius?: number;

  parentObjectId?: string | null;
  constraints?: StudioConstraints;
  autoLayout?: StudioAutoLayout;

  shapeData?: StudioShapeData | null;
  lineData?: StudioLineData | null;
  tableData?: StudioTableData | null;
  sheetData?: StudioSheetData | null;
  workbookData?: StudioWorkbookData | null;
  chartData?: StudioChartData | null;
  linkData?: StudioLinkData | null;
  effects?: StudioObjectEffects | null;
  gameData?: StudioGameData | null;
  cameraData?: StudioCameraData | null;
  importData?: StudioImportData | null;

  metadata?: Record<string, unknown>;
  style?: Record<string, unknown>;
}

export interface StudioAsset extends StudioBase {
  projectId: string;

  kind: StudioAssetKind;
  name: string;

  mimeType: string;
  sizeBytes: number;
  dataUrl: string;

  durationMs?: number | null;
  width?: number | null;
  height?: number | null;

  ideData?: StudioIdeAssetData | null;
  importData?: StudioImportData | null;
  metadata?: Record<string, unknown>;
}

export interface StudioTimelineTrack extends StudioBase {
  projectId: string;
  sceneId: string;
  artboardId?: string | null;

  name: string;
  orderIndex: number;

  muted?: boolean;
  locked?: boolean;
  collapsed?: boolean;
}

export interface StudioTimelineItem extends StudioBase {
  projectId: string;
  sceneId: string;
  trackId: string;

  objectId?: string | null;

  label: string;
  startMs: number;
  durationMs: number;

  property?:
    | "x"
    | "y"
    | "width"
    | "height"
    | "opacity"
    | "scale"
    | "rotation"
    | "fill"
    | "stroke"
    | "fontSize"
    | "shadow"
    | "path"
    | "camera"
    | "velocity"
    | "chartData"
    | "sheetRange";

  fromValue?: number | string | Record<string, unknown> | null;
  toValue?: number | string | Record<string, unknown> | null;

  easing?: "linear" | "easeIn" | "easeOut" | "easeInOut";
}

export interface StudioKeyframe extends StudioBase {
  projectId: string;
  sceneId: string;
  objectId: string;
  property: StudioTimelineItem["property"];
  timeMs: number;
  value: number | string | Record<string, unknown> | null;
  easing?: StudioTimelineItem["easing"];
}

export interface StudioAnimation extends StudioBase {
  projectId: string;
  sceneId: string;
  objectId?: string | null;
  name: string;
  durationMs: number;
  delayMs?: number;
  loop?: boolean;
  autoplay?: boolean;
  keyframeIds?: string[];
  motionPathObjectId?: string | null;
}

export interface StudioInteraction extends StudioBase {
  projectId: string;
  sceneId: string;

  objectId?: string | null;

  trigger: StudioInteractionTrigger;
  action: StudioInteractionAction;

  targetSceneId?: string | null;
  targetObjectId?: string | null;

  variableName?: string | null;
  value?: string | number | boolean | null;

  url?: string | null;
  timeMs?: number | null;
  commandId?: string | null;

  metadata?: Record<string, unknown>;
}

export interface StudioVariable extends StudioBase {
  projectId: string;
  sceneId?: string | null;

  name: string;
  value: string | number | boolean;
  kind: "text" | "number" | "boolean";

  scope: "project" | "scene";
}

export interface StudioTemplate extends StudioBase {
  name: string;
  kind: StudioProjectKind;

  description?: string | null;
  thumbnailDataUrl?: string | null;

  projectSnapshot: unknown;
  tags?: string[];
}

export interface StudioModule {
  id: string;
  label: string;
  kind: StudioModuleKind;
  description: string;
  phase: number;
  enabled: boolean;
}

export interface StudioExportJob extends StudioBase {
  projectId: string;

  format: StudioExportFormat;
  status: StudioJobStatus;

  progress?: number;
  outputDataUrl?: string | null;
  outputAssetId?: string | null;
  message?: string | null;
  warnings?: string[];
  errors?: string[];

  metadata?: Record<string, unknown>;
}
