/*
 * 导出 / 分享（文档/04 2.2 长按菜单“导出”、06 计划 C3）：
 *   - 导图：OPML（由桩引擎存盘文件 <note.db>.stub.json 的 links.kind==='tree' 推树）、PNG（引擎离屏渲染，见 MapPng.ets）、PDF（PNG 贴进一页）；
 *   - 手写 / 富文本：图片（ArkUI 组件截图 ContentArea 的 'motu-note-pane'）、PDF；
 *   - 都走系统分享面板 Share Kit systemShare（“保存到文件 / 图库”“打印”也在面板里）。
 * 文件写在 filesDir/export/，每次导出前清掉上一次的。
 * 依据（本机 SDK 声明已核对）：
 *   systemShare：hms/ets/api/@hms.collaboration.systemShare.d.ts —— SharedData(SharedRecord{utd, uri, title}) + ShareController.show(context, {selectionMode, previewMode})
 *   PDF Kit：@hms.officeservice.pdfservice.d.ts —— PdfDocument.createDocument(w, h) / insertBlankPage / PdfPage.addImageObject(path, x, y, w, h) / saveDocument（5.0.0(12)）
 *   图片编码：@ohos.multimedia.image ImagePacker.packToData(pixelMap, {format:'image/png', quality})
 *   组件截图：UIContext.getComponentSnapshot().get(id, {scale})（API 12）
 *   UTD：@ohos.data.uniformTypeDescriptor UniformDataType.PNG / PDF / XML
 */
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { image } from '@kit.ImageKit';
import { uniformTypeDescriptor as utd } from '@kit.ArkData';
import { systemShare } from '@kit.ShareKit';
import { pdfService } from '@kit.PDFKit';
import { Log } from '../common/Log';
import { renderMapPng } from './MapPng';

/** 导出格式 */
export enum ExportFormat {
  Png = 0,
  Opml = 1,
  Pdf = 2
}

/** 桩引擎存盘文件里导出要用的字段 */
class StubCard {
  id?: string;
  title?: string;
  body?: string;
}

class StubLink {
  from?: string;
  to?: string;
  kind?: string;
}

class StubMap {
  cards?: StubCard[];
  links?: StubLink[];
}

class StubFile {
  map?: StubMap;
}

/** 导出结果：path 为空 = 失败，message 给用户看 */
export class ExportResult {
  path: string = '';
  message: string = '';

  static fail(message: string): ExportResult {
    const r: ExportResult = new ExportResult();
    r.message = message;
    return r;
  }

  static ok(path: string): ExportResult {
    const r: ExportResult = new ExportResult();
    r.path = path;
    return r;
  }
}

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 文件名里不能有的字符换成下划线 */
function safeName(title: string): string {
  const s: string = title.replace(/[\\/:*?"<>|\s]+/g, '_').trim();
  return s.length > 0 ? s.substring(0, 40) : '未命名';
}

export class ExportService {
  private context: common.UIAbilityContext;
  private uiContext: UIContext;

  constructor(context: common.UIAbilityContext, uiContext: UIContext) {
    this.context = context;
    this.uiContext = uiContext;
  }

  /** 导出目录（每次清空） */
  private outDir(): string {
    const dir: string = this.context.filesDir + '/export';
    try {
      if (fs.accessSync(dir)) {
        for (const n of fs.listFileSync(dir)) {
          fs.unlinkSync(`${dir}/${n}`);
        }
      } else {
        fs.mkdirSync(dir, true);
      }
    } catch (e) {
      Log.w(`清理导出目录失败 ${JSON.stringify(e)}`);
    }
    return dir;
  }

  private writeText(path: string, text: string): boolean {
    let f: fs.File | undefined = undefined;
    try {
      f = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      fs.writeSync(f.fd, text);
      return true;
    } catch (e) {
      Log.e(`写 ${path} 失败 ${JSON.stringify(e)}`);
      return false;
    } finally {
      if (f !== undefined) {
        try {
          fs.closeSync(f);
        } catch (e) {
          Log.w('closeSync 失败');
        }
      }
    }
  }

  private writeBytes(path: string, data: ArrayBuffer): boolean {
    let f: fs.File | undefined = undefined;
    try {
      f = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      fs.writeSync(f.fd, data);
      return true;
    } catch (e) {
      Log.e(`写 ${path} 失败 ${JSON.stringify(e)}`);
      return false;
    } finally {
      if (f !== undefined) {
        try {
          fs.closeSync(f);
        } catch (e) {
          Log.w('closeSync 失败');
        }
      }
    }
  }

  // ---------------- OPML ----------------

  /**
   * 导图 → OPML 2.0：树由层级线（links.kind === 'tree'）推出，没有上游的卡片都是顶层 outline；
   * 正文写进 _note 属性（OPML 2.0 允许自定义属性）。stubPath = notePath + '.stub.json'
   */
  exportOpml(title: string, stubPath: string): ExportResult {
    let raw: StubFile;
    try {
      if (!fs.accessSync(stubPath)) {
        return ExportResult.fail('这篇导图还没有内容');
      }
      raw = JSON.parse(fs.readTextSync(stubPath)) as StubFile;
    } catch (e) {
      return ExportResult.fail('读取导图数据失败');
    }
    const cards: StubCard[] = raw.map?.cards ?? [];
    const links: StubLink[] = raw.map?.links ?? [];
    const parent: Map<string, string> = new Map<string, string>();
    const children: Map<string, string[]> = new Map<string, string[]>();
    for (const l of links) {
      if ((l.kind ?? 'tree') !== 'tree' || l.from === undefined || l.to === undefined || parent.has(l.to)) {
        continue;
      }
      parent.set(l.to, l.from);
      const list: string[] | undefined = children.get(l.from);
      if (list === undefined) {
        children.set(l.from, [l.to]);
      } else {
        list.push(l.to);
      }
    }
    const byId: Map<string, StubCard> = new Map<string, StubCard>();
    for (const c of cards) {
      if (c.id !== undefined) {
        byId.set(c.id, c);
      }
    }
    const lines: string[] = [];
    const seen: Set<string> = new Set<string>();
    const emit = (id: string, depth: number): void => {
      if (seen.has(id) || depth > 32) {
        return;
      }
      seen.add(id);
      const c: StubCard | undefined = byId.get(id);
      if (c === undefined) {
        return;
      }
      const pad: string = '  '.repeat(depth + 2);
      const body: string = (c.body ?? '').trim();
      const attrs: string = `text="${xmlEscape((c.title ?? '').trim())}"` + (body.length > 0 ? ` _note="${xmlEscape(body)}"` : '');
      const kids: string[] = children.get(id) ?? [];
      if (kids.length === 0) {
        lines.push(`${pad}<outline ${attrs}/>`);
      } else {
        lines.push(`${pad}<outline ${attrs}>`);
        for (const k of kids) {
          emit(k, depth + 1);
        }
        lines.push(`${pad}</outline>`);
      }
    };
    for (const c of cards) {
      if (c.id !== undefined && !parent.has(c.id)) {
        emit(c.id, 0);
      }
    }
    const xml: string = '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head>\n' +
      `    <title>${xmlEscape(title)}</title>\n    <dateCreated>${new Date().toUTCString()}</dateCreated>\n` +
      '    <ownerName>墨图</ownerName>\n  </head>\n  <body>\n' + lines.join('\n') + '\n  </body>\n</opml>\n';
    const path: string = `${this.outDir()}/${safeName(title)}.opml`;
    return this.writeText(path, xml) ? ExportResult.ok(path) : ExportResult.fail('写 OPML 失败');
  }

  // ---------------- PNG ----------------

  /** 导图 → PNG（引擎离屏渲染，2 倍物理像素，四周留 48 逻辑像素） */
  exportMapPng(title: string, handle: number): ExportResult {
    if (handle === 0) {
      return ExportResult.fail('先打开这篇导图再导出图片（OPML 不用打开）');
    }
    const path: string = `${this.outDir()}/${safeName(title)}.png`;
    const r: number = renderMapPng(handle, path, 2, 48);
    if (r === -2) {
      return ExportResult.fail('导图 PNG：引擎离屏渲染接口接入中，先用 OPML');
    }
    if (r !== 0) {
      return ExportResult.fail(`导图渲染失败（${r}）`);
    }
    return ExportResult.ok(path);
  }

  /** 手写 / 富文本页 → PNG：截 ContentArea 里 id 为 componentId 的组件（2 倍） */
  async exportSnapshotPng(title: string, componentId: string): Promise<ExportResult> {
    let pm: image.PixelMap;
    try {
      pm = await this.uiContext.getComponentSnapshot().get(componentId, { scale: 2, waitUntilRenderFinished: true });
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`组件截图失败 ${err.code} ${err.message}`);
      return ExportResult.fail('截图失败：这页还没画出来');
    }
    const path: string = `${this.outDir()}/${safeName(title)}.png`;
    const ok: boolean = await this.savePng(pm, path);
    pm.release();
    return ok ? ExportResult.ok(path) : ExportResult.fail('图片编码失败');
  }

  private async savePng(pm: image.PixelMap, path: string): Promise<boolean> {
    try {
      const packer: image.ImagePacker = image.createImagePacker();
      const opt: image.PackingOption = { format: 'image/png', quality: 100 };
      const data: ArrayBuffer = await packer.packToData(pm, opt);
      packer.release();
      return this.writeBytes(path, data);
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`PNG 编码失败 ${err.code} ${err.message}`);
      return false;
    }
  }

  // ---------------- PDF ----------------

  /** 一张 PNG → 一页 PDF（页面尺寸 = 图片像素 ÷ 2，单位按 PDF Kit 的页面单位） */
  async pngToPdf(title: string, pngPath: string): Promise<ExportResult> {
    let w: number = 0;
    let h: number = 0;
    try {
      const src: image.ImageSource = image.createImageSource(pngPath);
      const info: image.ImageInfo = await src.getImageInfo();
      w = info.size.width;
      h = info.size.height;
      src.release();
    } catch (e) {
      return ExportResult.fail('读图片尺寸失败');
    }
    if (w <= 0 || h <= 0) {
      return ExportResult.fail('图片是空的');
    }
    const pw: number = Math.max(1, Math.round(w / 2));
    const ph: number = Math.max(1, Math.round(h / 2));
    const out: string = pngPath.substring(0, pngPath.length - 4) + '.pdf';
    try {
      const doc: pdfService.PdfDocument = new pdfService.PdfDocument();
      if (!doc.createDocument(pw, ph)) {
        return ExportResult.fail('新建 PDF 失败');
      }
      const page: pdfService.PdfPage = doc.getPageCount() > 0 ? doc.getPage(0) : doc.insertBlankPage(0, pw, ph);
      page.addImageObject(pngPath, 0, 0, pw, ph);
      const saved: boolean = doc.saveDocument(out);
      doc.releaseDocument();
      if (!saved) {
        return ExportResult.fail('保存 PDF 失败');
      }
      // PDF 已带图，PNG 不再分享
      fs.unlinkSync(pngPath);
      return ExportResult.ok(out);
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`PDF 生成失败 ${err.code} ${err.message}`);
      return ExportResult.fail(`PDF 生成失败 ${err.message}`);
    }
  }

  // ---------------- 分享 ----------------

  /** 系统分享面板（文件 uri 由 fileUri 转，面板自带“保存到文件 / 打印”） */
  async share(path: string, title: string): Promise<void> {
    let type: string = utd.UniformDataType.PNG;
    if (path.endsWith('.pdf')) {
      type = utd.UniformDataType.PDF;
    } else if (path.endsWith('.opml')) {
      type = utd.UniformDataType.XML;
    }
    try {
      const record: systemShare.SharedRecord = { utd: type, uri: fileUri.getUriFromPath(path), title: title };
      const data: systemShare.SharedData = new systemShare.SharedData(record);
      const controller: systemShare.ShareController = new systemShare.ShareController(data);
      const opts: systemShare.ShareControllerOptions = {
        selectionMode: systemShare.SelectionMode.SINGLE,
        previewMode: systemShare.SharePreviewMode.DETAIL
      };
      await controller.show(this.context, opts);
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`分享面板失败 ${err.code} ${err.message}`);
      throw err as Error;
    }
  }
}
