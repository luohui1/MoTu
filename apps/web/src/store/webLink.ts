import type { NoteFile } from '../types';
import { loadMediaBlob, saveMediaBlob } from './storage';

/**
 * 文件空间里的「网页链接」：一个极小的 .url 快捷方式文件，内容就是网址。
 * 复用文件空间现有的路径、备份、恢复、引用检查与附件回收逻辑，
 * 插入画布后由 HtmlCard 用沙箱 iframe 直接加载在线静态网页（如 GitHub Pages）。
 */
export const WEB_LINK_TYPE = 'text/x-motu-weblink';

export function isWebLinkFile(file: Pick<NoteFile, 'type' | 'path'>): boolean {
  return file.type === WEB_LINK_TYPE || /\.url$/i.test(file.path);
}

/** 把用户粘贴的地址规整成可加载的 https 网址；无效时抛错 */
export function normalizeWebUrl(raw: string): string {
  let s = (raw || '').trim();
  if (!s) throw new Error('请填写网页地址。');
  if (s.startsWith('//')) s = `https:${s}`;
  if (!/^[a-z][a-z\d+.-]*:/i.test(s)) {
    s = `${/^localhost(:\d+)?(\/|$)/i.test(s) ? 'http' : 'https'}://${s}`;
  }
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    throw new Error('网页地址无效，请检查后重试。');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('只支持 http / https 网页地址。');
  return url.href;
}

/** 从网址推一个默认文件名：域名 + 最后一段路径 */
export function suggestWebLinkName(url: string): string {
  try {
    const u = new URL(url);
    const last = u.pathname.split('/').filter(Boolean).pop()?.replace(/\.html?$/i, '');
    return (last ? `${u.hostname} - ${decodeURIComponent(last)}` : u.hostname).replace(/[\\/\x00-\x1f]/g, '_');
  } catch {
    return '网页';
  }
}

export async function saveWebLink(url: string): Promise<string> {
  return saveMediaBlob(new Blob([url], { type: WEB_LINK_TYPE }), true);
}

export async function readWebLinkUrl(file: NoteFile): Promise<string | null> {
  const blob = await loadMediaBlob(file.src);
  if (!blob) return null;
  try {
    return normalizeWebUrl((await blob.text()).trim().split(/\r?\n/)[0]);
  } catch {
    return null;
  }
}

/**
 * 沙箱策略：跨域站点放开常用能力以保证静态页正常运行；
 * 与墨图同源的地址（例如同一个 github.io 账号下的其他页面）不给 allow-same-origin，
 * 避免嵌入页读写墨图的账号与笔记存储。
 */
export function webLinkSandbox(url: string): string {
  const base = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads';
  try {
    if (new URL(url).origin === window.location.origin) return base;
  } catch {
    return base;
  }
  return `${base} allow-same-origin`;
}

export function describeWebUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    return `${u.host}${path}`;
  } catch {
    return url;
  }
}
