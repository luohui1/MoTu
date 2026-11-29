/*
 * 笔记元数据（外壳侧）。PRD 3.1 创建模型：新建时五选一，导图是独立的笔记类型。
 * 笔记正文由 Rust 引擎读写（同目录下的 note.db / 资源），外壳只读写 meta.json 用来列表展示与打开。
 *
 * 工作空间目录结构（应用沙盒 filesDir/workspace/）：
 *   workspace/
 *     notes/<id>/meta.json      ← 本文件定义的结构
 *     notes/<id>/note.db        ← 引擎负责（尚未接入）
 *     docs/<hash>.pdf           ← 外部 PDF 无法持久化授权时的沙盒副本
 */
export enum NoteKind {
  /** 思维导图笔记 */
  Map = 'map',
  /** 富文本笔记 */
  Rich = 'rich',
  /** 手写笔记 */
  Ink = 'ink',
  /** 画布 */
  Canvas = 'canvas',
  /** 学习集（带文档） */
  StudySet = 'studyset'
}

export class DocRef {
  /** 外部文件 uri（DocumentViewPicker 返回的 file://docs/...） */
  uri: string = '';
  /** 显示名 */
  name: string = '';
  /** 是否已持久化授权（fileShare.persistPermission 成功） */
  persisted: boolean = false;
  /** 无法持久化时，拷进沙盒的副本路径（为空表示没有副本） */
  localCopy: string = '';
}

export class NoteMeta {
  id: string = '';
  kind: NoteKind = NoteKind.Map;
  title: string = '';
  /** 毫秒时间戳 */
  created: number = 0;
  updated: number = 0;
  docs: DocRef[] = [];
  /** meta 格式版本 */
  v: number = 1;
  // —— 组织（文档/04 1.1；存在 relationalStore 的 note 表，见 NoteStore.ets）——
  notebookId: string = '';
  /** 空 = 笔记本根下 */
  folderId: string = '';
  starred: boolean = false;
  pinned: boolean = false;
  /** 列表摘要（前 120 字） */
  summary: string = '';
  /** 0 = 未删除；否则为移进回收站的时间 */
  deletedAt: number = 0;
  /**
   * 手写笔记的纸张 id（素材/纸张/ 文件名去掉 -light.svg，如 'ruled-8mm'；空 = 用全局 paperId / 空白）。
   * 模板中心“手写纸张 → 使用”写入；手写页读它优先于全局纸张（pen-strokes A2，与 C 组 2026-11-06 约定）
   */
  paper: string = '';
}

/** 笔记本（有封面色；默认一本"我的笔记"不可删） */
export class NotebookInfo {
  id: string = '';
  name: string = '';
  /** 封面：八个语义色之一（sky / rose / amber / lemon / mint / teal / violet / pink） */
  cover: string = 'sky';
  sort: number = 0;
  created: number = 0;
  /** 未删除的笔记数（查询时算） */
  count: number = 0;
}

/** 文件夹（可嵌套；parentId 空 = 笔记本根） */
export class FolderInfo {
  id: string = '';
  notebookId: string = '';
  parentId: string = '';
  name: string = '';
  sort: number = 0;
  created: number = 0;
}

export class NoteKinds {
  static label(kind: NoteKind): string {
    switch (kind) {
      case NoteKind.Map:
        return '思维导图笔记';
      case NoteKind.Rich:
        return '富文本笔记';
      case NoteKind.Ink:
        return '手写笔记';
      case NoteKind.Canvas:
        return '画布';
      case NoteKind.StudySet:
        return '学习集';
      default:
        return '笔记';
    }
  }

  /** 一句话说明（新建菜单用） */
  static hint(kind: NoteKind): string {
    switch (kind) {
      case NoteKind.Map:
        return '卡片自由连接，支持手写公式与自动排版';
      case NoteKind.Rich:
        return '块式编辑器，可内嵌手写、画布、公式';
      case NoteKind.Ink:
        return '原生低延迟笔锋，纸面自由书写';
      case NoteKind.Canvas:
        return '自由画布：图形、连线、手绘、文本框';
      case NoteKind.StudySet:
        return '导入 PDF，得到"文档 + 关联导图"';
      default:
        return '';
    }
  }

  /** Lucide 图标名 */
  static icon(kind: NoteKind): string {
    switch (kind) {
      case NoteKind.Map:
        return 'network';
      case NoteKind.Rich:
        return 'notebook-pen';
      case NoteKind.Ink:
        return 'pen-tool';
      case NoteKind.Canvas:
        return 'shapes';
      case NoteKind.StudySet:
        return 'book-open';
      default:
        return 'file-text';
    }
  }

  /**
   * 新建流程里可选的类型。2026-11-06 用户决定：产品只做手写笔记 + 导图，富文本彻底不做；
   * 画布 / 学习集也不再出现在新建流程里（枚举保留，只为兼容旧数据与 PDF 导入入口）。
   */
  static readonly all: NoteKind[] = [NoteKind.Ink, NoteKind.Map];
}

/** "今天 18:39" / "昨天" / "11月2日" */
export function formatTime(ms: number): string {
  if (ms <= 0) {
    return '';
  }
  const d: Date = new Date(ms);
  const now: Date = new Date();
  const pad = (n: number): string => (n < 10 ? '0' : '') + n.toString();
  const sameDay: boolean = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const y: Date = new Date(now.getTime() - 86400000);
  if (d.getFullYear() === y.getFullYear() && d.getMonth() === y.getMonth() && d.getDate() === y.getDate()) {
    return '昨天';
  }
  if (d.getFullYear() === now.getFullYear()) {
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
