/**
 * 墨图 Web 3.0 神经数学公式识别引擎（Pix2Text-MFR ONNX + 可选 Vision API 双引擎）：
 *   1. 优先从同源 `./motu-assets/mfr/` 加载量化权重，并缓存至 browser CacheStorage；
 *      本地开发未放权重时自动回退镜像源 (`hf-mirror.com` -> `huggingface.co`)；
 *   2. 预处理与鸿蒙端 `FormulaRecognizer.ets` 完全同源：非白像素包围盒裁剪 + 12% 留白 + 384×384 白底归一化 [-1, 1]；
 *   3. 贪心自回归解码（START_TOKEN=2, EOS_TOKEN=2）+ GPT-2 字节级 BPE 词表反解。
 */
import type * as ort from 'onnxruntime-web/wasm';
import { AiVisionPrefs, InkStroke } from '../types';

const MODEL_SIZE = 384;
const PAD_RATIO = 0.12;
const START_TOKEN = 2;
const EOS_TOKEN = 2;
const MAX_TOKENS = 160;
const CACHE_NAME = 'motu-mfr-onnx-v1';

const ENCODER_SOURCES = [
  './motu-assets/mfr/encoder_model.onnx',
  'https://hf-mirror.com/Brian314/pix2text-mfr-quantized/resolve/main/encoder_model.onnx',
  'https://huggingface.co/Brian314/pix2text-mfr-quantized/resolve/main/encoder_model.onnx'
];

const DECODER_SOURCES = [
  './motu-assets/mfr/decoder_model.onnx',
  'https://hf-mirror.com/Brian314/pix2text-mfr-quantized/resolve/main/decoder_model.onnx',
  'https://huggingface.co/Brian314/pix2text-mfr-quantized/resolve/main/decoder_model.onnx'
];

export interface OcrResult {
  latex: string;
  engine: 'pix2text-onnx' | 'vision-api';
  elapsedMs: number;
  sourceNote: string;
}

export interface MfrProgress {
  stage: 'vocab' | 'encoder' | 'decoder' | 'preprocess' | 'infer';
  message: string;
  percent?: number;
}

export class FormulaModelLoadError extends Error {
  constructor(cause: unknown) {
    super('离线公式识别模型加载失败，请检查网络或刷新后重试。', { cause });
  }
}

interface MfrRuntime {
  Tensor: typeof ort.Tensor;
  encoder: ort.InferenceSession;
  decoder: ort.InferenceSession;
  idToToken: Map<number, string>;
  sourceNote: string;
}

let runtimeCache: MfrRuntime | null = null;
let initPromise: Promise<MfrRuntime> | null = null;

/** 检测本地 CacheStorage 中是否已缓存 ONNX 模型权重 */
export async function isMfrModelCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(CACHE_NAME);
    const enc = await cache.match('encoder_model.onnx');
    const dec = await cache.match('decoder_model.onnx');
    return Boolean(enc && dec);
  } catch {
    return false;
  }
}

function buildByteToUnicode(): Map<number, string> {
  const bs: number[] = [];
  for (let i = 33; i <= 126; i += 1) bs.push(i);
  for (let i = 161; i <= 172; i += 1) bs.push(i);
  for (let i = 174; i <= 255; i += 1) bs.push(i);
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b += 1) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n);
      n += 1;
    }
  }
  const map = new Map<number, string>();
  for (let i = 0; i < bs.length; i += 1) {
    map.set(bs[i], String.fromCharCode(cs[i]));
  }
  return map;
}

const BYTE_TO_UNICODE = buildByteToUnicode();
const UNICODE_TO_BYTE = new Map<string, number>();
BYTE_TO_UNICODE.forEach((ch, b) => UNICODE_TO_BYTE.set(ch, b));

async function loadVocab(): Promise<Map<number, string>> {
  const res = await fetch('./motu-assets/mfr/vocab.json');
  if (!res.ok) {
    throw new Error(`词表加载失败 (${res.status})`);
  }
  const raw = (await res.json()) as string[] | Record<string, number>;
  if (Array.isArray(raw)) return new Map(raw.map((token, id) => [id, token]));
  const idToToken = new Map<number, string>();
  for (const [tok, id] of Object.entries(raw)) {
    idToToken.set(id, tok);
  }
  return idToToken;
}

function decodeBpeTokens(ids: number[], idToToken: Map<number, string>): string {
  const specials = new Set([0, 1, 2, 3]);
  let raw = '';
  for (const id of ids) {
    if (specials.has(id)) continue;
    const tok = idToToken.get(id);
    if (!tok || tok === '<s>' || tok === '</s>' || tok === '<pad>' || tok === '<unk>') continue;
    raw += tok;
  }
  const bytes: number[] = [];
  for (const ch of raw) {
    const b = UNICODE_TO_BYTE.get(ch);
    if (b !== undefined) {
      bytes.push(b);
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes)).trim();
  } catch {
    return raw.replace(/\u0120/g, ' ').replace(/\u010a/g, '\n').trim();
  }
}

async function fetchModelBuffer(
  cacheKey: string,
  urls: string[],
  label: string,
  onProgress?: (p: MfrProgress) => void
): Promise<{ buffer: ArrayBuffer; originLabel: string }> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(cacheKey);
      if (hit) {
        onProgress?.({ stage: 'encoder', message: `从本地离线缓存读取 ${label}...`, percent: 100 });
        return { buffer: await hit.arrayBuffer(), originLabel: '离线缓存' };
      }
    } catch {
      // 忽略缓存读取错误
    }
  }

  let lastErr = '';
  for (const url of urls) {
    try {
      onProgress?.({
        stage: cacheKey.includes('encoder') ? 'encoder' : 'decoder',
        message: `正在加载 ${label}...`,
        percent: 15
      });
      const res = await fetch(url);
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      const total = Number(res.headers.get('content-length') ?? 0);
      const reader = res.body?.getReader();
      let buf: ArrayBuffer;
      if (reader && total > 0) {
        const chunks: Uint8Array[] = [];
        let received = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.length;
            const pct = Math.min(98, Math.round((received / total) * 100));
            onProgress?.({
              stage: cacheKey.includes('encoder') ? 'encoder' : 'decoder',
              message: `下载 ${label} (${(received / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB)`,
              percent: pct
            });
          }
        }
        const merged = new Uint8Array(received);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.length;
        }
        buf = merged.buffer;
      } else {
        buf = await res.arrayBuffer();
      }

      // 校验确认为 ONNX 模型而非 HTML 404 回退页面
      if (buf.byteLength < 1024 * 50) {
        lastErr = '响应体积异常过小';
        continue;
      }
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(cacheKey, new Response(buf.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
        } catch {
          // 忽略缓存空间限制
        }
      }
      const isSameOrigin = url.startsWith('./');
      return { buffer: buf, originLabel: isSameOrigin ? '同源内置模型' : '镜像加速权重' };
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`${label} 下载失败（${lastErr}）`);
}

async function ensureMfrRuntime(onProgress?: (p: MfrProgress) => void): Promise<MfrRuntime> {
  if (runtimeCache) return runtimeCache;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const ort = await import('onnxruntime-web/wasm');
    const baseUrl = new URL(import.meta.env.BASE_URL, document.baseURI);
    ort.env.wasm.wasmPaths = new URL('ort/', baseUrl).href;
    ort.env.wasm.numThreads = 1;

    onProgress?.({ stage: 'vocab', message: '加载 Pix2Text 公式词表...' });
    const idToToken = await loadVocab();

    const encRes = await fetchModelBuffer('encoder_model.onnx', ENCODER_SOURCES, '编码器权重', onProgress);
    const decRes = await fetchModelBuffer('decoder_model.onnx', DECODER_SOURCES, '解码器权重', onProgress);

    onProgress?.({ stage: 'infer', message: '初始化 WebAssembly ONNX 推理会话...' });
    const encoder = await ort.InferenceSession.create(encRes.buffer, { executionProviders: ['wasm'] });
    const decoder = await ort.InferenceSession.create(decRes.buffer, { executionProviders: ['wasm'] });

    runtimeCache = {
      Tensor: ort.Tensor,
      encoder,
      decoder,
      idToToken,
      sourceNote: `${encRes.originLabel} (${idToToken.size} tokens)`
    };
    return runtimeCache;
  })().catch((error: unknown) => {
    initPromise = null;
    throw new FormulaModelLoadError(error);
  });
  return initPromise;
}

/** 按非白像素包围盒裁剪手写/截图区域，缩放居中铺入 384×384 纯白底图像 */
function preprocessCanvasToFloats(srcCanvas: HTMLCanvasElement): { nchw: Float32Array; nhwc: Float32Array; hasInk: boolean } {
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx || sw === 0 || sh === 0) {
    throw new Error('画布上下文无效');
  }
  const srcData = sctx.getImageData(0, 0, sw, sh).data;
  let minX = sw;
  let minY = sh;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const idx = (y * sw + x) * 4;
      const a = srcData[idx + 3];
      if (a < 20) continue;
      if (srcData[idx] < 240 || srcData[idx + 1] < 240 || srcData[idx + 2] < 240) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      nchw: new Float32Array(3 * MODEL_SIZE * MODEL_SIZE),
      nhwc: new Float32Array(MODEL_SIZE * MODEL_SIZE * 3),
      hasInk: false
    };
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const padPx = Math.round(MODEL_SIZE * PAD_RATIO);
  const avail = MODEL_SIZE - padPx * 2;
  const scale = Math.min(avail / bw, avail / bh);
  const dw = Math.max(1, Math.round(bw * scale));
  const dh = Math.max(1, Math.round(bh * scale));
  const ox = Math.round((MODEL_SIZE - dw) / 2);
  const oy = Math.round((MODEL_SIZE - dh) / 2);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = MODEL_SIZE;
  dstCanvas.height = MODEL_SIZE;
  const dctx = dstCanvas.getContext('2d')!;
  dctx.fillStyle = '#FFFFFF';
  dctx.fillRect(0, 0, MODEL_SIZE, MODEL_SIZE);
  dctx.imageSmoothingEnabled = true;
  dctx.imageSmoothingQuality = 'high';
  dctx.drawImage(srcCanvas, minX, minY, bw, bh, ox, oy, dw, dh);

  const pixels = dctx.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE).data;
  const plane = MODEL_SIZE * MODEL_SIZE;
  const nchw = new Float32Array(3 * plane);
  const nhwc = new Float32Array(3 * plane);

  for (let i = 0; i < plane; i += 1) {
    const p = i * 4;
    const r = pixels[p] / 127.5 - 1.0;
    const g = pixels[p + 1] / 127.5 - 1.0;
    const b = pixels[p + 2] / 127.5 - 1.0;
    nchw[i] = r;
    nchw[plane + i] = g;
    nchw[plane * 2 + i] = b;

    nhwc[i * 3] = r;
    nhwc[i * 3 + 1] = g;
    nhwc[i * 3 + 2] = b;
  }
  return { nchw, nhwc, hasInk: true };
}

/** 通过本地 Pix2Text-MFR ONNX 识别画布手写或截图公式 */
export async function recognizeFormulaCanvas(
  canvas: HTMLCanvasElement,
  onProgress?: (p: MfrProgress) => void
): Promise<OcrResult> {
  const t0 = performance.now();
  onProgress?.({ stage: 'preprocess', message: '正在标准化公式图像与裁边...' });
  const prep = preprocessCanvasToFloats(canvas);
  if (!prep.hasInk) {
    throw new Error('画布内未检测到清晰墨迹或公式图形');
  }

  const rt = await ensureMfrRuntime(onProgress);
  onProgress?.({ stage: 'infer', message: '执行 Pix2Text 图像特征编码...' });

  const encInputName = rt.encoder.inputNames[0] ?? 'pixel_values';
  let encOut: ort.InferenceSession.OnnxValueMapType;
  try {
    const tensor = new rt.Tensor('float32', prep.nchw, [1, 3, MODEL_SIZE, MODEL_SIZE]);
    encOut = await rt.encoder.run({ [encInputName]: tensor });
  } catch {
    const tensor = new rt.Tensor('float32', prep.nhwc, [1, MODEL_SIZE, MODEL_SIZE, 3]);
    encOut = await rt.encoder.run({ [encInputName]: tensor });
  }

  const encOutName = rt.encoder.outputNames[0] ?? Object.keys(encOut)[0];
  const hiddenTensor = encOut[encOutName];

  const decInputNames = rt.decoder.inputNames;
  const idsName = decInputNames.find((n) => n.includes('input_ids')) ?? decInputNames[0] ?? 'input_ids';
  const hiddenName =
    decInputNames.find((n) => n.includes('encoder_hidden') || n.includes('hidden')) ??
    decInputNames[1] ??
    'encoder_hidden_states';

  const generated: number[] = [START_TOKEN];
  let useInt32 = false;

  onProgress?.({ stage: 'infer', message: '正在自回归生成 LaTeX 序列...' });

  for (let step = 0; step < MAX_TOKENS; step += 1) {
    const feeds: Record<string, ort.Tensor> = {
      [hiddenName]: hiddenTensor
    };
    const buildIdsTensor = () =>
      useInt32
        ? new rt.Tensor('int32', Int32Array.from(generated), [1, generated.length])
        : new rt.Tensor('int64', BigInt64Array.from(generated, (v) => BigInt(v)), [1, generated.length]);

    feeds[idsName] = buildIdsTensor();

    // 若导出的 decoder 包含可选 attention_mask，补全全 1 掩码
    const maskName = decInputNames.find((n) => n.includes('encoder_attention_mask'));
    if (maskName) {
      const seqLen = Number(hiddenTensor.dims[1] ?? 1);
      feeds[maskName] = useInt32
        ? new rt.Tensor('int32', new Int32Array(seqLen).fill(1), [1, seqLen])
        : new rt.Tensor('int64', new BigInt64Array(seqLen).fill(1n), [1, seqLen]);
    }

    let decOut: ort.InferenceSession.OnnxValueMapType;
    try {
      decOut = await rt.decoder.run(feeds);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!useInt32 && /int32|Expected tensor\(int32\)/i.test(msg)) {
        useInt32 = true;
        feeds[idsName] = buildIdsTensor();
        decOut = await rt.decoder.run(feeds);
      } else {
        throw e;
      }
    }

    const logitsName = rt.decoder.outputNames[0] ?? Object.keys(decOut)[0];
    const logits = decOut[logitsName];
    const dims = logits.dims;
    const vocabSize = Number(dims[dims.length - 1]);
    const seqLen = dims.length === 3 ? Number(dims[1]) : 1;
    const offset = (seqLen - 1) * vocabSize;
    const data = logits.data as Float32Array;

    let bestId = 0;
    let bestScore = -Infinity;
    for (let v = 0; v < vocabSize; v += 1) {
      const val = data[offset + v];
      if (val > bestScore) {
        bestScore = val;
        bestId = v;
      }
    }
    if (bestId === EOS_TOKEN || bestId === 0) break;
    generated.push(bestId);
  }

  const latex = decodeBpeTokens(generated, rt.idToToken);
  if (!latex) throw new Error('未识别出公式，请补写清晰的笔画后重试。');
  return {
    latex,
    engine: 'pix2text-onnx',
    elapsedMs: Math.round(performance.now() - t0),
    sourceNote: rt.sourceNote
  };
}

/** 可选配置 OpenAI 兼容多模态视觉大模型接口进行复杂手写公式识别 */
export async function recognizeFormulaVisionApi(
  canvas: HTMLCanvasElement,
  prefs: AiVisionPrefs
): Promise<OcrResult> {
  if (!prefs.apiKey.trim()) {
    throw new Error('请先在设置中填写视觉大模型 API Key');
  }
  const t0 = performance.now();
  const dataUrl = canvas.toDataURL('image/png');
  const base = prefs.baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${prefs.apiKey.trim()}`
    },
    body: JSON.stringify({
      model: prefs.model.trim() || 'gpt-4o-mini',
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: '请准确识别图片中的数学公式，仅返回纯 LaTeX 表达式本身，不要包含 $$、$、Markdown 代码块或任何多余解释。'
            },
            { type: 'image_url', image_url: { url: dataUrl } }
          ]
        }
      ],
      max_tokens: 256,
      temperature: 0
    })
  });
  if (!res.ok) {
    throw new Error(`Vision API 返回状态 ${res.status}`);
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const raw = json.choices?.[0]?.message?.content ?? '';
  const cleaned = raw
    .replace(/^```(?:latex|tex)?\s*/i, '')
    .replace(/```\s*$/, '')
    .replace(/^\$\$|\$\$$/g, '')
    .replace(/^\$|\$$/g, '')
    .trim();

  return {
    latex: cleaned || '\\text{(API 返回为空)}',
    engine: 'vision-api',
    elapsedMs: Math.round(performance.now() - t0),
    sourceNote: `Vision API (${prefs.model})`
  };
}

/**
 * 将一批矢量笔迹栅格化为白底标准画布并调用识别
 */
export async function recognizeStrokesFormula(
  strokes: InkStroke[],
  aiVision?: AiVisionPrefs,
  onProgress?: (p: MfrProgress) => void
): Promise<OcrResult> {
  if (strokes.length === 0) {
    throw new Error('手写区暂无笔迹，请先书写公式或载入手写样例');
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    if (s.tool === 'laser') continue;
    for (const pt of s.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }
  if (!Number.isFinite(minX)) {
    throw new Error('未检测到有效手写笔迹');
  }
  const w = Math.max(120, Math.ceil(maxX - minX + 48));
  const h = Math.max(80, Math.ceil(maxY - minY + 48));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const s of strokes) {
    if (s.tool === 'laser' || s.points.length === 0) continue;
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = Math.max(3.2, Math.min(7, s.width * 1.15));
    ctx.beginPath();
    ctx.moveTo(s.points[0].x - minX + 24, s.points[0].y - minY + 24);
    for (let i = 1; i < s.points.length; i += 1) {
      ctx.lineTo(s.points[i].x - minX + 24, s.points[i].y - minY + 24);
    }
    ctx.stroke();
  }

  if (aiVision?.enabled && aiVision.apiKey.trim()) {
    onProgress?.({ stage: 'infer', message: `调用视觉接口 ${aiVision.model} 识别公式...` });
    return recognizeFormulaVisionApi(canvas, aiVision);
  }
  return recognizeFormulaCanvas(canvas, onProgress);
}

function mkStroke(pts: Array<[number, number]>, idx: number): InkStroke {
  return {
    id: `preset_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    tool: 'fountain',
    color: '#17191E',
    width: 4.2,
    points: pts.map(([x, y]) => ({ x, y, p: 0.65 }))
  };
}

export interface HandwriteFormulaPreset {
  id: string;
  label: string;
  previewFormula: string;
  strokes: InkStroke[];
}

/** 3 组可直接绘入画布用于体验与实测 Pix2Text-MFR ONNX 的手写公式笔画 */
export const HANDWRITE_FORMULA_PRESETS: HandwriteFormulaPreset[] = [
  {
    id: 'euler',
    label: '欧拉恒等式 e^(iπ)+1=0',
    previewFormula: 'e^{i\\pi}+1=0',
    strokes: [
      // e
      mkStroke([[70, 128], [108, 122], [110, 104], [90, 96], [68, 108], [66, 144], [88, 158], [116, 150]], 1),
      // i 竖与点
      mkStroke([[138, 72], [136, 104]], 2),
      mkStroke([[138, 52], [139, 55]], 3),
      // pi 横、左撇、右竖
      mkStroke([[156, 70], [202, 70]], 4),
      mkStroke([[168, 70], [160, 106]], 5),
      mkStroke([[188, 70], [188, 104], [198, 106]], 6),
      // +
      mkStroke([[224, 126], [268, 126]], 7),
      mkStroke([[246, 104], [246, 148]], 8),
      // 1
      mkStroke([[294, 106], [308, 92], [308, 156]], 9),
      // =
      mkStroke([[336, 118], [378, 118]], 10),
      mkStroke([[336, 136], [378, 136]], 11),
      // 0
      mkStroke([[408, 96], [396, 124], [408, 156], [428, 142], [430, 108], [408, 96]], 12)
    ]
  },
  {
    id: 'quad',
    label: '分式推导 y = (x^2 + 1)/2',
    previewFormula: 'y=\\frac{x^2+1}{2}',
    strokes: [
      // y
      mkStroke([[74, 108], [90, 136]], 21),
      mkStroke([[108, 108], [86, 156], [74, 168]], 22),
      // =
      mkStroke([[128, 122], [166, 122]], 23),
      mkStroke([[128, 138], [166, 138]], 24),
      // x^2 + 1 分子
      mkStroke([[196, 70], [224, 104]], 25),
      mkStroke([[224, 70], [196, 104]], 26),
      mkStroke([[238, 52], [254, 48], [254, 62], [238, 74], [258, 74]], 27),
      mkStroke([[276, 86], [308, 86]], 28),
      mkStroke([[292, 70], [292, 102]], 29),
      mkStroke([[330, 66], [330, 104]], 30),
      // 分数线
      mkStroke([[184, 128], [352, 128]], 31),
      // 分母 2
      mkStroke([[250, 148], [274, 144], [278, 158], [248, 182], [282, 182]], 32)
    ]
  },
  {
    id: 'integral',
    label: '高斯积分 ∫ e^(-x²) dx',
    previewFormula: '\\int e^{-x^2}\\,dx',
    strokes: [
      // ∫
      mkStroke([[104, 58], [90, 56], [84, 78], [76, 166], [68, 184], [54, 182]], 41),
      // e
      mkStroke([[120, 130], [156, 124], [156, 108], [136, 102], [118, 114], [118, 146], [142, 158], [162, 148]], 42),
      // -x^2
      mkStroke([[170, 82], [192, 82]], 43),
      mkStroke([[204, 68], [228, 96]], 44),
      mkStroke([[228, 68], [204, 96]], 45),
      mkStroke([[240, 50], [254, 48], [252, 62], [238, 72], [256, 72]], 46),
      // dx
      mkStroke([[304, 108], [284, 118], [282, 148], [304, 154], [306, 86], [308, 156]], 47),
      mkStroke([[326, 110], [356, 154]], 48),
      mkStroke([[356, 110], [326, 154]], 49)
    ]
  }
];
