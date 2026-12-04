/**
 * 墨图（MoTu）Web 3.0 核心数据结构与色彩体系（素宣 / 松烟双主题 + 四合一工作台）。
 */

export type SemanticColor = 'sky' | 'mint' | 'amber' | 'rose' | 'violet' | 'teal' | 'pink' | 'lemon';
export type Appearance = 'light' | 'dark';
export type SortMode = 'updated' | 'created' | 'title';
export type NoteKind = 'doc' | 'map' | 'ink' | 'study';
export type CardShape = 'rounded' | 'rect' | 'pill' | 'underline' | 'none';
export type CardFill = 'soft' | 'solid' | 'none';
export type MapLayout = 'logic-right' | 'mind-bi' | 'org-down' | 'timeline' | 'fishbone' | 'free';
export type LineRouteStyle = 'curve' | 'elbow' | 'straight';
export type LineDashStyle = 'solid' | 'dashed' | 'dotted';
export type PortSide = 'auto' | 'n' | 's' | 'e' | 'w';
export type StrokeTool = 'fountain' | 'brush' | 'ballpoint' | 'pencil' | 'highlighter' | 'laser' | 'mask';
export type ActiveCanvasTool = 'hand' | StrokeTool | 'eraser' | 'lasso';
export type PenDockPlacement = 'bottom' | 'left' | 'right' | 'top';

export interface PenSlotConfig {
  color: string;
  size: number;
  thinning: number;
  streamline: number;
  opacity: number;
}

export interface BrushSettings {
  tool: ActiveCanvasTool;
  lastPen: StrokeTool;
  color: string;
  size: number;
  thinning: number;
  streamline: number;
  opacity: number;
  /** 每支画笔各自独立的墨色、粗细、浓淡与笔锋配置 */
  penConfigs?: Partial<Record<StrokeTool, PenSlotConfig>>;
  dockPlacement?: PenDockPlacement;
  dockCollapsed?: boolean;
  /** 自由拖拽位置（相对于宿主容器宽高的归一化坐标 0..1，跨屏幕旋转自动夹紧不越界） */
  dockFreePos?: { xRatio: number; yRatio: number } | null;
  /** 画笔工具栏整体缩放倍率（0.62 ~ 1.35），支持右下斜角拖拽无级调节大小 */
  dockScale?: number;
}

export interface SemanticColorSpec {
  key: SemanticColor;
  label: string;
  hex: string;
  darkHex: string;
  soft: string;
  darkSoft: string;
}

export const SEMANTIC_COLORS: SemanticColorSpec[] = [
  { key: 'sky', label: '晴空蓝', hex: '#245BDB', darkHex: '#60A5FA', soft: '#E8EFFD', darkSoft: 'rgba(96,165,250,0.18)' },
  { key: 'mint', label: '薄荷绿', hex: '#1CA872', darkHex: '#38BB85', soft: '#DDF5EA', darkSoft: 'rgba(56,187,133,0.18)' },
  { key: 'amber', label: '琥珀橙', hex: '#E59917', darkHex: '#EBA329', soft: '#FEF3C7', darkSoft: 'rgba(235,163,41,0.18)' },
  { key: 'rose', label: '珊瑚红', hex: '#E04457', darkHex: '#EC7784', soft: '#FDE8EB', darkSoft: 'rgba(236,119,132,0.18)' },
  { key: 'violet', label: '紫罗兰', hex: '#7C3AED', darkHex: '#A07CF1', soft: '#EDE9FE', darkSoft: 'rgba(160,124,241,0.18)' },
  { key: 'teal', label: '青碧色', hex: '#14B8A6', darkHex: '#1EBEAC', soft: '#D5F5F0', darkSoft: 'rgba(30,190,172,0.18)' },
  { key: 'pink', label: '樱花粉', hex: '#EC4899', darkHex: '#E766A6', soft: '#FCE7F3', darkSoft: 'rgba(231,102,166,0.18)' },
  { key: 'lemon', label: '柠檬黄', hex: '#D4A514', darkHex: '#E6C96C', soft: '#FBF3C9', darkSoft: 'rgba(230,201,108,0.18)' }
];

export const TEXT_INK_COLORS: string[] = [
  '#17191E',
  '#5A606D',
  '#245BDB',
  '#1CA872',
  '#E59917',
  '#E04457',
  '#7C3AED',
  '#14B8A6',
  '#FFFFFF'
];

export function semanticSpec(color: SemanticColor | undefined): SemanticColorSpec {
  return SEMANTIC_COLORS.find((c) => c.key === color) ?? SEMANTIC_COLORS[0];
}

export interface ReviewCardState {
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  lastReviewAt?: number;
  dueAt: number;
}

export interface DocTodoItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface MindNode {
  id: string;
  parentId: string | null;
  title: string;
  body?: string;
  formula?: string;
  edgeLabel?: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  color: SemanticColor;
  shape?: CardShape;
  fill?: CardFill;
  borderW?: 0 | 1 | 2;
  lineStyle?: LineRouteStyle;
  lineDash?: boolean;
  lineW?: 1 | 2 | 3;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  textColor?: string;
  imageUrl?: string;
  videoUrl?: string;
  todos?: DocTodoItem[];
  tags?: string[];
  collapsed?: boolean;
  priority?: 1 | 2 | 3 | 4;
  progress?: number;
  pdfPage?: number;
  pdfQuote?: string;
  flashcard?: boolean;
  review?: ReviewCardState;
}

export interface RelationLink {
  id: string;
  fromId: string;
  toId: string;
  fromPort?: PortSide;
  toPort?: PortSide;
  style?: LineRouteStyle;
  dash?: LineDashStyle;
  color?: string;
  width?: number;
  bendOffset?: { x: number; y: number };
  label?: string;
  arrow?: 'none' | 'to' | 'both';
}

export interface MindFrame {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: SemanticColor;
}

export interface StrokePoint {
  x: number;
  y: number;
  p: number;
}

export interface InkStroke {
  id: string;
  cardId?: string;
  tool: StrokeTool;
  color: string;
  width: number;
  points: StrokePoint[];
  thinning?: number;
  streamline?: number;
  opacity?: number;
}

export type ParametricKind =
  | 'cuboid'
  | 'cube'
  | 'cylinder'
  | 'cone'
  | 'prism3'
  | 'pyramid4'
  | 'sphere'
  | 'axes3d'
  | 'axes2d'
  | 'triangle'
  | 'parallelogram'
  | 'sector';

export type ProjectionView = '3d' | 'front' | 'side' | 'top' | 'net';

export interface ParametricFaceColors {
  top?: string;
  front?: string;
  side?: string;
  base?: string;
  back?: string;
  left?: string;
}

export interface ParametricShapeSpec {
  kind: ParametricKind;
  view: ProjectionView;
  length: number;
  width: number;
  height: number;
  angleDeg?: number;
  apexRatio?: number;
  rotX?: number;
  rotY?: number;
  unfold?: number;
  showHiddenEdges: boolean;
  showDimensions: boolean;
  faceColors: ParametricFaceColors;
  faceOpacity?: number;
}

export interface ShapePathItem {
  d: string;
  role?: string;
}

export interface InkShapeItem {
  id: string;
  shapeId: string;
  name: string;
  viewBox: string;
  paths: ShapePathItem[];
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  fill?: string;
  fillColor?: string;
  strokeStyle?: 'solid' | 'dashed';
  strokeWidth?: number;
  label?: string;
  parametric?: ParametricShapeSpec;
}

export interface CanvasMediaItem {
  id: string;
  kind: 'image' | 'video' | 'html';
  src: string;
  caption?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type StickyNoteColor = 'butter' | 'blush' | 'sage' | 'sky' | 'peach';

export interface StickyNoteItem {
  id: string;
  text: string;
  color: StickyNoteColor;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MindSummaryItem {
  id: string;
  parentId: string | null;
  nodeIds: string[];
  label: string;
}

export interface InkTextItem {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  latex?: string;
}

export interface FormulaWidgetItem {
  id: string;
  latex: string;
  x: number;
  y: number;
  fontSize?: number;
  color?: string;
}

export interface MaskTapeItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  revealed?: boolean;
}

export interface MapDocument {
  nodes: MindNode[];
  relations: RelationLink[];
  frames: MindFrame[];
  strokes: InkStroke[];
  shapes?: InkShapeItem[];
  mediaItems?: CanvasMediaItem[];
  stickies?: StickyNoteItem[];
  summaries?: MindSummaryItem[];
  formulas?: FormulaWidgetItem[];
  layout?: MapLayout;
  treeLineStyle?: LineRouteStyle;
  view?: {
    panX: number;
    panY: number;
    zoom: number;
  };
}

export interface InkPage {
  id: string;
  paperId?: string;
  strokes: InkStroke[];
  texts?: InkTextItem[];
  masks?: MaskTapeItem[];
  shapes?: InkShapeItem[];
  media?: CanvasMediaItem[];
  stickies?: StickyNoteItem[];
  formulas?: FormulaWidgetItem[];
}

export interface InkDocument {
  pages: InkPage[];
}

export type DocBlockType =
  | 'heading'
  | 'paragraph'
  | 'todo'
  | 'list'
  | 'callout'
  | 'quote'
  | 'code'
  | 'table'
  | 'math'
  | 'ink'
  | 'canvas'
  | 'image'
  | 'video'
  | 'audio'
  | 'toggle'
  | 'columns'
  | 'progress'
  | 'divider';

export type DocBlock =
  | { id: string; type: 'heading'; level: 1 | 2 | 3; text: string }
  | { id: string; type: 'paragraph'; text: string; placeholder?: string }
  | { id: string; type: 'todo'; items: DocTodoItem[] }
  | { id: string; type: 'list'; style: 'bullet' | 'numbered'; items: string[] }
  | { id: string; type: 'callout'; kind: 'tip' | 'info' | 'warn'; title: string; text: string }
  | { id: string; type: 'quote'; text: string; source?: string }
  | { id: string; type: 'code'; language: string; code: string }
  | { id: string; type: 'table'; header: string[]; rows: string[][] }
  | { id: string; type: 'math'; latex: string; caption?: string }
  | { id: string; type: 'ink'; height: number; hint?: string; strokes: InkStroke[]; recognizedLatex?: string }
  | { id: string; type: 'canvas'; height: number; shapes: InkShapeItem[]; caption?: string }
  | { id: string; type: 'image'; src: string; caption?: string; widthPct?: 50 | 75 | 100 }
  | { id: string; type: 'video'; src: string; caption?: string; wide?: boolean }
  | { id: string; type: 'audio'; src: string; title?: string }
  | { id: string; type: 'toggle'; title: string; body: string; open?: boolean }
  | { id: string; type: 'columns'; leftTitle: string; leftBody: string; rightTitle: string; rightBody: string }
  | { id: string; type: 'progress'; title: string; percent: number; note?: string }
  | { id: string; type: 'divider' };

export interface DocDocument {
  blocks: DocBlock[];
  linkedNoteIds?: string[];
  formulas?: FormulaWidgetItem[];
  strokes?: InkStroke[];
  htmlCards?: CanvasMediaItem[];
}

export interface StudyHighlight {
  id: string;
  page: number;
  quote: string;
  nodeId?: string;
  color: SemanticColor;
  createdAt: number;
}

export interface StudyDocument {
  pdfBlobKey?: string;
  pdfName: string;
  isSamplePdf?: boolean;
  totalPages?: number;
  activePage?: number;
  scale?: number;
  highlights?: StudyHighlight[];
  pageStrokes?: Record<number, InkStroke[]>;
  pageMasks?: Record<number, MaskTapeItem[]>;
}

export interface NoteFile {
  id: string;
  path: string;
  type: string;
  src: string;
}

export interface NoteItem {
  id: string;
  kind: NoteKind;
  title: string;
  notebookId: string;
  folderId: string;
  tagIds: string[];
  starred: boolean;
  pinned: boolean;
  trashed: boolean;
  themeId: string;
  paperId: string;
  createdAt: number;
  updatedAt: number;
  docDoc?: DocDocument;
  mapDoc?: MapDocument;
  inkDoc?: InkDocument;
  studyDoc?: StudyDocument;
  files?: NoteFile[];
  fileFolders?: string[];
}

export interface Notebook {
  id: string;
  name: string;
  cover: SemanticColor;
  createdAt: number;
}

export interface Folder {
  id: string;
  notebookId: string;
  parentId: string;
  name: string;
}

export interface Tag {
  id: string;
  name: string;
  color: SemanticColor;
}

export interface AiVisionPrefs {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AppPrefs {
  appearance: Appearance;
  sortMode: SortMode;
  sidebarOpen: boolean;
  openTabIds?: string[];
  activeTabId?: string | null;
  splitTabId?: string | null;
  aiVision?: Omit<AiVisionPrefs, 'apiKey'>;
  /** 专用的 HTML 演示动画静态库地址（默认指向 MoTu-Demos GitHub Pages） */
  demoHubUrl?: string;
}

export interface WorkspaceData {
  version: number;
  notebooks: Notebook[];
  folders: Folder[];
  tags: Tag[];
  notes: NoteItem[];
  prefs: AppPrefs;
}

export type HomeSection =
  | 'home'
  | 'recent'
  | 'starred'
  | 'notebook'
  | 'tags'
  | 'search'
  | 'trash';

export interface ThemeNodeStyle {
  fill: string;
  text: string;
  stroke: string | null;
  strokeWidth: number;
  radius: number;
  fontSize: number;
  fontWeight: number;
  accentBar: number;
  paddingX: number;
  paddingY: number;
  minHeight: number;
}

export interface ThemeVariant {
  canvas: {
    background: string;
    pattern: string;
    patternColor: string;
    patternGap: number;
  };
  root: ThemeNodeStyle;
  level1: ThemeNodeStyle;
  level2: ThemeNodeStyle;
  level3: ThemeNodeStyle;
  edge: {
    style: string;
    width: { rootToLevel1: number; level1: number; deeper: number };
    color: string;
    opacity: number;
  };
  branchColors: Record<string, string>;
  branchSoftColors: Record<string, string>;
  relation?: {
    color: string;
    width: number;
    dash?: number[];
    arrow?: string;
    labelFill?: string;
    labelText?: string;
  };
}

export interface ThemeCatalogItem {
  id: string;
  name: string;
  description: string;
  variants: {
    light: ThemeVariant;
    dark: ThemeVariant;
  };
}

export interface TemplateNodeSeed {
  title: string;
  formula?: string;
  children?: TemplateNodeSeed[];
}

export interface TemplateCatalogItem {
  id: string;
  name: string;
  category: string;
  description: string;
  layout?: string;
  root: TemplateNodeSeed;
}

export interface NoteTemplateCatalogItem {
  id: string;
  name: string;
  category: string;
  description: string;
  paper: string;
  icon: string;
  tags: string[];
  blocks: Record<string, unknown>[];
}

export interface PaperCatalogItem {
  id: string;
  name: string;
  lightUrl: string;
  darkUrl: string;
}

export interface SymbolItem {
  label?: string;
  glyph?: string;
  latex: string;
}

export interface SymbolGroup {
  id: string;
  name: string;
  items: SymbolItem[];
}

export interface ShapeCatalogItem {
  id: string;
  name: string;
  category: string;
  viewBox: string;
  defaultSize?: { w: number; h: number };
  paths: ShapePathItem[];
}

export interface SampleDocCatalogItem {
  id: string;
  title: string;
  markdown: string;
}

export function collectDescendantFolderIds(folders: Folder[], rootFolderId: string): Set<string> {
  const result = new Set<string>();
  if (!rootFolderId) return result;
  result.add(rootFolderId);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}

export function buildFolderBreadcrumb(folders: Folder[], folderId: string): Folder[] {
  const trail: Folder[] = [];
  const visited = new Set<string>();
  let curId = folderId;
  while (curId && !visited.has(curId)) {
    visited.add(curId);
    const f = folders.find((x) => x.id === curId);
    if (!f) break;
    trail.unshift(f);
    curId = f.parentId;
  }
  return trail;
}

export function formatRelativeTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}
