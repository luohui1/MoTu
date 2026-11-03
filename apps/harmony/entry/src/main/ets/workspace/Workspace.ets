/*
 * 工作空间：应用沙盒 filesDir/workspace/ 下的笔记目录读写（只管 meta.json，正文由引擎负责）。
 * 依据：
 *   @ohos.file.fs：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-file-fs
 *   应用沙盒目录：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/app-sandbox-directory
 *
 * 读写都很小（每篇一个几百字节的 JSON），用同步接口；PDF 拷贝走异步（见 PdfImport.ets）。
 * TODO(工作空间)：PRD 3.2 支持多个工作空间 / 外部文件夹（需要 DocumentViewPicker 选目录 + 持久化授权），先只做沙盒内一个。
 */
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Log } from '../common/Log';
import { DocRef, NoteKind, NoteMeta } from './NoteMeta';

export class Workspace {
  readonly root: string;
  readonly notesDir: string;
  readonly docsDir: string;

  constructor(filesDir: string) {
    this.root = filesDir + '/workspace';
    this.notesDir = this.root + '/notes';
    this.docsDir = this.root + '/docs';
  }

  ensure(): void {
    for (const d of [this.root, this.notesDir, this.docsDir]) {
      try {
        if (!fs.accessSync(d)) {
          fs.mkdirSync(d, true);
        }
      } catch (e) {
        Log.e(`创建目录 ${d} 失败 ${JSON.stringify(e)}`);
      }
    }
  }

  /** 新 id：时间戳 36 进制 + 随机串（ULID 由引擎生成后可替换） */
  static newId(): string {
    const rand: string = util.generateRandomUUID(false).replace(/-/g, '').substring(0, 6);
    return Date.now().toString(36) + rand;
  }

  noteDir(id: string): string {
    return `${this.notesDir}/${id}`;
  }

  /** 引擎数据文件路径（引擎接入后由引擎读写） */
  noteDbPath(id: string): string {
    return `${this.noteDir(id)}/note.db`;
  }

  list(): NoteMeta[] {
    this.ensure();
    const out: NoteMeta[] = [];
    let names: string[] = [];
    try {
      names = fs.listFileSync(this.notesDir);
    } catch (e) {
      Log.e(`列出工作空间失败 ${JSON.stringify(e)}`);
      return out;
    }
    for (const name of names) {
      const meta: NoteMeta | undefined = this.read(name);
      if (meta !== undefined) {
        out.push(meta);
      }
    }
    out.sort((a: NoteMeta, b: NoteMeta) => b.updated - a.updated);
    return out;
  }

  read(id: string): NoteMeta | undefined {
    const path: string = `${this.noteDir(id)}/meta.json`;
    try {
      if (!fs.accessSync(path)) {
        return undefined;
      }
      const raw: NoteMeta = JSON.parse(fs.readTextSync(path)) as NoteMeta;
      return Workspace.normalize(raw, id);
    } catch (e) {
      Log.w(`读取 ${path} 失败 ${JSON.stringify(e)}`);
      return undefined;
    }
  }

  /** JSON.parse 出来的对象没有原型，按字段拷贝成 NoteMeta / DocRef 实例 */
  private static normalize(raw: NoteMeta, id: string): NoteMeta {
    const m: NoteMeta = new NoteMeta();
    m.id = raw.id ?? id;
    m.kind = raw.kind ?? NoteKind.Map;
    m.title = raw.title ?? '';
    m.created = raw.created ?? 0;
    m.updated = raw.updated ?? m.created;
    m.v = raw.v ?? 1;
    const docs: DocRef[] = [];
    if (raw.docs !== undefined) {
      for (const d of raw.docs) {
        const r: DocRef = new DocRef();
        r.uri = d.uri ?? '';
        r.name = d.name ?? '';
        r.persisted = d.persisted ?? false;
        r.localCopy = d.localCopy ?? '';
        docs.push(r);
      }
    }
    m.docs = docs;
    return m;
  }

  /** 写 meta.json；失败返回 false（调用方提示用户） */
  write(meta: NoteMeta): boolean {
    const dir: string = this.noteDir(meta.id);
    let file: fs.File | undefined = undefined;
    try {
      if (!fs.accessSync(dir)) {
        fs.mkdirSync(dir, true);
      }
      file = fs.openSync(`${dir}/meta.json`, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      fs.writeSync(file.fd, JSON.stringify(meta, null, 2));
      return true;
    } catch (e) {
      Log.e(`写 ${dir}/meta.json 失败 ${JSON.stringify(e)}`);
      return false;
    } finally {
      if (file !== undefined) {
        try {
          fs.closeSync(file);
        } catch (e) {
          Log.w('closeSync 失败');
        }
      }
    }
  }

  /** 新笔记：建好正文目录，返回元数据（元数据存 relationalStore，见 NoteStore.ets；不再写 meta.json） */
  create(kind: NoteKind, title: string, docs: DocRef[]): NoteMeta {
    this.ensure();
    const m: NoteMeta = new NoteMeta();
    m.id = Workspace.newId();
    m.kind = kind;
    m.title = title;
    m.created = Date.now();
    m.updated = m.created;
    m.docs = docs;
    try {
      fs.mkdirSync(this.noteDir(m.id), true);
    } catch (e) {
      Log.e(`创建 ${this.noteDir(m.id)} 失败 ${JSON.stringify(e)}`);
    }
    Log.i(`新建笔记 ${m.id} ${kind} ${title}`);
    return m;
  }

  touch(meta: NoteMeta): void {
    meta.updated = Date.now();
    this.write(meta);
  }

  /** 删正文目录（彻底删除时；进回收站不删） */
  remove(id: string): void {
    const dir: string = this.noteDir(id);
    try {
      if (fs.accessSync(dir)) {
        fs.rmdirSync(dir);
      }
    } catch (e) {
      Log.e(`删除 ${dir} 失败 ${JSON.stringify(e)}`);
    }
  }
}
