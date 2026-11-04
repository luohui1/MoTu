// 素材同步（仓库 素材/ 是唯一来源，鸿蒙外壳不自带任何模板 / 主题 / 纸张 / 图形 / 图标）
//
// 做四件事：
//   1. 整个 素材/（除 图片/）镜像到 entry/src/main/resources/rawfile/motu-assets/（.gitignore 忽略，不进仓）；
//      应用启动时再由 AssetsInstaller 拷到沙盒 filesDir/motu-assets/，把绝对路径交给引擎 motu_engine_new(assets_root)；
//   2. 按 素材/图标/index.json 把图标 SVG 复制为 resources/base/media/ic_<id>.svg（描边改 1.5，设计规范 2.5）；
//   3. 生成 entry/src/main/ets/design/IconData.ets（$r 只接受字面量，所以把 id → 资源 的映射写成代码；
//      另附 SVG path 数据，供 MotuIcon 的 Path 回退渲染）。
//   4. 素材/图片/<用途>/<名>-light|-dark.<jpg|png|webp> → resources/base/media/il_<名>.<ext>（浅色）与
//      resources/dark/media/il_<名>.<ext>（深色，系统按深浅色自动切换）；只有 -light 的图深色模式也用它（如笔记本封面）。
//      界面用 $r('app.media.il_<名>') 引用。图片 / 插画只在 素材/图片 维护一份（CLAUDE.md“原创图片素材”）。
// 第 2、3、4 步产物由脚本生成、入库，便于 IDE / Previewer 直接打开；请勿手改。
//
// 用法：
//   node apps/harmony/tools/sync-assets.cjs                 # 同步源码树（素材默认取 <仓库>/素材）
//   MOTU_ASSETS_SRC=D:\...\素材 node sync-assets.cjs        # 指定素材目录
// entry/hvigorfile.ts 的 syncMotuAssets 任务在每次构建前调用本模块（镜像构建时由 build.ps1 设置 MOTU_ASSETS_SRC）。
'use strict';
const fs = require('fs');
const path = require('path');

function rmrf(p) {
  if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

// ---------- SVG 元素 → path 命令 ----------
const num = (s) => Number.parseFloat(s);
const f = (v) => Number(v.toFixed(3)).toString();
const attr = (tag, k) => {
  const m = tag.match(new RegExp(`\\s${k}="([^"]*)"`));
  return m ? m[1] : undefined;
};
function rectPath(x, y, w, h, rx, ry) {
  if (!rx && !ry) return `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
  rx = Math.min(rx ?? ry, w / 2);
  ry = Math.min(ry ?? rx, h / 2);
  return `M${f(x + rx)} ${f(y)}H${f(x + w - rx)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x + w)} ${f(y + ry)}V${f(y + h - ry)}` +
    `A${f(rx)} ${f(ry)} 0 0 1 ${f(x + w - rx)} ${f(y + h)}H${f(x + rx)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x)} ${f(y + h - ry)}` +
    `V${f(y + ry)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x + rx)} ${f(y)}Z`;
}
function ellipsePath(cx, cy, rx, ry) {
  return `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`;
}
function toPaths(svg) {
  const out = [];
  const tags = svg.match(/<(path|circle|ellipse|rect|line|polyline|polygon)\b[^>]*>/g) || [];
  for (const tag of tags) {
    const kind = tag.match(/^<(\w+)/)[1];
    if (kind === 'path') out.push(attr(tag, 'd'));
    else if (kind === 'circle') {
      const r = num(attr(tag, 'r'));
      out.push(ellipsePath(num(attr(tag, 'cx') || '0'), num(attr(tag, 'cy') || '0'), r, r));
    } else if (kind === 'ellipse') {
      out.push(ellipsePath(num(attr(tag, 'cx') || '0'), num(attr(tag, 'cy') || '0'), num(attr(tag, 'rx')), num(attr(tag, 'ry'))));
    } else if (kind === 'rect') {
      const rx = attr(tag, 'rx'), ry = attr(tag, 'ry');
      out.push(rectPath(num(attr(tag, 'x') || '0'), num(attr(tag, 'y') || '0'), num(attr(tag, 'width')), num(attr(tag, 'height')),
        rx !== undefined ? num(rx) : undefined, ry !== undefined ? num(ry) : undefined));
    } else if (kind === 'line') {
      out.push(`M${attr(tag, 'x1')} ${attr(tag, 'y1')}L${attr(tag, 'x2')} ${attr(tag, 'y2')}`);
    } else {
      const pts = attr(tag, 'points').trim().split(/[\s,]+/).map(num);
      let d = `M${f(pts[0])} ${f(pts[1])}`;
      for (let i = 2; i < pts.length; i += 2) d += `L${f(pts[i])} ${f(pts[i + 1])}`;
      if (kind === 'polygon') d += 'Z';
      out.push(d);
    }
  }
  return out.filter((d) => d && d.length > 0);
}

const resName = (id) => 'ic_' + id.replace(/[^a-zA-Z0-9]/g, '_');

/**
 * @param {{ moduleDir: string, assetsSrc?: string, log?: (msg: string) => void }} opts
 */
function syncAssets(opts) {
  const log = opts.log || ((m) => console.log(m));
  const moduleDir = opts.moduleDir;
  // 素材目录查找顺序：参数 → 环境变量 MOTU_ASSETS_SRC → 镜像目录里的 .motu-assets-src（build.ps1 写入，
  // 让 DevEco 直接打开镜像构建时也能找到仓库素材）→ 源码树相对位置 <仓库>/素材
  const marker = path.resolve(moduleDir, '..', '.motu-assets-src');
  const fromMarker = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '';
  const assetsSrc = opts.assetsSrc || process.env.MOTU_ASSETS_SRC || fromMarker ||
    path.resolve(moduleDir, '..', '..', '..', '素材');
  if (!fs.existsSync(path.join(assetsSrc, 'README.md'))) {
    log(`[motu] 找不到素材目录 ${assetsSrc}，跳过同步（保留已有的生成文件）`);
    return false;
  }
  const res = path.join(moduleDir, 'src', 'main', 'resources');
  // 1. rawfile/motu-assets
  const raw = path.join(res, 'rawfile', 'motu-assets');
  rmrf(raw);
  copyDir(assetsSrc, raw);
  rmrf(path.join(raw, '图片'));  // 插画走 media（第 4 步），不在 rawfile 里再放一份
  log(`[motu] 素材已同步到 ${raw}`);

  // 2. 图标 → media
  const iconDir = path.join(assetsSrc, '图标');
  const index = JSON.parse(fs.readFileSync(path.join(iconDir, 'index.json'), 'utf8'));
  const media = path.join(res, 'base', 'media');
  fs.mkdirSync(media, { recursive: true });
  for (const old of fs.readdirSync(media)) {
    if (/^ic_.*\.svg$/.test(old)) fs.unlinkSync(path.join(media, old));
  }
  const entries = [];
  const cases = [];
  for (const icon of index) {
    const svg = fs.readFileSync(path.join(iconDir, icon.file), 'utf8');
    // 设计规范 2.5：1.5px 描边；ArkUI SVG 对 currentColor 的支持未核实，默认色写成 text.secondary，着色交给 fillColor
    const out = svg
      .replace(/stroke-width="2"/g, 'stroke-width="1.5"')
      .replace(/currentColor/g, '#475569');
    const name = resName(icon.id);
    fs.writeFileSync(path.join(media, name + '.svg'), out);
    entries.push(`  '${icon.id}': [\n${toPaths(svg).map((p) => `    '${p}'`).join(',\n')}\n  ]`);
    cases.push(`    case '${icon.id}':\n      return $r('app.media.${name}');`);
  }
  log(`[motu] 图标 ${index.length} 个已写入 ${media}`);

  // 4. 插画 → media（深色放 dark/media）
  const picDir = path.join(assetsSrc, '图片');
  const darkMedia = path.join(res, 'dark', 'media');
  fs.mkdirSync(darkMedia, { recursive: true });
  for (const dir of [media, darkMedia]) {
    for (const old of fs.readdirSync(dir)) {
      if (/^il_/.test(old)) fs.unlinkSync(path.join(dir, old));
    }
  }
  let pics = 0;
  const walkPics = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) {
        walkPics(p);
        continue;
      }
      const m = ent.name.match(/^([a-z0-9_]+)-(light|dark)\.(jpg|jpeg|png|webp)$/);
      if (m) {
        fs.copyFileSync(p, path.join(m[2] === 'dark' ? darkMedia : media, `il_${m[1]}.${m[3]}`));
        pics++;
      }
    }
  };
  if (fs.existsSync(picDir)) walkPics(picDir);
  log(`[motu] 插画 ${pics} 张已写入 ${media} / ${darkMedia}`);

  // 3. IconData.ets
  const ets = `/*
 * 由 apps/harmony/tools/sync-assets.cjs 根据 素材/图标/index.json 生成，请勿手改。
 * 图标来源：Lucide（ISC）+ 自绘（custom/），许可见 素材/图标/LICENSES.md。
 */

/** 图标 id → SVG path 命令（24×24 网格），供 MotuIcon 的 Path 回退渲染 */
export const ICON_PATHS: Record<string, string[]> = {
${entries.join(',\n')}
};

/** 图标 id → 媒体资源（$r 只接受字面量） */
export function iconMedia(id: string): Resource {
  switch (id) {
${cases.join('\n')}
    default:
      return $r('app.media.ic_ellipsis');
  }
}
`;
  const etsFile = path.join(moduleDir, 'src', 'main', 'ets', 'design', 'IconData.ets');
  if (!fs.existsSync(etsFile) || fs.readFileSync(etsFile, 'utf8') !== ets) {
    fs.writeFileSync(etsFile, ets);
    log(`[motu] 已生成 ${etsFile}`);
  }
  return true;
}

module.exports = { syncAssets };

if (require.main === module) {
  const moduleDir = path.resolve(__dirname, '..', 'entry');
  const ok = syncAssets({ moduleDir });
  process.exit(ok ? 0 : 1);
}
