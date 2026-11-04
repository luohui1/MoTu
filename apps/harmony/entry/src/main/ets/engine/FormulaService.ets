/*
 * 公式渲染服务（文档/04 3.1）：系统没有公式渲染组件，用 MathJax 3（rawfile/mathjax，Apache-2.0）。
 *   - 应用里常驻一个看不见的 Web（FormulaWebHost，第一次用到公式才创建），加载 rawfile/mathjax/render.html；
 *   - render(tex)：页面里 MathJax 出 SVG → canvas 转 PNG → JavaScriptProxy motuFormula.done(id, json) 交回；
 *   - 结果按 key（LaTeX + 颜色的哈希）存内存与 cacheDir/formula/<key>.png（+ .json 尺寸），同一公式只渲染一次；
 *   - pixels()：PNG 用 ImageSource 解成 RGBA_8888 PixelMap，读出预乘像素交给引擎（motu_engine_set_image）。
 * 依据：
 *   Web / javaScriptProxy https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-web
 *   WebviewController.runJavaScript https://developer.huawei.com/consumer/cn/doc/harmonyos-references/arkts-apis-webview-webviewcontroller
 *   ImageSource.createPixelMap / PixelMap.readPixelsToBuffer https://developer.huawei.com/consumer/cn/doc/harmonyos-references/arkts-apis-image-imagesource
 */
import { webview } from '@kit.ArkWeb';
import { image } from '@kit.ImageKit';
import { util } from '@kit.ArkTS';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { Log } from '../common/Log';

/** 隐藏 Web 是否已挂上（AppStorage 键，FormulaWebHost 读它决定创建 Web） */
export const FORMULA_WEB_KEY: string = 'motuFormulaWeb';
/** 栅格倍数：卡片放大到 2 倍、MatePad 2.5x 屏密度时仍清楚 */
const SCALE: number = 3;
/** 公式颜色（与卡片标题同色；深色主题后续按主题传） */
const COLOR: string = '#0F172A';

/** 一条公式的渲染结果 */
export class FormulaImage {
  ok: boolean = false;
  error: string = '';
  key: string = '';
  /** 显示尺寸（逻辑像素） */
  w: number = 0;
  h: number = 0;
  /** PNG 像素尺寸 */
  pw: number = 0;
  ph: number = 0;
  png?: ArrayBuffer;
}

/** 给引擎的像素（预乘 RGBA8） */
export class FormulaPixels {
  buf: ArrayBuffer;
  w: number;
  h: number;

  constructor(buf: ArrayBuffer, w: number, h: number) {
    this.buf = buf;
    this.w = w;
    this.h = h;
  }
}

class RenderReply {
  ok: boolean = false;
  error: string = '';
  png: string = '';
  w: number = 0;
  h: number = 0;
  pw: number = 0;
  ph: number = 0;
}

class SizeMeta {
  w: number = 0;
  h: number = 0;
  pw: number = 0;
  ph: number = 0;
}

class Pending {
  tex: string;
  key: string;
  resolve: (r: FormulaImage) => void;

  constructor(tex: string, key: string, resolve: (r: FormulaImage) => void) {
    this.tex = tex;
    this.key = key;
    this.resolve = resolve;
  }
}

/** 页面里 motuFormula.done(id, json) 调到这里（JavaScriptProxy 要求是类实例） */
export class FormulaBridge {
  done(id: string, json: string): void {
    FormulaService.onDone(id, json);
  }
}

export class FormulaService {
  static readonly controller: webview.WebviewController = new webview.WebviewController();
  static readonly bridge: FormulaBridge = new FormulaBridge();
  private static pageReady: boolean = false;
  private static seq: number = 0;
  private static waiting: Map<string, Pending> = new Map<string, Pending>();
  private static queued: string[] = [];
  private static memo: Map<string, FormulaImage> = new Map<string, FormulaImage>();
  private static dir: string = '';

  /** 启动时给缓存目录（context.cacheDir） */
  static init(cacheDir: string): void {
    FormulaService.dir = `${cacheDir}/formula`;
    try {
      if (!fs.accessSync(FormulaService.dir)) {
        fs.mkdirSync(FormulaService.dir, true);
      }
    } catch (e) {
      Log.w(`公式缓存目录创建失败 ${JSON.stringify(e)}`);
    }
  }

  /** 缓存键：LaTeX + 颜色的 FNV-1a 32 位哈希 + 长度 */
  static keyOf(tex: string): string {
    const s: string = `${tex}|${COLOR}|display`;
    let h: number = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `f${h.toString(16)}${s.length.toString(16)}`;
  }

  static render(tex: string): Promise<FormulaImage> {
    const key: string = FormulaService.keyOf(tex);
    const hit: FormulaImage | undefined = FormulaService.memo.get(key) ?? FormulaService.loadDisk(key);
    if (hit !== undefined) {
      return Promise.resolve(hit);
    }
    // 第一次用到公式：让 FormulaWebHost 把隐藏 Web 挂上
    AppStorage.setOrCreate<boolean>(FORMULA_WEB_KEY, true);
    return new Promise<FormulaImage>((resolve: (r: FormulaImage) => void) => {
      FormulaService.seq++;
      const id: string = `r${FormulaService.seq}`;
      FormulaService.waiting.set(id, new Pending(tex, key, resolve));
      FormulaService.queued.push(id);
      FormulaService.flush();
    });
  }

  /** Web 页面加载完：等 MathJax 就绪后把排着的请求发出去 */
  static onPageEnd(): void {
    FormulaService.waitReady(0);
  }

  private static waitReady(tries: number): void {
    try {
      FormulaService.controller.runJavaScript('ready()').then((r: string) => {
        if (r === 'true') {
          FormulaService.pageReady = true;
          FormulaService.flush();
        } else if (tries < 50) {
          setTimeout(() => FormulaService.waitReady(tries + 1), 100);
        } else {
          Log.e('MathJax 5 秒内没有就绪');
        }
      }).catch((e: BusinessError) => {
        Log.w(`MathJax 就绪检查失败 ${e.code} ${e.message}`);
      });
    } catch (e) {
      Log.w(`MathJax 就绪检查调用失败 ${JSON.stringify(e)}`);
    }
  }

  private static flush(): void {
    if (!FormulaService.pageReady) {
      return;
    }
    while (FormulaService.queued.length > 0) {
      const id: string = FormulaService.queued.shift() as string;
      const p: Pending | undefined = FormulaService.waiting.get(id);
      if (p === undefined) {
        continue;
      }
      const js: string = `renderTex(${JSON.stringify(id)}, ${JSON.stringify(p.tex)}, true, '${COLOR}', ${SCALE})`;
      try {
        FormulaService.controller.runJavaScript(js).catch((e: BusinessError) => {
          FormulaService.finish(id, FormulaService.failed(p.key, `渲染调用失败 ${e.code}`));
        });
      } catch (e) {
        FormulaService.finish(id, FormulaService.failed(p.key, '渲染调用失败'));
      }
    }
  }

  private static failed(key: string, error: string): FormulaImage {
    const r: FormulaImage = new FormulaImage();
    r.key = key;
    r.error = error;
    return r;
  }

  private static finish(id: string, r: FormulaImage): void {
    const p: Pending | undefined = FormulaService.waiting.get(id);
    FormulaService.waiting.delete(id);
    p?.resolve(r);
  }

  static onDone(id: string, json: string): void {
    const p: Pending | undefined = FormulaService.waiting.get(id);
    if (p === undefined) {
      return;
    }
    let reply: RenderReply;
    try {
      reply = JSON.parse(json) as RenderReply;
    } catch (e) {
      FormulaService.finish(id, FormulaService.failed(p.key, '渲染结果解析失败'));
      return;
    }
    if (!reply.ok) {
      FormulaService.finish(id, FormulaService.failed(p.key, reply.error));
      return;
    }
    const r: FormulaImage = new FormulaImage();
    r.ok = true;
    r.key = p.key;
    r.w = reply.w;
    r.h = reply.h;
    r.pw = reply.pw;
    r.ph = reply.ph;
    try {
      const bytes: Uint8Array = new util.Base64Helper().decodeSync(reply.png);
      r.png = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    } catch (e) {
      FormulaService.finish(id, FormulaService.failed(p.key, 'PNG 解码失败'));
      return;
    }
    FormulaService.memo.set(r.key, r);
    FormulaService.saveDisk(r);
    FormulaService.finish(id, r);
  }

  private static loadDisk(key: string): FormulaImage | undefined {
    if (FormulaService.dir.length === 0) {
      return undefined;
    }
    const png: string = `${FormulaService.dir}/${key}.png`;
    const meta: string = `${FormulaService.dir}/${key}.json`;
    try {
      if (!fs.accessSync(png) || !fs.accessSync(meta)) {
        return undefined;
      }
      const m: SizeMeta = JSON.parse(fs.readTextSync(meta)) as SizeMeta;
      const f: fs.File = fs.openSync(png, fs.OpenMode.READ_ONLY);
      const buf: ArrayBuffer = new ArrayBuffer(fs.statSync(png).size);
      fs.readSync(f.fd, buf);
      fs.closeSync(f);
      const r: FormulaImage = new FormulaImage();
      r.ok = true;
      r.key = key;
      r.w = m.w;
      r.h = m.h;
      r.pw = m.pw;
      r.ph = m.ph;
      r.png = buf;
      FormulaService.memo.set(key, r);
      return r;
    } catch (e) {
      Log.w(`读公式缓存 ${key} 失败 ${JSON.stringify(e)}`);
      return undefined;
    }
  }

  private static saveDisk(r: FormulaImage): void {
    if (FormulaService.dir.length === 0 || r.png === undefined) {
      return;
    }
    try {
      const f: fs.File = fs.openSync(`${FormulaService.dir}/${r.key}.png`,
        fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      fs.writeSync(f.fd, r.png);
      fs.closeSync(f);
      const m: SizeMeta = new SizeMeta();
      m.w = r.w;
      m.h = r.h;
      m.pw = r.pw;
      m.ph = r.ph;
      const g: fs.File = fs.openSync(`${FormulaService.dir}/${r.key}.json`,
        fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      fs.writeSync(g.fd, JSON.stringify(m));
      fs.closeSync(g);
    } catch (e) {
      Log.w(`写公式缓存 ${r.key} 失败 ${JSON.stringify(e)}`);
    }
  }

  /**
   * 已渲染公式的 PNG（cacheDir/formula/<key>.png）的文件 URI，给 RichEditor 的行内图片段用；
   * 文件不在（缓存被系统清掉）时先 render 一次再取。
   */
  static async ensureFile(tex: string): Promise<FormulaImage | undefined> {
    const r: FormulaImage = await FormulaService.render(tex);
    if (!r.ok || FormulaService.dir.length === 0) {
      return undefined;
    }
    const path: string = `${FormulaService.dir}/${r.key}.png`;
    try {
      if (!fs.accessSync(path)) {
        FormulaService.saveDisk(r);
      }
    } catch (e) {
      Log.w(`公式缓存检查失败 ${JSON.stringify(e)}`);
    }
    return r;
  }

  /** key → 文件 URI（file://<包名>/data/storage/...，系统图片组件认的沙箱 URI） */
  static fileUriOf(key: string): string {
    if (FormulaService.dir.length === 0) {
      return '';
    }
    try {
      return fileUri.getUriFromPath(`${FormulaService.dir}/${key}.png`);
    } catch (e) {
      Log.w(`公式图 URI 失败 ${JSON.stringify(e)}`);
      return '';
    }
  }

  /** 预览用 PixelMap（调用方用完 release） */
  static async pixelMap(r: FormulaImage): Promise<image.PixelMap | undefined> {
    if (!r.ok || r.png === undefined) {
      return undefined;
    }
    try {
      const src: image.ImageSource = image.createImageSource(r.png);
      const opts: image.DecodingOptions = { desiredPixelFormat: image.PixelMapFormat.RGBA_8888 };
      const pm: image.PixelMap = await src.createPixelMap(opts);
      src.release();
      return pm;
    } catch (e) {
      Log.w(`公式 PNG 解码失败 ${JSON.stringify(e)}`);
      return undefined;
    }
  }

  /** 交给引擎的预乘 RGBA 像素 */
  static async pixels(r: FormulaImage): Promise<FormulaPixels | undefined> {
    const pm: image.PixelMap | undefined = await FormulaService.pixelMap(r);
    if (pm === undefined) {
      return undefined;
    }
    try {
      const info: image.ImageInfo = pm.getImageInfoSync();
      const buf: ArrayBuffer = new ArrayBuffer(pm.getPixelBytesNumber());
      await pm.readPixelsToBuffer(buf);
      if (info.alphaType === image.AlphaType.UNPREMUL) {
        const px: Uint8Array = new Uint8Array(buf);
        for (let i = 0; i < px.length; i += 4) {
          const a: number = px[i + 3] / 255;
          px[i] = Math.round(px[i] * a);
          px[i + 1] = Math.round(px[i + 1] * a);
          px[i + 2] = Math.round(px[i + 2] * a);
        }
      }
      const out: FormulaPixels = new FormulaPixels(buf, info.size.width, info.size.height);
      pm.release();
      return out;
    } catch (e) {
      Log.w(`读公式像素失败 ${JSON.stringify(e)}`);
      pm.release();
      return undefined;
    }
  }
}

/** 挂在首页根 Stack 里、看不见的公式渲染 Web（第一次用到公式时创建） */
@Component
export struct FormulaWebHost {
  @StorageLink(FORMULA_WEB_KEY) on: boolean = false;

  build() {
    if (this.on) {
      Web({ src: $rawfile('mathjax/render.html'), controller: FormulaService.controller })
        .width(1)
        .height(1)
        .opacity(0)
        .hitTestBehavior(HitTestMode.None)
        .javaScriptAccess(true)
        .javaScriptProxy({
          object: FormulaService.bridge,
          name: 'motuFormula',
          methodList: ['done'],
          controller: FormulaService.controller
        })
        .onPageEnd(() => FormulaService.onPageEnd())
    }
  }
}
