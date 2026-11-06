/*
 * 笔记组织数据（文档/04 1.1–1.2）：relationalStore（SQLite）里的笔记本 / 文件夹 / 笔记 / 标签表。
 * 只放列表需要的字段；笔记正文仍在 workspace/notes/<id>/ 下由引擎 / Pen Kit 读写。
 * 启动时 open() 一次（异步），之后读写都用 API 12 起的同步接口（每次只是几行，首页一个查询就能渲染）。
 * 第一次打开时把旧版 meta.json 笔记迁进默认笔记本"我的笔记"。
 * 关系库接口都会抛 BusinessError：每个公开方法自己 try/catch，失败记日志、返回空结果，不让界面崩。
 * 依据：
 *   relationalStore https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-data-relationalstore
 *   （本机 SDK @ohos.data.relationalStore.d.ts：querySync / insertSync / updateSync / executeSync / querySqlSync 均 @since 12）
 */
import { relationalStore } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { Log } from '../common/Log';
import { DocRef, FolderInfo, NotebookInfo, NoteKind, NoteMeta } from './NoteMeta';
import { Workspace } from './Workspace';

/** 默认笔记本（不可删） */
export const DEFAULT_NOTEBOOK: string = 'nb-default';
/** 回收站保留天数 */
const TRASH_DAYS: number = 30;
const DB_VERSION: number = 1;
/** 搜索结果最多取多少篇笔记 */
const SEARCH_LIMIT: number = 60;
/** 一篇笔记里最多列几条卡片命中 */
const CARD_HITS_PER_NOTE: number = 4;

/** 标签（文档/04 1.1：跨笔记本，颜色为八个语义色之一） */
export class TagInfo {
  id: string = '';
  name: string = '';
  color: string = 'sky';
  /** 打了这个标签的未删除笔记数（查询时算） */
  count: number = 0;
}

/** 搜索命中来自哪一块（结果列表按它分组，文档/04 2.8） */
export enum HitSource {
  /** 笔记标题 */
  Title = 0,
  /** 摘要 / 正文 */
  Summary = 1,
  /** 导图卡片标题 / 正文 */
  Card = 2,
  /** 手写识别文字 */
  Ink = 3
}

/** 一条搜索命中：text 是要显示（并高亮）的那一段 */
export class SearchHit {
  noteId: string = '';
  kind: NoteKind = NoteKind.Map;
  noteTitle: string = '';
  notebookId: string = '';
  updated: number = 0;
  source: HitSource = HitSource.Title;
  text: string = '';
}

/** 桩引擎存盘文件（<note.db>.stub.json）里要索引的字段 */
class StubCard {
  title?: string;
  body?: string;
}

class StubMap {
  cards?: StubCard[];
}

class StubFile {
  map?: StubMap;
}

/** 搜索词：按空白拆成若干词，全部出现才算命中 */
export function searchTerms(query: string): string[] {
  const out: string[] = [];
  for (const t of query.trim().split(/\s+/)) {
    if (t.length > 0 && out.indexOf(t) < 0) {
      out.push(t);
    }
  }
  return out;
}

function containsAny(text: string, terms: string[]): boolean {
  const low: string = text.toLowerCase();
  for (const t of terms) {
    if (low.indexOf(t.toLowerCase()) >= 0) {
      return true;
    }
  }
  return false;
}

const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS notebook (id TEXT PRIMARY KEY, name TEXT NOT NULL, cover TEXT NOT NULL DEFAULT 'sky',
     sort INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
     deleted_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS folder (id TEXT PRIMARY KEY, notebook_id TEXT NOT NULL, parent_id TEXT NOT NULL DEFAULT '',
     name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
     deleted_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS note (id TEXT PRIMARY KEY, notebook_id TEXT NOT NULL, folder_id TEXT NOT NULL DEFAULT '',
     type TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
     thumb_path TEXT NOT NULL DEFAULT '', starred INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0,
     docs TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
     deleted_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS note_by_place ON note (notebook_id, folder_id, deleted_at)`,
  `CREATE TABLE IF NOT EXISTS tag (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, color TEXT NOT NULL DEFAULT 'sky')`,
  `CREATE TABLE IF NOT EXISTS note_tag (note_id TEXT NOT NULL, tag_id TEXT NOT NULL, PRIMARY KEY (note_id, tag_id))`,
  // 搜索索引（文档/04 1.2 note_fts 的普通表镜像）：cards = 导图卡片“标题\n正文”逐行，ink = 手写识别文字。
  // 普通表用于 LIKE 退路与取命中片段；FTS 虚表 note_fts 在 ensureSchema 里按分词器可用性另建
  `CREATE TABLE IF NOT EXISTS note_index (note_id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '',
     summary TEXT NOT NULL DEFAULT '', cards TEXT NOT NULL DEFAULT '', ink TEXT NOT NULL DEFAULT '',
     indexed_at INTEGER NOT NULL DEFAULT 0)`
];

const NOTE_COLUMNS: string[] = ['id', 'notebook_id', 'folder_id', 'type', 'title', 'summary', 'starred', 'pinned',
  'docs', 'created_at', 'updated_at', 'deleted_at', 'paper'];

function kindOf(type: string): NoteKind {
  switch (type) {
    case 'rich':
      return NoteKind.Rich;
    case 'ink':
      return NoteKind.Ink;
    case 'canvas':
      return NoteKind.Canvas;
    case 'studyset':
      return NoteKind.StudySet;
    default:
      return NoteKind.Map;
  }
}

function fail(what: string, e: Object): void {
  const err: BusinessError = e as BusinessError;
  Log.e(`笔记数据库：${what} 失败 ${err.code} ${err.message}`);
}

export class NoteStore {
  private db: relationalStore.RdbStore;
  /** FTS 虚表 note_fts 可用（ICU 分词器 + 建表成功）；否则搜索走 LIKE */
  private ftsReady: boolean = false;

  private constructor(db: relationalStore.RdbStore) {
    this.db = db;
  }

  /** 系统是否带 ICU 分词器（isTokenizerSupported 自 API 18；更老的系统直接按不支持） */
  private static icuSupported(): boolean {
    try {
      return relationalStore.isTokenizerSupported(relationalStore.Tokenizer.ICU_TOKENIZER);
    } catch (e) {
      Log.w('isTokenizerSupported 不可用，搜索退回 LIKE');
      return false;
    }
  }

  /** 打开（没有就建）数据库；第一次打开时迁移旧版 meta.json 笔记。打不开返回 undefined */
  static async open(context: common.Context, ws: Workspace): Promise<NoteStore | undefined> {
    try {
      const icu: boolean = NoteStore.icuSupported();
      const config: relationalStore.StoreConfig = { name: 'motu.db', securityLevel: relationalStore.SecurityLevel.S1 };
      if (icu) {
        // 文档/04 1.2：打开库时指定 ICU 分词器（API 17 起），FTS 虚表才能按中文词切分
        config.tokenizer = relationalStore.Tokenizer.ICU_TOKENIZER;
      }
      const db: relationalStore.RdbStore = await relationalStore.getRdbStore(context, config);
      const store: NoteStore = new NoteStore(db);
      store.ensureSchema(ws);
      store.ensureFts(icu);
      return store;
    } catch (e) {
      fail('打开', e as Object);
      return undefined;
    }
  }

  /** 全文索引虚表：ICU 可用时建 fts4(tokenize=icu zh_CN)；建不成就留 ftsReady = false，搜索走 LIKE */
  private ensureFts(icu: boolean): void {
    if (!icu) {
      Log.i('搜索：系统无 ICU 分词器，用 LIKE 子串匹配');
      return;
    }
    try {
      this.db.executeSync('CREATE VIRTUAL TABLE IF NOT EXISTS note_fts USING fts4(note_id, title, summary, cards, ink, ' +
        'tokenize=icu zh_CN)');
      this.ftsReady = true;
      Log.i('搜索：note_fts（fts4 + icu）就绪');
    } catch (e) {
      fail('建 FTS 虚表（退回 LIKE）', e as Object);
      this.ftsReady = false;
    }
  }

  /** 当前搜索用的是 FTS 还是 LIKE（设置页“关于”里显示） */
  searchBackend(): string {
    return this.ftsReady ? 'FTS4 + ICU 分词' : 'LIKE 子串匹配';
  }

  private ensureSchema(ws: Workspace): void {
    try {
      for (const sql of SCHEMA) {
        this.db.executeSync(sql);
      }
      this.ensureColumn('note', 'paper', "TEXT NOT NULL DEFAULT ''");
      if (!this.exists('notebook', DEFAULT_NOTEBOOK, false)) {
        const now: number = Date.now();
        const v: relationalStore.ValuesBucket = {
          'id': DEFAULT_NOTEBOOK, 'name': '我的笔记', 'cover': 'sky', 'sort': 0, 'created_at': now, 'updated_at': now
        };
        this.db.insertSync('notebook', v);
      }
      if (this.db.version < DB_VERSION) {
        this.db.version = DB_VERSION;
      }
      // 每次启动都把库里还没有的 meta.json 笔记收进来（幂等）：兼容旧版本 / 其他分支的包写下的笔记。
      // 彻底删除会连目录一起删，回收站里的还在库里，所以不会把删掉的笔记"复活"
      this.migrateFromFiles(ws);
      const cut: number = Date.now() - TRASH_DAYS * 86400000;
      this.db.executeSync('DELETE FROM notebook WHERE deleted_at > 0 AND deleted_at < ?', [cut]);
      this.db.executeSync('DELETE FROM folder WHERE deleted_at > 0 AND deleted_at < ?', [cut]);
    } catch (e) {
      fail('建表 / 迁移', e as Object);
    }
  }

  /** 旧库补列（SQLite 没有 ADD COLUMN IF NOT EXISTS，先查 PRAGMA table_info） */
  private ensureColumn(table: string, column: string, decl: string): void {
    try {
      const rs: relationalStore.ResultSet = this.db.querySqlSync(`PRAGMA table_info(${table})`);
      let has: boolean = false;
      while (rs.goToNextRow()) {
        if (rs.getString(rs.getColumnIndex('name')) === column) {
          has = true;
        }
      }
      rs.close();
      if (!has) {
        this.db.executeSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`);
        Log.i(`笔记数据库：${table} 补列 ${column}`);
      }
    } catch (e) {
      fail(`补列 ${table}.${column}`, e as Object);
    }
  }

  /** 旧版：每篇笔记一个 meta.json，全部放进"我的笔记"根下 */
  private migrateFromFiles(ws: Workspace): void {
    let added: number = 0;
    for (const m of ws.list()) {
      if (this.get(m.id) === undefined) {
        m.notebookId = DEFAULT_NOTEBOOK;
        this.insertNote(m);
        added++;
      }
    }
    if (added > 0) {
      Log.i(`迁移旧版笔记 ${added} 篇到"我的笔记"`);
    }
  }

  /** 记录存在（aliveOnly：还没删） */
  private exists(table: string, id: string, aliveOnly: boolean): boolean {
    try {
      const p: relationalStore.RdbPredicates = new relationalStore.RdbPredicates(table);
      p.equalTo('id', id);
      if (aliveOnly) {
        p.equalTo('deleted_at', 0);
      }
      const rs: relationalStore.ResultSet = this.db.querySync(p, ['id']);
      const ok: boolean = rs.rowCount > 0;
      rs.close();
      return ok;
    } catch (e) {
      fail(`查询 ${table}`, e as Object);
      return false;
    }
  }

  /** 执行一条写语句 */
  private exec(sql: string, args: relationalStore.ValueType[]): void {
    try {
      this.db.executeSync(sql, args);
    } catch (e) {
      fail(sql.substring(0, 32), e as Object);
    }
  }

  // ---------------- 笔记本 ----------------

  notebooks(): NotebookInfo[] {
    const out: NotebookInfo[] = [];
    try {
      const counts: Map<string, number> = new Map<string, number>();
      const c: relationalStore.ResultSet =
        this.db.querySqlSync('SELECT notebook_id, COUNT(*) AS n FROM note WHERE deleted_at = 0 GROUP BY notebook_id');
      while (c.goToNextRow()) {
        counts.set(c.getString(c.getColumnIndex('notebook_id')), c.getLong(c.getColumnIndex('n')));
      }
      c.close();
      const p: relationalStore.RdbPredicates = new relationalStore.RdbPredicates('notebook');
      p.equalTo('deleted_at', 0).orderByAsc('sort').orderByAsc('created_at');
      const rs: relationalStore.ResultSet = this.db.querySync(p, ['id', 'name', 'cover', 'sort', 'created_at']);
      while (rs.goToNextRow()) {
        const nb: NotebookInfo = new NotebookInfo();
        nb.id = rs.getString(rs.getColumnIndex('id'));
        nb.name = rs.getString(rs.getColumnIndex('name'));
        nb.cover = rs.getString(rs.getColumnIndex('cover'));
        nb.sort = rs.getLong(rs.getColumnIndex('sort'));
        nb.created = rs.getLong(rs.getColumnIndex('created_at'));
        nb.count = counts.get(nb.id) ?? 0;
        out.push(nb);
      }
      rs.close();
    } catch (e) {
      fail('读笔记本', e as Object);
    }
    return out;
  }

  addNotebook(name: string, cover: string): NotebookInfo {
    const nb: NotebookInfo = new NotebookInfo();
    nb.id = 'nb-' + Workspace.newId();
    nb.name = name;
    nb.cover = cover;
    nb.created = Date.now();
    nb.sort = nb.created;
    try {
      const v: relationalStore.ValuesBucket = {
        'id': nb.id, 'name': name, 'cover': cover, 'sort': nb.sort, 'created_at': nb.created, 'updated_at': nb.created
      };
      this.db.insertSync('notebook', v);
    } catch (e) {
      fail('新建笔记本', e as Object);
    }
    return nb;
  }

  updateNotebook(id: string, name: string, cover: string): void {
    this.exec('UPDATE notebook SET name = ?, cover = ?, updated_at = ? WHERE id = ?', [name, cover, Date.now(), id]);
  }

  /** 删除笔记本：笔记本、文件夹、笔记一起进回收站（默认笔记本不可删） */
  deleteNotebook(id: string): boolean {
    if (id === DEFAULT_NOTEBOOK) {
      return false;
    }
    const now: number = Date.now();
    this.exec('UPDATE notebook SET deleted_at = ? WHERE id = ?', [now, id]);
    this.exec('UPDATE folder SET deleted_at = ? WHERE notebook_id = ? AND deleted_at = 0', [now, id]);
    this.exec('UPDATE note SET deleted_at = ? WHERE notebook_id = ? AND deleted_at = 0', [now, id]);
    return true;
  }

  // ---------------- 文件夹 ----------------

  folders(): FolderInfo[] {
    const out: FolderInfo[] = [];
    try {
      const p: relationalStore.RdbPredicates = new relationalStore.RdbPredicates('folder');
      p.equalTo('deleted_at', 0).orderByAsc('sort').orderByAsc('created_at');
      const rs: relationalStore.ResultSet =
        this.db.querySync(p, ['id', 'notebook_id', 'parent_id', 'name', 'sort', 'created_at']);
      while (rs.goToNextRow()) {
        const f: FolderInfo = new FolderInfo();
        f.id = rs.getString(rs.getColumnIndex('id'));
        f.notebookId = rs.getString(rs.getColumnIndex('notebook_id'));
        f.parentId = rs.getString(rs.getColumnIndex('parent_id'));
        f.name = rs.getString(rs.getColumnIndex('name'));
        f.sort = rs.getLong(rs.getColumnIndex('sort'));
        f.created = rs.getLong(rs.getColumnIndex('created_at'));
        out.push(f);
      }
      rs.close();
    } catch (e) {
      fail('读文件夹', e as Object);
    }
    return out;
  }

  addFolder(notebookId: string, parentId: string, name: string): FolderInfo {
    const f: FolderInfo = new FolderInfo();
    f.id = 'fd-' + Workspace.newId();
    f.notebookId = notebookId;
    f.parentId = parentId;
    f.name = name;
    f.created = Date.now();
    f.sort = f.created;
    try {
      const v: relationalStore.ValuesBucket = {
        'id': f.id, 'notebook_id': notebookId, 'parent_id': parentId, 'name': name, 'sort': f.sort,
        'created_at': f.created
      };
      this.db.insertSync('folder', v);
    } catch (e) {
      fail('新建文件夹', e as Object);
    }
    return f;
  }

  renameFolder(id: string, name: string): void {
    this.exec('UPDATE folder SET name = ? WHERE id = ?', [name, id]);
  }

  /** 删除文件夹：连同子文件夹和里面的笔记进回收站 */
  deleteFolder(id: string): void {
    const now: number = Date.now();
    const all: FolderInfo[] = this.folders();
    const ids: string[] = [id];
    for (let i = 0; i < ids.length; i++) {
      for (const f of all) {
        if (f.parentId === ids[i]) {
          ids.push(f.id);
        }
      }
    }
    for (const fid of ids) {
      this.exec('UPDATE folder SET deleted_at = ? WHERE id = ?', [now, fid]);
      this.exec('UPDATE note SET deleted_at = ? WHERE folder_id = ? AND deleted_at = 0', [now, fid]);
    }
  }

  // ---------------- 笔记 ----------------

  /** 未删除的笔记：置顶在前，其余按修改时间倒序 */
  notes(): NoteMeta[] {
    return this.readNotes('deleted_at = 0 ORDER BY pinned DESC, updated_at DESC', []);
  }

  /** 回收站：按删除时间倒序 */
  trash(): NoteMeta[] {
    return this.readNotes('deleted_at > 0 ORDER BY deleted_at DESC', []);
  }

  get(id: string): NoteMeta | undefined {
    const list: NoteMeta[] = this.readNotes('id = ?', [id]);
    return list.length > 0 ? list[0] : undefined;
  }

  private readNotes(where: string, args: relationalStore.ValueType[]): NoteMeta[] {
    const out: NoteMeta[] = [];
    try {
      const rs: relationalStore.ResultSet = this.db.querySqlSync(`SELECT ${NOTE_COLUMNS.join(', ')} FROM note WHERE ${where}`,
        args);
      while (rs.goToNextRow()) {
        out.push(NoteStore.readRow(rs));
      }
      rs.close();
    } catch (e) {
      fail('读笔记', e as Object);
    }
    return out;
  }

  /** 当前行 → NoteMeta（列名见 NOTE_COLUMNS） */
  private static readRow(rs: relationalStore.ResultSet): NoteMeta {
    const m: NoteMeta = new NoteMeta();
    try {
      m.id = rs.getString(rs.getColumnIndex('id'));
      m.notebookId = rs.getString(rs.getColumnIndex('notebook_id'));
      m.folderId = rs.getString(rs.getColumnIndex('folder_id'));
      m.kind = kindOf(rs.getString(rs.getColumnIndex('type')));
      m.title = rs.getString(rs.getColumnIndex('title'));
      m.summary = rs.getString(rs.getColumnIndex('summary'));
      m.starred = rs.getLong(rs.getColumnIndex('starred')) !== 0;
      m.pinned = rs.getLong(rs.getColumnIndex('pinned')) !== 0;
      m.docs = NoteStore.parseDocs(rs.getString(rs.getColumnIndex('docs')));
      m.created = rs.getLong(rs.getColumnIndex('created_at'));
      m.updated = rs.getLong(rs.getColumnIndex('updated_at'));
      m.deletedAt = rs.getLong(rs.getColumnIndex('deleted_at'));
      m.paper = rs.getString(rs.getColumnIndex('paper'));
    } catch (e) {
      fail('读笔记行', e as Object);
    }
    return m;
  }

  private static parseDocs(raw: string): DocRef[] {
    const out: DocRef[] = [];
    try {
      const arr: DocRef[] = JSON.parse(raw) as DocRef[];
      for (const d of arr) {
        const r: DocRef = new DocRef();
        r.uri = d.uri ?? '';
        r.name = d.name ?? '';
        r.persisted = d.persisted ?? false;
        r.localCopy = d.localCopy ?? '';
        out.push(r);
      }
    } catch (e) {
      Log.w(`docs 字段解析失败 ${raw}`);
    }
    return out;
  }

  insertNote(m: NoteMeta): void {
    this.exec(`INSERT OR REPLACE INTO note (id, notebook_id, folder_id, type, title, summary, starred, pinned, docs,
      created_at, updated_at, deleted_at, paper) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [m.id, m.notebookId.length > 0 ? m.notebookId : DEFAULT_NOTEBOOK, m.folderId, m.kind.toString(), m.title,
        m.summary, m.starred ? 1 : 0, m.pinned ? 1 : 0, JSON.stringify(m.docs), m.created, m.updated, m.deletedAt,
        m.paper]);
  }

  /** 改元数据（标题、位置、收藏、置顶、文档、纸张）；touch = 同时更新修改时间 */
  updateNote(m: NoteMeta, touch: boolean): void {
    if (touch) {
      m.updated = Date.now();
    }
    this.exec(`UPDATE note SET notebook_id = ?, folder_id = ?, title = ?, summary = ?, starred = ?, pinned = ?, docs = ?,
      updated_at = ?, deleted_at = ?, paper = ? WHERE id = ?`,
      [m.notebookId.length > 0 ? m.notebookId : DEFAULT_NOTEBOOK, m.folderId, m.title, m.summary, m.starred ? 1 : 0,
        m.pinned ? 1 : 0, JSON.stringify(m.docs), m.updated, m.deletedAt, m.paper, m.id]);
  }

  /** 手写笔记换纸张（pen-strokes 手写页“页面设置”调） */
  setNotePaper(id: string, paper: string): void {
    this.exec('UPDATE note SET paper = ? WHERE id = ?', [paper, id]);
  }

  touch(id: string): void {
    this.exec('UPDATE note SET updated_at = ? WHERE id = ?', [Date.now(), id]);
  }

  /** 移进回收站（30 天后清除） */
  softDelete(id: string): void {
    this.exec('UPDATE note SET deleted_at = ? WHERE id = ?', [Date.now(), id]);
  }

  /** 从回收站恢复；原笔记本 / 文件夹已删就放回"我的笔记"根下 */
  restore(id: string): void {
    const m: NoteMeta | undefined = this.get(id);
    if (m === undefined) {
      return;
    }
    if (!this.exists('notebook', m.notebookId, true)) {
      m.notebookId = DEFAULT_NOTEBOOK;
      m.folderId = '';
    } else if (m.folderId.length > 0 && !this.exists('folder', m.folderId, true)) {
      m.folderId = '';
    }
    m.deletedAt = 0;
    this.updateNote(m, false);
  }

  /** 彻底删除（只删记录；正文目录由调用方删） */
  purge(id: string): void {
    this.exec('DELETE FROM note WHERE id = ?', [id]);
    this.exec('DELETE FROM note_tag WHERE note_id = ?', [id]);
    this.exec('DELETE FROM note_index WHERE note_id = ?', [id]);
    if (this.ftsReady) {
      this.exec('DELETE FROM note_fts WHERE note_id = ?', [id]);
    }
  }

  // ---------------- 批量（文档/04 2.2 多选：移动 / 删除 / 恢复 / 收藏） ----------------

  softDeleteMany(ids: string[]): void {
    const now: number = Date.now();
    for (const id of ids) {
      this.exec('UPDATE note SET deleted_at = ? WHERE id = ?', [now, id]);
    }
  }

  restoreMany(ids: string[]): void {
    for (const id of ids) {
      this.restore(id);
    }
  }

  moveMany(ids: string[], notebookId: string, folderId: string): void {
    for (const id of ids) {
      this.exec('UPDATE note SET notebook_id = ?, folder_id = ? WHERE id = ?',
        [notebookId.length > 0 ? notebookId : DEFAULT_NOTEBOOK, folderId, id]);
    }
  }

  setStarredMany(ids: string[], on: boolean): void {
    for (const id of ids) {
      this.exec('UPDATE note SET starred = ? WHERE id = ?', [on ? 1 : 0, id]);
    }
  }

  // ---------------- 标签（文档/04 1.1、2.9） ----------------

  tags(): TagInfo[] {
    const out: TagInfo[] = [];
    try {
      const counts: Map<string, number> = new Map<string, number>();
      const c: relationalStore.ResultSet = this.db.querySqlSync('SELECT nt.tag_id AS t, COUNT(*) AS n FROM note_tag nt ' +
        'JOIN note n ON n.id = nt.note_id WHERE n.deleted_at = 0 GROUP BY nt.tag_id');
      while (c.goToNextRow()) {
        counts.set(c.getString(c.getColumnIndex('t')), c.getLong(c.getColumnIndex('n')));
      }
      c.close();
      const rs: relationalStore.ResultSet = this.db.querySqlSync('SELECT id, name, color FROM tag ORDER BY name');
      while (rs.goToNextRow()) {
        const t: TagInfo = new TagInfo();
        t.id = rs.getString(rs.getColumnIndex('id'));
        t.name = rs.getString(rs.getColumnIndex('name'));
        t.color = rs.getString(rs.getColumnIndex('color'));
        t.count = counts.get(t.id) ?? 0;
        out.push(t);
      }
      rs.close();
    } catch (e) {
      fail('读标签', e as Object);
    }
    return out;
  }

  /** 新建标签；同名已存在就返回已有的那个 */
  addTag(name: string, color: string): TagInfo {
    for (const t of this.tags()) {
      if (t.name === name) {
        return t;
      }
    }
    const t: TagInfo = new TagInfo();
    t.id = 'tg-' + Workspace.newId();
    t.name = name;
    t.color = color;
    try {
      const v: relationalStore.ValuesBucket = { 'id': t.id, 'name': name, 'color': color };
      this.db.insertSync('tag', v);
    } catch (e) {
      fail('新建标签', e as Object);
    }
    return t;
  }

  updateTag(id: string, name: string, color: string): void {
    this.exec('UPDATE tag SET name = ?, color = ? WHERE id = ?', [name, color, id]);
  }

  deleteTag(id: string): void {
    this.exec('DELETE FROM note_tag WHERE tag_id = ?', [id]);
    this.exec('DELETE FROM tag WHERE id = ?', [id]);
  }

  /** 每篇笔记的标签 id 列表 */
  noteTags(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    try {
      const rs: relationalStore.ResultSet = this.db.querySqlSync('SELECT nt.note_id AS n, nt.tag_id AS t FROM note_tag nt ' +
        'JOIN tag g ON g.id = nt.tag_id ORDER BY g.name');
      while (rs.goToNextRow()) {
        const n: string = rs.getString(rs.getColumnIndex('n'));
        const t: string = rs.getString(rs.getColumnIndex('t'));
        const list: string[] | undefined = out[n];
        if (list === undefined) {
          out[n] = [t];
        } else {
          list.push(t);
        }
      }
      rs.close();
    } catch (e) {
      fail('读笔记标签', e as Object);
    }
    return out;
  }

  /** 把一篇笔记的标签整体换成 tagIds */
  setNoteTags(noteId: string, tagIds: string[]): void {
    this.exec('DELETE FROM note_tag WHERE note_id = ?', [noteId]);
    for (const t of tagIds) {
      this.exec('INSERT OR IGNORE INTO note_tag (note_id, tag_id) VALUES (?, ?)', [noteId, t]);
    }
  }

  /** 给多篇笔记加同一个标签（多选“加标签”） */
  addTagToNotes(noteIds: string[], tagId: string): void {
    for (const n of noteIds) {
      this.exec('INSERT OR IGNORE INTO note_tag (note_id, tag_id) VALUES (?, ?)', [n, tagId]);
    }
  }

  // ---------------- 搜索索引（文档/04 1.2 note_fts、2.8） ----------------

  /** 读桩引擎存盘文件里的卡片文字：每张卡片“标题\n正文”，卡片之间空一行 */
  private static cardsText(ws: Workspace, m: NoteMeta): string {
    if (m.kind === NoteKind.Ink) {
      return '';
    }
    const path: string = ws.noteDbPath(m.id) + '.stub.json';
    try {
      if (!fs.accessSync(path)) {
        return '';
      }
      const raw: StubFile = JSON.parse(fs.readTextSync(path)) as StubFile;
      const cards: StubCard[] = raw.map?.cards ?? [];
      const lines: string[] = [];
      for (const c of cards) {
        const t: string = (c.title ?? '').trim();
        const b: string = (c.body ?? '').trim();
        if (t.length > 0 || b.length > 0) {
          lines.push(t + (b.length > 0 ? '\n' + b : ''));
        }
      }
      return lines.join('\n\n');
    } catch (e) {
      Log.w(`读 ${path} 失败，这篇不索引卡片`);
      return '';
    }
  }

  /** 重建一篇笔记的索引（ink：手写识别文字，Pen Kit 手写页暂无，留空） */
  reindex(ws: Workspace, m: NoteMeta): void {
    const cards: string = NoteStore.cardsText(ws, m);
    const now: number = Date.now();
    this.exec('INSERT OR REPLACE INTO note_index (note_id, title, summary, cards, ink, indexed_at) VALUES (?, ?, ?, ?, ?, ?)',
      [m.id, m.title, m.summary, cards, '', now]);
    if (this.ftsReady) {
      this.exec('DELETE FROM note_fts WHERE note_id = ?', [m.id]);
      this.exec('INSERT INTO note_fts (note_id, title, summary, cards, ink) VALUES (?, ?, ?, ?, ?)',
        [m.id, m.title, m.summary, cards, '']);
    }
  }

  /** 把索引落后于笔记修改时间的都重建一遍（启动时、关闭笔记后调用）；返回重建篇数 */
  reindexStale(ws: Workspace): number {
    let n: number = 0;
    try {
      const cols: string = NOTE_COLUMNS.map((c: string) => 'n.' + c).join(', ');
      const rs: relationalStore.ResultSet = this.db.querySqlSync(`SELECT ${cols} FROM note n
        LEFT JOIN note_index i ON i.note_id = n.id
        WHERE n.deleted_at = 0 AND (i.indexed_at IS NULL OR i.indexed_at < n.updated_at)`);
      const stale: NoteMeta[] = [];
      while (rs.goToNextRow()) {
        stale.push(NoteStore.readRow(rs));
      }
      rs.close();
      for (const m of stale) {
        this.reindex(ws, m);
        n++;
      }
    } catch (e) {
      fail('重建索引', e as Object);
    }
    return n;
  }

  /**
   * 搜索：先 FTS MATCH（ICU 分词；词之间是 AND），没结果或没有 FTS 时退回 LIKE 子串；
   * 结果按笔记组织：每篇笔记标题 / 摘要各最多一条命中，卡片按行列出最多 CARD_HITS_PER_NOTE 条。
   */
  search(query: string): SearchHit[] {
    const terms: string[] = searchTerms(query);
    if (terms.length === 0) {
      return [];
    }
    let ids: string[] = [];
    if (this.ftsReady) {
      ids = this.ftsIds(terms);
    }
    if (ids.length === 0) {
      ids = this.likeIds(terms);
    }
    const out: SearchHit[] = [];
    for (const id of ids) {
      this.hitsOf(id, terms, out);
    }
    return out;
  }

  private ftsIds(terms: string[]): string[] {
    const out: string[] = [];
    try {
      // 每个词后面加 * 做前缀匹配，ICU 把“民事法律行为”切成“民事 法律 行为”时搜“民事法”也能命中
      const expr: string = terms.map((t: string) => `"${t.replace(/"/g, '')}"*`).join(' ');
      const rs: relationalStore.ResultSet = this.db.querySqlSync(
        `SELECT f.note_id AS id FROM note_fts f JOIN note n ON n.id = f.note_id WHERE note_fts MATCH ? AND n.deleted_at = 0
         ORDER BY n.updated_at DESC LIMIT ${SEARCH_LIMIT}`, [expr]);
      while (rs.goToNextRow()) {
        out.push(rs.getString(rs.getColumnIndex('id')));
      }
      rs.close();
    } catch (e) {
      fail('FTS 查询（退回 LIKE）', e as Object);
    }
    return out;
  }

  private likeIds(terms: string[]): string[] {
    const out: string[] = [];
    try {
      const conds: string[] = [];
      const args: relationalStore.ValueType[] = [];
      for (const t of terms) {
        const like: string = '%' + t.replace(/[%_\\]/g, (m: string) => '\\' + m) + '%';
        conds.push("(i.title LIKE ? ESCAPE '\\' OR i.summary LIKE ? ESCAPE '\\' OR i.cards LIKE ? ESCAPE '\\' " +
          "OR i.ink LIKE ? ESCAPE '\\')");
        args.push(like, like, like, like);
      }
      const rs: relationalStore.ResultSet = this.db.querySqlSync(
        `SELECT i.note_id AS id FROM note_index i JOIN note n ON n.id = i.note_id WHERE n.deleted_at = 0 AND
         ${conds.join(' AND ')} ORDER BY n.updated_at DESC LIMIT ${SEARCH_LIMIT}`, args);
      while (rs.goToNextRow()) {
        out.push(rs.getString(rs.getColumnIndex('id')));
      }
      rs.close();
    } catch (e) {
      fail('LIKE 查询', e as Object);
    }
    return out;
  }

  /** 一篇笔记的各处命中 */
  private hitsOf(id: string, terms: string[], out: SearchHit[]): void {
    const m: NoteMeta | undefined = this.get(id);
    if (m === undefined || m.deletedAt > 0) {
      return;
    }
    let cards: string = '';
    let ink: string = '';
    try {
      const rs: relationalStore.ResultSet = this.db.querySqlSync('SELECT cards, ink FROM note_index WHERE note_id = ?', [id]);
      if (rs.goToNextRow()) {
        cards = rs.getString(rs.getColumnIndex('cards'));
        ink = rs.getString(rs.getColumnIndex('ink'));
      }
      rs.close();
    } catch (e) {
      fail('读索引', e as Object);
    }
    const make = (source: HitSource, text: string): SearchHit => {
      const h: SearchHit = new SearchHit();
      h.noteId = m.id;
      h.kind = m.kind;
      h.noteTitle = m.title;
      h.notebookId = m.notebookId;
      h.updated = m.updated;
      h.source = source;
      h.text = text;
      return h;
    };
    let any: boolean = false;
    if (containsAny(m.title, terms)) {
      out.push(make(HitSource.Title, m.title));
      any = true;
    }
    if (m.summary.length > 0 && containsAny(m.summary, terms)) {
      out.push(make(HitSource.Summary, m.summary));
      any = true;
    }
    let n: number = 0;
    for (const line of cards.split('\n')) {
      if (n >= CARD_HITS_PER_NOTE) {
        break;
      }
      if (line.trim().length > 0 && containsAny(line, terms)) {
        out.push(make(HitSource.Card, line.trim()));
        any = true;
        n++;
      }
    }
    if (ink.length > 0 && containsAny(ink, terms)) {
      out.push(make(HitSource.Ink, ink));
      any = true;
    }
    if (!any) {
      // FTS 按分词命中了、但子串不在任何字段里（ICU 切分与输入不同）：仍列出笔记标题
      out.push(make(HitSource.Title, m.title));
    }
  }

  /** 回收站里超过 30 天的笔记 id（调用方删正文目录后再 purge） */
  expired(): string[] {
    const cut: number = Date.now() - TRASH_DAYS * 86400000;
    const out: string[] = [];
    for (const m of this.readNotes('deleted_at > 0 AND deleted_at < ?', [cut])) {
      out.push(m.id);
    }
    return out;
  }
}
