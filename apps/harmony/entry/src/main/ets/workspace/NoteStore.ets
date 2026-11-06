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
import { Log } from '../common/Log';
import { DocRef, FolderInfo, NotebookInfo, NoteKind, NoteMeta } from './NoteMeta';
import { Workspace } from './Workspace';

/** 默认笔记本（不可删） */
export const DEFAULT_NOTEBOOK: string = 'nb-default';
/** 回收站保留天数 */
const TRASH_DAYS: number = 30;
const DB_VERSION: number = 1;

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
  `CREATE TABLE IF NOT EXISTS note_tag (note_id TEXT NOT NULL, tag_id TEXT NOT NULL, PRIMARY KEY (note_id, tag_id))`
];

const NOTE_COLUMNS: string[] = ['id', 'notebook_id', 'folder_id', 'type', 'title', 'summary', 'starred', 'pinned',
  'docs', 'created_at', 'updated_at', 'deleted_at'];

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

  private constructor(db: relationalStore.RdbStore) {
    this.db = db;
  }

  /** 打开（没有就建）数据库；第一次打开时迁移旧版 meta.json 笔记。打不开返回 undefined */
  static async open(context: common.Context, ws: Workspace): Promise<NoteStore | undefined> {
    try {
      const config: relationalStore.StoreConfig = { name: 'motu.db', securityLevel: relationalStore.SecurityLevel.S1 };
      const db: relationalStore.RdbStore = await relationalStore.getRdbStore(context, config);
      const store: NoteStore = new NoteStore(db);
      store.ensureSchema(ws);
      return store;
    } catch (e) {
      fail('打开', e as Object);
      return undefined;
    }
  }

  private ensureSchema(ws: Workspace): void {
    try {
      for (const sql of SCHEMA) {
        this.db.executeSync(sql);
      }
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
        const m: NoteMeta = new NoteMeta();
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
        out.push(m);
      }
      rs.close();
    } catch (e) {
      fail('读笔记', e as Object);
    }
    return out;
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
      created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [m.id, m.notebookId.length > 0 ? m.notebookId : DEFAULT_NOTEBOOK, m.folderId, m.kind.toString(), m.title,
        m.summary, m.starred ? 1 : 0, m.pinned ? 1 : 0, JSON.stringify(m.docs), m.created, m.updated, m.deletedAt]);
  }

  /** 改元数据（标题、位置、收藏、置顶、文档）；touch = 同时更新修改时间 */
  updateNote(m: NoteMeta, touch: boolean): void {
    if (touch) {
      m.updated = Date.now();
    }
    this.exec(`UPDATE note SET notebook_id = ?, folder_id = ?, title = ?, summary = ?, starred = ?, pinned = ?, docs = ?,
      updated_at = ?, deleted_at = ? WHERE id = ?`,
      [m.notebookId.length > 0 ? m.notebookId : DEFAULT_NOTEBOOK, m.folderId, m.title, m.summary, m.starred ? 1 : 0,
        m.pinned ? 1 : 0, JSON.stringify(m.docs), m.updated, m.deletedAt, m.id]);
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
