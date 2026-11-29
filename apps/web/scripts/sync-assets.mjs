/**
 * 同步根目录共用素材库 `素材/` 到 `apps/web/public/motu-assets/`：
 *   - 导图主题 JSON -> themes.json
 *   - 导图模板 JSON -> templates.json
 *   - 手写纸张 SVG -> papers/*-(light|dark).svg + papers.json
 *   - 封面与空状态配图 -> images/*
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsRoot = path.resolve(__dirname, '../../../素材');
const outRoot = path.resolve(__dirname, '../public/motu-assets');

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

if (!fs.existsSync(assetsRoot)) {
  console.error(`[motu-web] 未找到素材目录: ${assetsRoot}`);
  process.exit(1);
}

ensureCleanDir(outRoot);
const themesCount = syncThemes();
const templatesCount = syncTemplates();
const papersCount = syncPapers();
const imagesCount = syncImages();
console.log(`[motu-web] 已同步素材 -> 主题 ${themesCount} 套、模板 ${templatesCount} 套、纸张 ${papersCount} 种、图片 ${imagesCount} 张`);
