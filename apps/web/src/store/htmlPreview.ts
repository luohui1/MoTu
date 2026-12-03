import type { NoteFile } from '../types';
import { loadMediaBlob } from './storage';

const cssUrl = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;
const cssImport = /(@import\s+)(?:"([^"]*)"|'([^']*)')/gi;

export class HtmlEntryMissingError extends Error {}

function relativePath(from: string, path: string): string | null {
  if (!path || /^[a-z][a-z\d+.-]*:|^\/\/|^#/i.test(path)) return null;
  try {
    const base = new URL(from.split('/').map(encodeURIComponent).join('/'), 'https://motu.invalid/');
    const url = new URL(path, base);
    return url.origin === base.origin ? decodeURIComponent(url.pathname.slice(1)) : null;
  } catch {
    return null;
  }
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function replaceAsync(source: string, pattern: RegExp, replace: (match: RegExpMatchArray) => Promise<string>) {
  const matches = [...source.matchAll(pattern)];
  const values = await Promise.all(matches.map(replace));
  let index = 0;
  return source.replace(pattern, () => values[index++]);
}

function srcsetCandidates(value: string): [string, string][] {
  const candidates: [string, string][] = [];
  let rest = value;
  while ((rest = rest.replace(/^[,\t\n\f\r ]+/, ''))) {
    const url = rest.match(/^[^\t\n\f\r ]+/)![0];
    rest = rest.slice(url.length);
    if (url.endsWith(',')) {
      candidates.push([url.replace(/,+$/, ''), '']);
      continue;
    }
    const end = rest.indexOf(',');
    const descriptor = (end === -1 ? rest : rest.slice(0, end)).trim();
    candidates.push([url, descriptor]);
    rest = end === -1 ? '' : rest.slice(end + 1);
  }
  return candidates;
}

async function processHtml(entry: NoteFile, files: NoteFile[], dependencies?: Set<string>) {
  const html = await loadMediaBlob(entry.src);
  if (!html) {
    if (dependencies) return { srcdoc: '', missing: [] };
    throw new HtmlEntryMissingError('HTML 入口附件缺失，请到文件空间重新关联。');
  }
  const entries = new Map(files.map((file) => [file.path, file]));
  const missing = new Set<string>();
  const read = new Map<string, Promise<Blob | null>>();
  const resource = async (path: string, from: string, type?: string, stack: string[] = []): Promise<string> => {
    if (/^data:|^#/i.test(path)) return path;
    const target = relativePath(from, path);
    if (target === null || stack.includes(target)) return '';
    dependencies?.add(target);
    const stylesheet = type === 'text/css' || /\.css$/i.test(target);
    if (dependencies && !stylesheet) return '';
    const file = entries.get(target);
    if (!file) {
      missing.add(target);
      return '';
    }
    if (!read.has(target)) read.set(target, loadMediaBlob(file.src));
    const blob = await read.get(target);
    if (!blob) {
      missing.add(target);
      return '';
    }
    if (stylesheet) {
      const css = await rewriteCss(await blob.text(), target, [...stack, target]);
      return dependencies ? '' : toDataUrl(new Blob([css], { type: 'text/css' }));
    }
    return toDataUrl(type && blob.type !== type ? new Blob([blob], { type }) : blob);
  };
  const rewriteCss = async (css: string, from: string, stack: string[]) => {
    const imports = await replaceAsync(css, cssImport, async ([, prefix, a, b]) =>
      `${prefix}url("${await resource(a ?? b, from, 'text/css', stack) || 'data:text/css,'}")`);
    return replaceAsync(imports, cssUrl, async ([, a, b, c]) =>
      `url("${await resource(a ?? b ?? c, from, undefined, stack) || 'data:,'}")`);
  };

  const parser = document.implementation.createHTMLDocument();
  parser.documentElement.innerHTML = await html.text();
  parser.querySelectorAll('base, meta[http-equiv], iframe, frame, object, embed, link:not([rel~="stylesheet"])')
    .forEach((element) => element.remove());
  const elements = Array.from(parser.querySelectorAll('*'));
  await Promise.all(elements.map(async (element) => {
    const attrs = element.tagName === 'LINK' ? ['href'] : ['src', 'poster'];
    await Promise.all(attrs.map(async (attr) => {
      const value = element.getAttribute(attr);
      if (!value) return;
      const type = element.tagName === 'SCRIPT' ? 'text/javascript' : element.tagName === 'LINK' ? 'text/css' : undefined;
      const url = await resource(value, entry.path, type);
      if (url) element.setAttribute(attr, url);
      else element.removeAttribute(attr);
    }));
    const srcset = element.getAttribute('srcset');
    if (srcset !== null) {
      const candidates = await Promise.all(srcsetCandidates(srcset).map(async ([path, descriptor]) => {
        const url = await resource(path, entry.path);
        return url ? [url, descriptor].filter(Boolean).join(' ') : '';
      }));
      const rewritten = candidates.filter(Boolean).join(', ');
      if (rewritten) element.setAttribute('srcset', rewritten);
      else element.removeAttribute('srcset');
    }
    if (element.matches('a[href]:not([href^="#"]), area[href]:not([href^="#"])')) element.removeAttribute('href');
    if (element.hasAttribute('style')) {
      element.setAttribute('style', await rewriteCss(element.getAttribute('style')!, entry.path, []));
    }
    if (element.tagName === 'STYLE') element.textContent = await rewriteCss(element.textContent ?? '', entry.path, []);
  }));

  const policy = "default-src 'none'; connect-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; media-src data: blob:; font-src data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const keys = "<script>addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();parent.postMessage('motu-html-escape','*')}},true)</script>";
  parser.head.insertAdjacentHTML('afterbegin', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">${keys}`);
  return {
    srcdoc: `<!doctype html>${parser.documentElement.outerHTML}`,
    missing: [...missing].sort()
  };
}

export function buildHtmlPreview(entry: NoteFile, files: NoteFile[]) {
  return processHtml(entry, files);
}

export async function htmlFileDependencies(entry: NoteFile, files: NoteFile[]): Promise<Set<string>> {
  const dependencies = new Set<string>();
  await processHtml(entry, files, dependencies);
  return dependencies;
}
