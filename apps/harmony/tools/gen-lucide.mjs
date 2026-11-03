// Lucide 图标（ISC）→ 鸿蒙资源 + ArkTS 路径表
//
// 用法：
//   1) 导入（可选）：node apps/harmony/tools/gen-lucide.mjs --import <lucide-static/icons 目录>
//      把 ICONS 里列出的 SVG 复制为 entry/src/main/resources/base/media/ic_<名>.svg，
//      并按设计规范 2.5 把描边改为 1.5、颜色改为 text.secondary（#475569）。
//      （ArkUI 的 SVG 解析对 currentColor 的支持未核实，所以写死颜色；着色走 LucideIcon 组件的 Path 路径）
//   2) 生成：node apps/harmony/tools/gen-lucide.mjs
//      读取 media/ic_*.svg，把 path / circle / ellipse / rect / line / polyline / polygon
//      统一转成 SVG path 命令，写入 entry/src/main/ets/design/LucideData.ets。
//
// 来源：lucide-static@0.460.0 https://cdn.jsdelivr.net/npm/lucide-static@0.460.0/icons/
// 许可：ISC，见 apps/harmony/THIRD_PARTY.md
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const media = join(here, '..', 'entry', 'src', 'main', 'resources', 'base', 'media');
const outFile = join(here, '..', 'entry', 'src', 'main', 'ets', 'design', 'LucideData.ets');

// 本工程用到的图标（lucide 名 → 用途）
const ICONS = {
  'menu': '侧栏开关',
  'search': '搜索',
  'ellipsis': '更多',
  'plus': '新建',
  'undo-2': '撤销',
  'redo-2': '重做',
  'file-text': '文档 / 富文本笔记',
  'network': '思维导图',
  'list-tree': '大纲',
  'layout-grid': '卡片墙',
  'library': '学习集',
  'history': '复习',
  'repeat-2': '复习（手机 Tab）',
  'settings': '设置',
  'pen-line': '钢笔',
  'pencil': '铅笔',
  'highlighter': '荧光笔',
  'eraser': '橡皮',
  'lasso': '套索',
  'square': '矩形',
  'circle': '圆',
  'arrow-right': '箭头',
  'type': '文本',
  'maximize-2': '全屏',
  'x': '关闭',
  'chevron-right': '展开',
  'chevron-down': '折叠',
  'folder': '文件夹',
  'notebook-pen': '富文本笔记',
  'signature': '手写笔记',
  'shapes': '画布',
  'book-open': '学习集（带文档）',
  'user': '我的',
  'panel-left': '侧栏',
  'columns-2': '分栏',
  'locate': '定位',
  'trash-2': '删除',
  'copy': '复制',
  'external-link': '新窗口打开',
  'calendar-check': '今日复习',
  'sparkles': 'AI',
  'image-plus': '插入图片',
};

const resName = (n) => 'ic_' + n.replace(/-/g, '_');

function importFrom(srcDir) {
  for (const name of Object.keys(ICONS)) {
    const src = join(srcDir, name + '.svg');
    if (!existsSync(src)) throw new Error('缺少图标 ' + src);
    let svg = readFileSync(src, 'utf8');
    svg = svg
      .replace(/stroke-width="2"/, 'stroke-width="1.5"')
      .replace(/stroke="currentColor"/, 'stroke="#475569"')
      .replace(/\s*class="[^"]*"/, '');
    writeFileSync(join(media, resName(name) + '.svg'), svg);
  }
  console.log('已导入', Object.keys(ICONS).length, '个图标到', media);
}

const num = (s) => Number.parseFloat(s);
const attr = (tag, k) => {
  const m = tag.match(new RegExp(`\\s${k}="([^"]*)"`));
  return m ? m[1] : undefined;
};
const f = (v) => Number(v.toFixed(3)).toString();

function rectPath(x, y, w, h, rx, ry) {
  if (!rx && !ry) return `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
  rx = Math.min(rx ?? ry, w / 2);
  ry = Math.min(ry ?? rx, h / 2);
  return [
    `M${f(x + rx)} ${f(y)}`,
    `H${f(x + w - rx)}`,
    `A${f(rx)} ${f(ry)} 0 0 1 ${f(x + w)} ${f(y + ry)}`,
    `V${f(y + h - ry)}`,
    `A${f(rx)} ${f(ry)} 0 0 1 ${f(x + w - rx)} ${f(y + h)}`,
    `H${f(x + rx)}`,
    `A${f(rx)} ${f(ry)} 0 0 1 ${f(x)} ${f(y + h - ry)}`,
    `V${f(y + ry)}`,
    `A${f(rx)} ${f(ry)} 0 0 1 ${f(x + rx)} ${f(y)}`,
    'Z',
  ].join('');
}

function ellipsePath(cx, cy, rx, ry) {
  return `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`;
}

function toPaths(svg) {
  const out = [];
  const tags = svg.match(/<(path|circle|ellipse|rect|line|polyline|polygon)\b[^>]*>/g) ?? [];
  for (const tag of tags) {
    const kind = tag.match(/^<(\w+)/)[1];
    switch (kind) {
      case 'path': out.push(attr(tag, 'd')); break;
      case 'circle': {
        const r = num(attr(tag, 'r'));
        out.push(ellipsePath(num(attr(tag, 'cx') ?? '0'), num(attr(tag, 'cy') ?? '0'), r, r));
        break;
      }
      case 'ellipse':
        out.push(ellipsePath(num(attr(tag, 'cx') ?? '0'), num(attr(tag, 'cy') ?? '0'), num(attr(tag, 'rx')), num(attr(tag, 'ry'))));
        break;
      case 'rect': {
        const rx = attr(tag, 'rx'), ry = attr(tag, 'ry');
        out.push(rectPath(num(attr(tag, 'x') ?? '0'), num(attr(tag, 'y') ?? '0'), num(attr(tag, 'width')), num(attr(tag, 'height')),
          rx !== undefined ? num(rx) : undefined, ry !== undefined ? num(ry) : undefined));
        break;
      }
      case 'line':
        out.push(`M${attr(tag, 'x1')} ${attr(tag, 'y1')}L${attr(tag, 'x2')} ${attr(tag, 'y2')}`);
        break;
      case 'polyline':
      case 'polygon': {
        const pts = attr(tag, 'points').trim().split(/[\s,]+/).map(num);
        let d = `M${f(pts[0])} ${f(pts[1])}`;
        for (let i = 2; i < pts.length; i += 2) d += `L${f(pts[i])} ${f(pts[i + 1])}`;
        if (kind === 'polygon') d += 'Z';
        out.push(d);
        break;
      }
    }
  }
  return out;
}

function generate() {
  const files = readdirSync(media).filter((n) => /^ic_.*\.svg$/.test(n)).sort();
  const entries = [];
  const cases = [];
  for (const file of files) {
    const id = file.slice(3, -4); // 去掉 ic_ 与 .svg，保留下划线
    const name = id.replace(/_/g, '-');
    const paths = toPaths(readFileSync(join(media, file), 'utf8'));
    entries.push(`  '${name}': [\n${paths.map((p) => `    '${p}'`).join(',\n')}\n  ]`);
    cases.push(`    case '${name}':\n      return $r('app.media.${file.slice(0, -4)}');`);
  }
  const body = `/*
 * 由 tools/gen-lucide.mjs 生成，请勿手改。
 * 来源：Lucide（ISC），lucide-static@0.460.0；24×24 网格，描边图标。
 * 每个图标是若干条 SVG path 命令（circle / rect / line 等已转成 path）。
 */

export const LUCIDE_PATHS: Record<string, string[]> = {
${entries.join(',\n')}
};

/** Image 回退路径用的媒体资源（$r 只接受字面量，所以逐个列出） */
export function lucideMedia(name: string): Resource {
  switch (name) {
${cases.join('\n')}
    default:
      return $r('app.media.ic_ellipsis');
  }
}
`;
  writeFileSync(outFile, body);
  console.log('已生成', outFile, files.length, '个图标');
}

const i = process.argv.indexOf('--import');
if (i >= 0) importFrom(process.argv[i + 1]);
generate();
