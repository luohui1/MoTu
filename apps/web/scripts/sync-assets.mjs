/**
 * 同步根目录共用素材库 `素材/` 与 Web 运行库 Worker 到 `apps/web/public/`：
 *   - 导图主题 JSON -> motu-assets/themes.json
 *   - 导图模板 JSON -> motu-assets/templates.json
 *   - 笔记块模板 JSON -> motu-assets/note-templates.json
 *   - 公式符号库 JSON -> motu-assets/symbols.json
 *   - 图形库 JSON -> motu-assets/shapes.json
 *   - 示例 Markdown 文档 -> motu-assets/samples.json
 *   - MFR 公式分词词表 -> motu-assets/mfr/vocab.json
 *   - 手写纸张 SVG -> motu-assets/papers/* + papers.json
 *   - 封面与空状态配图 -> motu-assets/images/*
 *   - ONNX Runtime Web WASM/MJS -> public/ort/*
 *   - PDF.js Worker -> public/pdf.worker.min.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '../..');
const assetsRoot = path.join(repoRoot, '素材');
const outRoot = path.join(webRoot, 'public/motu-assets');
const ortOutRoot = path.join(webRoot, 'public/ort');

const PAPER_NAMES = {
  blank: '空白纸',
  'ruled-7mm': '7mm 横线',
  'ruled-8mm': '8mm 宽距横线',
  'grid-5mm': '5mm 方格',
  'dots-5mm': '5mm 点阵',
  cornell: '康奈尔笔记页',
  coordinate: '直角坐标纸',
  'english-4line': '四线三格',
  'isometric-dots': '等轴测点阵',
  mizige: '米字格',
  tianzige: '田字格',
  staff: '五线谱',
  'weekly-planner': '周计划页'
};

function ensureCleanDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
  fs.mkdirSync(dirPath, { recursive: true });
}

function syncThemes() {
  const srcDir = path.join(assetsRoot, '导图主题');
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.json'));
  const list = files.map((f) => JSON.parse(fs.readFileSync(path.join(srcDir, f), 'utf8')));
  const priority = ['default-fresh', 'paper-eye-care', 'dark-night', 'academic', 'business-mono', 'exam-focus', 'hand-drawn', 'rainbow'];
  list.sort((a, b) => {
    const ia = priority.indexOf(a.id);
    const ib = priority.indexOf(b.id);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
  fs.writeFileSync(path.join(outRoot, 'themes.json'), JSON.stringify(list, null, 2), 'utf8');
  return list.length;
}

function syncTemplates() {
  const srcDir = path.join(assetsRoot, '导图模板');
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.json'));
  const list = files.map((f) => {
    const raw = JSON.parse(fs.readFileSync(path.join(srcDir, f), 'utf8'));
    return {
      id: path.basename(f, '.json'),
      ...raw
    };
  });
  fs.writeFileSync(path.join(outRoot, 'templates.json'), JSON.stringify(list, null, 2), 'utf8');
  return list.length;
}

function syncNoteTemplates() {
  const srcDir = path.join(assetsRoot, '笔记模板');
  const indexPath = path.join(srcDir, 'index.json');
  let list = [];
  if (fs.existsSync(indexPath)) {
    const idx = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const items = Array.isArray(idx.templates) ? idx.templates : [];
    for (const meta of items) {
      const filePath = path.join(srcDir, meta.file ?? `${meta.id}.json`);
      if (!fs.existsSync(filePath)) continue;
      const body = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      list.push({
        id: meta.id,
        name: meta.name ?? body.name ?? meta.id,
        category: meta.category ?? body.category ?? '通用',
        description: meta.description ?? body.description ?? '',
        paper: meta.paper ?? body.paper ?? 'blank',
        icon: meta.icon ?? 'file-text',
        tags: meta.tags ?? body.tags ?? [],
        placeholders: body.placeholders ?? [],
        blocks: Array.isArray(body.blocks) ? body.blocks : []
      });
    }
  } else {
    const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.json') && f !== 'index.json');
    for (const f of files) {
      const body = JSON.parse(fs.readFileSync(path.join(srcDir, f), 'utf8'));
      list.push({
        id: path.basename(f, '.json'),
        name: body.name ?? path.basename(f, '.json'),
        category: body.category ?? '通用',
        description: body.description ?? '',
        paper: body.paper ?? 'blank',
        icon: 'file-text',
        tags: body.tags ?? [],
        placeholders: body.placeholders ?? [],
        blocks: Array.isArray(body.blocks) ? body.blocks : []
      });
    }
  }
  fs.writeFileSync(path.join(outRoot, 'note-templates.json'), JSON.stringify(list, null, 2), 'utf8');
  return list.length;
}

function syncPapers() {
  const srcDir = path.join(assetsRoot, '纸张');
  const dstDir = path.join(outRoot, 'papers');
  fs.mkdirSync(dstDir, { recursive: true });
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.svg'));
  for (const f of files) {
    fs.copyFileSync(path.join(srcDir, f), path.join(dstDir, f));
  }
  const order = Object.keys(PAPER_NAMES);
  const stems = files
    .filter((f) => f.endsWith('-light.svg'))
    .map((f) => f.slice(0, -'-light.svg'.length))
    .sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });

  const list = stems.map((id) => ({
    id,
    name: PAPER_NAMES[id] ?? id,
    lightUrl: `./motu-assets/papers/${id}-light.svg`,
    darkUrl: fs.existsSync(path.join(srcDir, `${id}-dark.svg`))
      ? `./motu-assets/papers/${id}-dark.svg`
      : `./motu-assets/papers/${id}-light.svg`
  }));
  fs.writeFileSync(path.join(outRoot, 'papers.json'), JSON.stringify(list, null, 2), 'utf8');
  return list.length;
}

function walkImages(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkImages(full, out);
    } else if (/\.(webp|png|jpg|jpeg|svg)$/i.test(entry.name)) {
      out.push(full);
    }
  }
}

function syncImages() {
  const srcDir = path.join(assetsRoot, '图片');
  const dstDir = path.join(outRoot, 'images');
  fs.mkdirSync(dstDir, { recursive: true });
  const files = [];
  walkImages(srcDir, files);
  for (const file of files) {
    fs.copyFileSync(file, path.join(dstDir, path.basename(file)));
  }
  return files.length;
}

function syncSymbols() {
  const src = path.join(assetsRoot, '公式/symbols.json');
  if (!fs.existsSync(src)) return 0;
  const parsed = JSON.parse(fs.readFileSync(src, 'utf8'));
  fs.copyFileSync(src, path.join(outRoot, 'symbols.json'));
  return Array.isArray(parsed.groups) ? parsed.groups.length : 0;
}

function syncShapes() {
  const src = path.join(assetsRoot, '图形库/shapes.json');
  if (!fs.existsSync(src)) return 0;
  const parsed = JSON.parse(fs.readFileSync(src, 'utf8'));
  fs.copyFileSync(src, path.join(outRoot, 'shapes.json'));
  return Array.isArray(parsed.shapes) ? parsed.shapes.length : 0;
}

function syncSamples() {
  const srcDir = path.join(assetsRoot, '示例文档');
  if (!fs.existsSync(srcDir)) return 0;
  const skip = new Set(['README.md', 'SCHEMA.md', 'LICENSES.md']);
  const files = fs
    .readdirSync(srcDir)
    .filter((f) => f.endsWith('.md') && !skip.has(f))
    .sort();
  const list = files.map((f) => {
    const content = fs.readFileSync(path.join(srcDir, f), 'utf8').replace(/\r\n/g, '\n');
    const headingMatch = content.match(/^#\s+(.+)$/m);
    return {
      id: path.basename(f, '.md'),
      title: headingMatch ? headingMatch[1].trim() : path.basename(f, '.md'),
      markdown: content
    };
  });
  fs.writeFileSync(path.join(outRoot, 'samples.json'), JSON.stringify(list, null, 2), 'utf8');
  return list.length;
}

function syncMfrVocab() {
  const src = path.join(repoRoot, 'apps/harmony/entry/src/main/resources/rawfile/mfr/vocab.json');
  if (!fs.existsSync(src)) return false;
  const dstDir = path.join(outRoot, 'mfr');
  fs.mkdirSync(dstDir, { recursive: true });
  fs.copyFileSync(src, path.join(dstDir, 'vocab.json'));
  return true;
}

function syncRuntimes() {
  let ortCount = 0;
  const ortSrc = path.join(webRoot, 'node_modules/onnxruntime-web/dist');
  if (fs.existsSync(ortSrc)) {
    ensureCleanDir(ortOutRoot);
    const ortFiles = ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'];
    for (const f of ortFiles) {
      fs.copyFileSync(path.join(ortSrc, f), path.join(ortOutRoot, f));
      ortCount += 1;
    }
  }

  let pdfWorkerOk = false;
  const pdfLegacyWorker = path.join(webRoot, 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs');
  const pdfFallbackWorker = path.join(webRoot, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
  const pdfSrc = fs.existsSync(pdfLegacyWorker) ? pdfLegacyWorker : pdfFallbackWorker;
  if (fs.existsSync(pdfSrc)) {
    fs.mkdirSync(path.join(webRoot, 'public'), { recursive: true });
    fs.copyFileSync(pdfSrc, path.join(webRoot, 'public/pdf.worker.min.mjs'));
    pdfWorkerOk = true;
  }

  const copyFlatDir = (srcDir, dstDir) => {
    if (!fs.existsSync(srcDir)) return;
    ensureCleanDir(dstDir);
    for (const f of fs.readdirSync(srcDir)) {
      const srcFile = path.join(srcDir, f);
      if (fs.statSync(srcFile).isFile()) {
        fs.copyFileSync(srcFile, path.join(dstDir, f));
      }
    }
  };

  copyFlatDir(
    path.join(webRoot, 'node_modules/pdfjs-dist/standard_fonts'),
    path.join(webRoot, 'public/pdf_standard_fonts')
  );
  copyFlatDir(
    path.join(webRoot, 'node_modules/pdfjs-dist/cmaps'),
    path.join(webRoot, 'public/pdf_cmaps')
  );
  copyFlatDir(
    path.join(webRoot, 'node_modules/pdfjs-dist/wasm'),
    path.join(webRoot, 'public/pdf_wasm')
  );
  return { ortCount, pdfWorkerOk };
}

function syncHtmlTemplateAssets() {
  const source = path.join(webRoot, 'node_modules/function-plot');
  const library = fs.readFileSync(path.join(source, 'dist/function-plot.js'), 'utf8');
  const license = fs.readFileSync(path.join(source, 'LICENSE'), 'utf8');
  const target = path.join(outRoot, 'html-templates');
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'function-plot.js'), `/*!\n${license}\n*/\n${library.replace(/\/\/# sourceMappingURL=.*$/m, '')}`);
}

if (!fs.existsSync(assetsRoot)) {
  console.error(`[motu-web] 未找到素材目录: ${assetsRoot}`);
  process.exit(1);
}

ensureCleanDir(outRoot);
const themesCount = syncThemes();
const templatesCount = syncTemplates();
const noteTemplatesCount = syncNoteTemplates();
const papersCount = syncPapers();
const imagesCount = syncImages();
const symbolGroups = syncSymbols();
const shapesCount = syncShapes();
const samplesCount = syncSamples();
const vocabOk = syncMfrVocab();
const { ortCount, pdfWorkerOk } = syncRuntimes();
syncHtmlTemplateAssets();

console.log(
  `[motu-web] 已同步素材 -> 主题 ${themesCount} 套、导图模板 ${templatesCount} 套、笔记模板 ${noteTemplatesCount} 套、纸张 ${papersCount} 种、图片 ${imagesCount} 张、符号组 ${symbolGroups} 组、图形 ${shapesCount} 个、示例 ${samplesCount} 篇、MFR词表=${vocabOk}、ORT文件=${ortCount}、PDFWorker=${pdfWorkerOk}`
);
