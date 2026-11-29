/**
 * 墨图 Web 端核心数据结构与色彩体系（对应产品级 2.0 素宣与松烟规范）。
 */

export type SemanticColor = 'sky' | 'mint' | 'amber' | 'rose' | 'violet' | 'teal' | 'pink' | 'lemon';
export type Appearance = 'light' | 'dark';
export type SortMode = 'updated' | 'created' | 'title';
export type NoteKind = 'map' | 'ink';
export type CardShape = 'rounded' | 'rect' | 'pill' | 'underline' | 'none';
export type CardFill = 'soft' | 'solid' | 'none';
export type StrokeTool = 'fountain' | 'ballpoint' | 'highlighter';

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

export interface MindNode {
  id: string;
  parentId: string | null;
  title: string;
  body?: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  color: SemanticColor;
  shape?: CardShape;
  fill?: CardFill;
  borderW?: 0 | 1 | 2;
  lineDash?: boolean;
  lineW?: 1 | 2 | 3;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  textColor?: string;
  imageUrl?: string;
  collapsed?: boolean;
}

export interface RelationLink {
  id: string;
  fromId: string;
  toId: string;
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
  tool: StrokeTool;
  color: string;
  width: number;
  points: StrokePoint[];
}

export interface MapDocument {
  nodes: MindNode[];
  relations: RelationLink[];
  frames: MindFrame[];
  strokes: InkStroke[];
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
}

export interface InkDocument {
  pages: InkPage[];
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
  mapDoc?: MapDocument;
  inkDoc?: InkDocument;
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

export interface AppPrefs {
  appearance: Appearance;
  sortMode: SortMode;
  sidebarOpen: boolean;
}

export interface WorkspaceData {
  version: number;
  notebooks: Notebook[];
  folders: Folder[];
  tags: Tag[];
  notes: NoteItem[];
  prefs: AppPrefs;
}

export type HomeSection = 'home' | 'recent' | 'starred' | 'notebook' | 'tags' | 'templates' | 'search' | 'trash';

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

export interface PaperCatalogItem {
  id: string;
  name: string;
  lightUrl: string;
  darkUrl: string;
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
