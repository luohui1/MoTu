import type { NoteFile } from '../types';
import { saveMediaBlob, uid } from './storage';

export type HtmlTemplateKind = 'function' | 'image' | 'video' | 'wave';

export const HTML_TEMPLATE_NAMES: Record<HtmlTemplateKind, string> = {
  function: '函数图像',
  image: '图片',
  video: '视频',
  wave: '驻波演示'
};

const style = `<style>
  body { margin: 8px; color: #17263c; background: #fff; font: 14px system-ui, sans-serif; }
  label { display: inline-flex; gap: 5px; align-items: center; }
  img, video, canvas { display: block; max-width: 100%; margin: 8px auto; }
</style>`;

const functionHtml = `<label>函数 <select id="equation">
  <option value="sin">a · sin(x)</option>
  <option value="cos">a · cos(x)</option>
  <option value="square">a · x²</option>
  <option value="line">a · x</option>
</select></label>
<label>a <input id="coefficient" type="range" min="-3" max="3" step=".25" value="1"></label>
<div id="plot"></div>
<script src="./lib/function-plot.js"></script>
<script>
  const equation = document.querySelector('#equation');
  const coefficient = document.querySelector('#coefficient');
  const plot = document.querySelector('#plot');
  const formulas = { sin: Math.sin, cos: Math.cos, square: x => x*x, line: x => x };
  function draw() {
    plot.replaceChildren();
    functionPlot({
      target: plot,
      width: Math.max(150, innerWidth - 16),
      height: Math.max(140, innerHeight - 48),
      xAxis: { domain: [-7, 7] },
      yAxis: { domain: [-4, 4] },
      grid: true,
      data: [{ fn: ({ x }) => Number(coefficient.value) * formulas[equation.value](x),
        graphType: 'polyline', sampler: 'builtIn' }]
    });
  }
  equation.onchange = coefficient.oninput = window.onresize = draw;
  draw();
</script>`;

const waveHtml = `<label>振型 <input id="harmonic" type="range" min="1" max="6" value="2"></label>
<button id="toggle" type="button">暂停</button>
<canvas id="wave" width="540" height="185" aria-label="驻波"></canvas>
<script>
  const canvas = document.querySelector('#wave');
  const ctx = canvas.getContext('2d');
  const harmonic = document.querySelector('#harmonic');
  const toggle = document.querySelector('#toggle');
  let playing = true;
  let phase = 0;
  toggle.onclick = () => { playing = !playing; toggle.textContent = playing ? '暂停' : '继续'; };
  function draw() {
    if (playing) phase += 0.04;
    const n = Number(harmonic.value);
    const w = canvas.width;
    const y = canvas.height / 2;
    ctx.clearRect(0, 0, w, canvas.height);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.strokeStyle = '#b7c6db';
    ctx.stroke();
    ctx.beginPath();
    for (let x = 0; x <= w; x++) {
      const h = 70 * Math.sin(n * Math.PI * x / w) * Math.cos(phase);
      ctx.lineTo(x, y + h);
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2f80ed';
    ctx.stroke();
    requestAnimationFrame(draw);
  }
  draw();
</script>`;

export async function prepareHtmlTemplate(kind: HtmlTemplateKind, media?: File) {
  const assets: { path: string; blob: Blob }[] = [];
  let content: string;
  if (kind === 'function') {
    const url = new URL('motu-assets/html-templates/function-plot.js', new URL(import.meta.env.BASE_URL, document.baseURI));
    const response = await fetch(url);
    if (!response.ok) throw new Error('函数图像绘图库无法加载。');
    assets.push({ path: 'lib/function-plot.js', blob: new Blob([await response.blob()], { type: 'text/javascript' }) });
    content = functionHtml;
  } else if (kind === 'wave') {
    content = waveHtml;
  } else {
    if (!media || !media.type.startsWith(`${kind}/`)) throw new Error(`请选择${HTML_TEMPLATE_NAMES[kind]}文件。`);
    const path = 'assets/media';
    assets.push({ path, blob: media });
    content = kind === 'image'
      ? `<img src="./${path}" alt="插图">`
      : `<video src="./${path}" controls playsinline preload="metadata"></video>`;
  }
  const html = `<!doctype html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n${style}\n</head>\n<body>\n${content}\n</body>\n</html>\n`;
  const files = [{ path: 'index.html', blob: new Blob([html], { type: 'text/html' }) }, ...assets];
  return Promise.all(files.map(async ({ path, blob }): Promise<NoteFile> => ({
    id: uid('file'),
    path,
    type: blob.type,
    src: await saveMediaBlob(blob, true)
  })));
}

export function addHtmlTemplate(existing: NoteFile[], template: NoteFile[], kind: HtmlTemplateKind, folders: string[]) {
  const base = HTML_TEMPLATE_NAMES[kind];
  const occupied = new Set([...folders, ...existing.map((file) => file.path)].map((path) => path.split('/')[0]));
  let folder = base;
  for (let i = 2; occupied.has(folder); i++) folder = `${base} (${i})`;
  return [...existing, ...template.map((file) => ({ ...file, path: `${folder}/${file.path}` }))];
}
