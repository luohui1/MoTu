// 生成应用图标 PNG（分层图标的前景 / 背景 + 启动页图标）
// 用法：node apps/harmony/tools/gen-app-icons.mjs
// 设计：accent 渐变底（#2F80ED → #4CA1FF，设计规范 2.1）+ 白色"导图"字形（根节点 + 三个子节点 + 贝塞尔连线）。
// 分层图标规范（1024×1024，前景主体放在中间安全区）依据：
//   https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/layered-image
// 纯 Node 内置模块实现，无三方依赖。
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appScopeMedia = join(here, '..', 'AppScope', 'resources', 'base', 'media');
const entryMedia = join(here, '..', 'entry', 'src', 'main', 'resources', 'base', 'media');

// ---------- PNG 编码 ----------
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- 极简 SDF 光栅 ----------
const clamp01 = (v) => Math.min(1, Math.max(0, v));
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
  const h = clamp01((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h);
}
function bezierPoints(p0, p1, p2, p3, n = 48) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}

// 字形在 1024 坐标系内（安全区约中心 66%）
function glyphCoverage(x, y, s) {
  // s = 缩放（输出尺寸 / 1024）
  const X = x / s, Y = y / s;
  let d = Infinity;
  // 根节点
  d = Math.min(d, sdRoundRect(X, Y, 330, 512, 92, 52, 40));
  // 三个子节点
  const kids = [[690, 352], [720, 512], [690, 672]];
  for (const [kx, ky] of kids) d = Math.min(d, sdRoundRect(X, Y, kx, ky, 70, 34, 30));
  // 连线（线宽 22）
  let dl = Infinity;
  for (const [kx, ky] of kids) {
    const pts = bezierPoints([422, 512], [520, 512], [520, ky], [kx - 70, ky]);
    for (let i = 0; i < pts.length - 1; i++) {
      dl = Math.min(dl, sdSegment(X, Y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
    }
  }
  d = Math.min(d, dl - 11);
  // 1px 抗锯齿（换算回输出像素）
  return clamp01(0.5 - d * s);
}

function render(size, { background, foreground }) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size / 1024;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      if (background) {
        const t = clamp01((x + y) / (2 * size)); // 135° 渐变
        r = 0x2f + (0x4c - 0x2f) * t;
        g = 0x80 + (0xa1 - 0x80) * t;
        b = 0xed + (0xff - 0xed) * t;
        a = 255;
      }
      if (foreground) {
        const cov = glyphCoverage(x + 0.5, y + 0.5, s);
        // 白色 over 合成
        r = r * (1 - cov) + 255 * cov;
        g = g * (1 - cov) + 255 * cov;
        b = b * (1 - cov) + 255 * cov;
        a = background ? 255 : cov * 255;
        if (!background && cov > 0) { r = 255; g = 255; b = 255; }
      }
      const i = (y * size + x) * 4;
      buf[i] = Math.round(r); buf[i + 1] = Math.round(g); buf[i + 2] = Math.round(b); buf[i + 3] = Math.round(a);
    }
  }
  return encodePng(size, size, buf);
}

function out(dir, name, png) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), png);
  console.log('写入', join(dir, name), png.length, 'bytes');
}

const bg = render(1024, { background: true, foreground: false });
const fg = render(1024, { background: false, foreground: true });
const start = render(256, { background: true, foreground: true });
for (const dir of [appScopeMedia, entryMedia]) {
  out(dir, 'background.png', bg);
  out(dir, 'foreground.png', fg);
}
out(entryMedia, 'startIcon.png', start);
out(entryMedia, 'review_card_preview.png', render(256, { background: true, foreground: true }));

// ---------- 导图画布点阵底纹（设计规范 2.1：bg.map 带 24px 极淡点阵 #E3E7EE；深色 #1E2538） ----------
// 48×48 像素，中心一个半径约 1.6px 的点；在 ArkUI 里用 backgroundImageSize 24×24 vp 平铺。
function dotTile(bgHex, dotHex) {
  const size = 48;
  const buf = Buffer.alloc(size * size * 4);
  const p = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const bg = [p(bgHex, 0), p(bgHex, 1), p(bgHex, 2)];
  const dot = [p(dotHex, 0), p(dotHex, 1), p(dotHex, 2)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) - 1.6;
      const cov = clamp01(0.5 - d);
      const i = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) buf[i + k] = Math.round(bg[k] * (1 - cov) + dot[k] * cov);
      buf[i + 3] = 255;
    }
  }
  return encodePng(size, size, buf);
}
const darkMedia = join(here, '..', 'entry', 'src', 'main', 'resources', 'dark', 'media');
out(entryMedia, 'map_dot_tile.png', dotTile('#F7F8FB', '#E3E7EE'));
out(darkMedia, 'map_dot_tile.png', dotTile('#121726', '#1E2538'));
