/*
 * 端侧手写公式识别：Pix2Text-MFR（MIT，TrOCR 结构）转成的 MindSpore Lite 模型（rawfile/mfr/，见其中 README.md）。
 *   笔迹图（Pen Kit getThumbnail 的 PixelMap）→ 铺白底、四周留边、直接缩放到 384×384、(v/255-0.5)/0.5，按 NHWC 排
 *   → 编码器一次 → 解码器贪心自回归（无缓存，每步按长度 resize）→ 字节级 BPE 还原成 LaTeX。
 * 用户嫌云端识别贵，选端侧：不联网、不花钱、笔迹不外传。
 * 依据：@kit.MindSporeLiteKit loadModelFromBuffer / Model.resize / Model.predict / MSTensor（SDK @ohos.ai.mindSporeLite.d.ts）；
 *   PixelMap.readPixelsToBuffer / getImageInfo（@kit.ImageKit）；util.TextDecoder.decodeToString（API 12）
 */
import { mindSporeLite } from '@kit.MindSporeLiteKit';
import { image } from '@kit.ImageKit';
import { util } from '@kit.ArkTS';
import { common } from '@kit.AbilityKit';
import { Log } from '../common/Log';

const SIZE = 384;
const START_TOKEN = 2;   // decoder_start_token_id
const EOS_TOKEN = 2;     // eos_token_id
const MAX_TOKENS = 160;  // 高数公式一般 15–60 个词元
const PAD_RATIO = 0.12;  // 笔迹四周留白（相对长边），与电脑上自测图的留边相当

export class RecognizeResult {
  ok: boolean = false;
  latex: string = '';
  error: string = '';
  /** 预处理 / 编码 / 解码耗时（毫秒） */
  prepMs: number = 0;
  encMs: number = 0;
  decMs: number = 0;
  tokens: number = 0;
}

/** 手写区的一个点（视图 vp） */
export class PadPoint {
  x: number;
  y: number;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }
}

export class FormulaRecognizer {
  private static enc?: mindSporeLite.Model;
  private static dec?: mindSporeLite.Model;
  private static vocab: string[] = [];
  private static byteOf: Map<string, number> = new Map<string, number>();
  private static loading?: Promise<boolean>;
  /** 首次加载耗时（毫秒），自测记帧率时一起打 */
  static loadMs: number = 0;

  /** 模型只加载一次（第一次点“识别”时） */
  static ensure(ctx: common.Context): Promise<boolean> {
    if (FormulaRecognizer.enc !== undefined && FormulaRecognizer.dec !== undefined) {
      return Promise.resolve(true);
    }
    if (FormulaRecognizer.loading === undefined) {
      FormulaRecognizer.loading = FormulaRecognizer.load(ctx);
    }
    return FormulaRecognizer.loading;
  }

  private static async load(ctx: common.Context): Promise<boolean> {
    const t0: number = Date.now();
    try {
      const context: mindSporeLite.Context = { target: ['cpu'], cpu: { threadNum: 4 } };
      const encBuf: ArrayBuffer = await FormulaRecognizer.raw(ctx, 'mfr/mfr_encoder.ms');
      const decBuf: ArrayBuffer = await FormulaRecognizer.raw(ctx, 'mfr/mfr_decoder.ms');
      FormulaRecognizer.enc = await mindSporeLite.loadModelFromBuffer(encBuf, context);
      FormulaRecognizer.dec = await mindSporeLite.loadModelFromBuffer(decBuf, context);
      const vocabBuf: ArrayBuffer = await FormulaRecognizer.raw(ctx, 'mfr/vocab.json');
      const text: string = util.TextDecoder.create('utf-8').decodeToString(new Uint8Array(vocabBuf));
      FormulaRecognizer.vocab = JSON.parse(text) as string[];
      FormulaRecognizer.byteOf = FormulaRecognizer.bytesToUnicode();
      FormulaRecognizer.loadMs = Date.now() - t0;
      Log.i(`[公式识别] 模型加载 ${FormulaRecognizer.loadMs}ms，词表 ${FormulaRecognizer.vocab.length}`);
      return true;
    } catch (e) {
      Log.w(`[公式识别] 模型加载失败 ${JSON.stringify(e)}`);
      FormulaRecognizer.loading = undefined;
      return false;
    }
  }

  /** 读 rawfile；读不到返回空缓冲（加载模型时会因此失败并提示） */
  private static async raw(ctx: common.Context, path: string): Promise<ArrayBuffer> {
    try {
      const u8: Uint8Array = await ctx.resourceManager.getRawFileContent(path);
      return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
    } catch (e) {
      Log.w(`[公式识别] 读 ${path} 失败 ${JSON.stringify(e)}`);
      return new ArrayBuffer(0);
    }
  }

  /** 笔画 → 白底黑线的图（只画笔迹外接矩形那一块，线宽 lineW vp），交给 recognize */
  static strokesToPixelMap(strokes: PadPoint[][], lineW: number, margin: number = 0): image.PixelMap | undefined {
    let x0: number = Number.MAX_VALUE;
    let y0: number = Number.MAX_VALUE;
    let x1: number = -Number.MAX_VALUE;
    let y1: number = -Number.MAX_VALUE;
    for (const s of strokes) {
      for (const p of s) {
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
    }
    if (x1 < x0) {
      return undefined;
    }
    const m: number = Math.max(lineW, margin);
    const w: number = Math.ceil(x1 - x0 + 2 * m);
    const h: number = Math.ceil(y1 - y0 + 2 * m);
    const off: OffscreenCanvas = new OffscreenCanvas(w, h);
    const g: OffscreenCanvasRenderingContext2D = off.getContext('2d');
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#000000';
    g.fillStyle = '#000000';
    g.lineWidth = lineW;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const s of strokes) {
      if (s.length === 1) {
        g.beginPath();
        g.arc(s[0].x - x0 + m, s[0].y - y0 + m, lineW / 2, 0, Math.PI * 2);
        g.fill();
        continue;
      }
      g.beginPath();
      g.moveTo(s[0].x - x0 + m, s[0].y - y0 + m);
      for (let i = 1; i < s.length; i++) {
        g.lineTo(s[i].x - x0 + m, s[i].y - y0 + m);
      }
      g.stroke();
    }
    return g.getPixelMap(0, 0, w, h);
  }

  static async recognize(ctx: common.Context, pm: image.PixelMap): Promise<RecognizeResult> {
    const r: RecognizeResult = new RecognizeResult();
    if (!(await FormulaRecognizer.ensure(ctx)) || FormulaRecognizer.enc === undefined ||
      FormulaRecognizer.dec === undefined) {
      r.error = '识别模型没加载起来';
      return r;
    }
    try {
      const t0: number = Date.now();
      const input: Float32Array = await FormulaRecognizer.preprocess(pm);
      const t1: number = Date.now();
      r.prepMs = t1 - t0;

      const encIn: mindSporeLite.MSTensor[] = FormulaRecognizer.enc.getInputs();
      const shape: number[] = encIn[0].shape;
      // 转换后的编码器要 NHWC [1,384,384,3]；万一是 NCHW 就转过去
      const data: Float32Array = shape.length === 4 && shape[1] === 3 ? FormulaRecognizer.toNchw(input) : input;
      encIn[0].setData(data.buffer);
      const encOut: mindSporeLite.MSTensor[] = await FormulaRecognizer.enc.predict(encIn);
      const hidden: ArrayBuffer = encOut[0].getData();
      const hShape: number[] = encOut[0].shape;  // [1, 578, 384]
      const t2: number = Date.now();
      r.encMs = t2 - t1;

      const ids: number[] = [START_TOKEN];
      for (let step = 0; step < MAX_TOKENS; step++) {
        const next: number = await FormulaRecognizer.decodeStep(ids, hidden, hShape);
        if (next < 0) {
          r.error = '解码失败';
          return r;
        }
        if (next === EOS_TOKEN) {
          break;
        }
        ids.push(next);
      }
      r.decMs = Date.now() - t2;
      r.tokens = ids.length - 1;
      r.latex = FormulaRecognizer.detokenize(ids.slice(1));
      r.ok = r.latex.length > 0;
      if (!r.ok) {
        r.error = '没认出公式';
      }
      Log.i(`[公式识别] 预处理 ${r.prepMs}ms 编码 ${r.encMs}ms 解码 ${r.decMs}ms 词元 ${r.tokens}：${r.latex}`);
      return r;
    } catch (e) {
      r.error = `识别出错 ${JSON.stringify(e)}`;
      Log.w(`[公式识别] ${r.error}`);
      return r;
    }
  }

  /** 解码一步：返回下一个词元（贪心），失败返回 -1 */
  private static async decodeStep(ids: number[], hidden: ArrayBuffer, hShape: number[]): Promise<number> {
    const dec: mindSporeLite.Model = FormulaRecognizer.dec as mindSporeLite.Model;
    let ins: mindSporeLite.MSTensor[] = dec.getInputs();
    let idIdx: number = -1;
    let hIdx: number = -1;
    ins.forEach((t: mindSporeLite.MSTensor, i: number) => {
      if (t.name.includes('input_ids')) {
        idIdx = i;
      } else if (t.name.includes('encoder_hidden_states')) {
        hIdx = i;
      }
    });
    if (idIdx < 0 || hIdx < 0) {
      Log.w(`[公式识别] 解码器输入名不对：${ins.map((t: mindSporeLite.MSTensor) => t.name).join(',')}`);
      return -1;
    }
    const dims: number[][] = ins.map((t: mindSporeLite.MSTensor) => t.shape);
    dims[idIdx] = [1, ids.length];
    dims[hIdx] = [1, hShape[1], hShape[2]];
    if (!dec.resize(ins, dims)) {
      return -1;
    }
    ins = dec.getInputs();
    if (ins[idIdx].dtype === mindSporeLite.DataType.NUMBER_TYPE_INT32) {
      ins[idIdx].setData(new Int32Array(ids).buffer);
    } else {
      const big: BigInt64Array = new BigInt64Array(ids.length);
      ids.forEach((v: number, i: number) => {
        big[i] = BigInt(v);
      });
      ins[idIdx].setData(big.buffer);
    }
    ins[hIdx].setData(hidden);
    const outs: mindSporeLite.MSTensor[] = await dec.predict(ins);
    const ls: number[] = outs[0].shape;  // [1, T, V]
    const V: number = ls[ls.length - 1];
    const logits: Float32Array = new Float32Array(outs[0].getData());
    const base: number = (ls[1] - 1) * V;
    let best: number = 0;
    for (let v = 1; v < V; v++) {
      if (logits[base + v] > logits[base + best]) {
        best = v;
      }
    }
    return best;
  }

  /** 笔迹图 → NHWC float32 [1,384,384,3]：透明处当白底，四周留边，双线性缩放，(v/255-0.5)/0.5 */
  private static async preprocess(pm: image.PixelMap): Promise<Float32Array> {
    const info: image.ImageInfo = await pm.getImageInfo();
    const w: number = info.size.width;
    const h: number = info.size.height;
    const stride: number = pm.getBytesNumberPerRow();
    const buf: ArrayBuffer = new ArrayBuffer(pm.getPixelBytesNumber());
    await pm.readPixelsToBuffer(buf);
    const px: Uint8Array = new Uint8Array(buf);
    const bgra: boolean = info.pixelFormat === image.PixelMapFormat.BGRA_8888;
    const premul: boolean = info.alphaType === image.AlphaType.PREMUL;
    // 先合成到白底的灰度（公式只看笔迹深浅；三个通道填同一个值）
    const gray: Float32Array = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o: number = y * stride + x * 4;
        const a: number = px[o + 3] / 255;
        const r: number = px[o + (bgra ? 2 : 0)];
        const g: number = px[o + 1];
        const b: number = px[o + (bgra ? 0 : 2)];
        const lum: number = 0.299 * r + 0.587 * g + 0.114 * b;
        gray[y * w + x] = premul ? lum + (1 - a) * 255 : a * lum + (1 - a) * 255;
      }
    }
    const pad: number = Math.max(12, Math.round(Math.max(w, h) * PAD_RATIO));
    const W: number = w + 2 * pad;
    const H: number = h + 2 * pad;
    const out: Float32Array = new Float32Array(SIZE * SIZE * 3);
    const sample = (sx: number, sy: number): number => {
      const x: number = sx - pad;
      const y: number = sy - pad;
      if (x < 0 || y < 0 || x > w - 1 || y > h - 1) {
        return 255;
      }
      const x0: number = Math.floor(x);
      const y0: number = Math.floor(y);
      const x1: number = Math.min(w - 1, x0 + 1);
      const y1: number = Math.min(h - 1, y0 + 1);
      const fx: number = x - x0;
      const fy: number = y - y0;
      const top: number = gray[y0 * w + x0] * (1 - fx) + gray[y0 * w + x1] * fx;
      const bot: number = gray[y1 * w + x0] * (1 - fx) + gray[y1 * w + x1] * fx;
      return top * (1 - fy) + bot * fy;
    };
    for (let oy = 0; oy < SIZE; oy++) {
      const sy: number = (oy + 0.5) * H / SIZE - 0.5;
      for (let ox = 0; ox < SIZE; ox++) {
        const v: number = sample((ox + 0.5) * W / SIZE - 0.5, sy) / 127.5 - 1;
        const o: number = (oy * SIZE + ox) * 3;
        out[o] = v;
        out[o + 1] = v;
        out[o + 2] = v;
      }
    }
    return out;
  }

  private static toNchw(nhwc: Float32Array): Float32Array {
    const out: Float32Array = new Float32Array(nhwc.length);
    const plane: number = SIZE * SIZE;
    for (let i = 0; i < plane; i++) {
      out[i] = nhwc[i * 3];
      out[plane + i] = nhwc[i * 3 + 1];
      out[2 * plane + i] = nhwc[i * 3 + 2];
    }
    return out;
  }

  /** 词元 → LaTeX：字节级 BPE，按 GPT-2 的 bytes_to_unicode 还原字节再 UTF-8 解码 */
  private static detokenize(ids: number[]): string {
    const bytes: number[] = [];
    for (const id of ids) {
      const tok: string = FormulaRecognizer.vocab[id] ?? '';
      if (tok.startsWith('<') && tok.endsWith('>')) {
        continue;  // <s> </s> <pad> <unk> <mask>
      }
      for (const ch of tok) {
        const b: number | undefined = FormulaRecognizer.byteOf.get(ch);
        if (b !== undefined) {
          bytes.push(b);
        }
      }
    }
    return util.TextDecoder.create('utf-8').decodeToString(new Uint8Array(bytes)).trim();
  }

  private static bytesToUnicode(): Map<string, number> {
    const bs: number[] = [];
    for (let c = 33; c <= 126; c++) {
      bs.push(c);
    }
    for (let c = 161; c <= 172; c++) {
      bs.push(c);
    }
    for (let c = 174; c <= 255; c++) {
      bs.push(c);
    }
    const cs: number[] = bs.slice();
    let n: number = 0;
    for (let b = 0; b < 256; b++) {
      if (!bs.includes(b)) {
        bs.push(b);
        cs.push(256 + n);
        n++;
      }
    }
    const m: Map<string, number> = new Map<string, number>();
    bs.forEach((b: number, i: number) => {
      m.set(String.fromCharCode(cs[i]), b);
    });
    return m;
  }
}
