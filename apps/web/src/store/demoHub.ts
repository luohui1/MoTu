import type { NoteFile } from '../types';
import { noteFilePath, uniqueNoteFilePath } from './noteFiles';
import { saveMediaBlob, uid } from './storage';
import { isWebLinkFile, normalizeWebUrl, readWebLinkUrl, saveWebLink, WEB_LINK_TYPE } from './webLink';

export const DEFAULT_DEMO_HUB_URL = 'https://luohui1.github.io/MoTu-Demos/';

export type DemoImportMode = 'auto' | 'offline' | 'online';

export interface DemoCatalogItem {
  code: string;
  aliases?: string[];
  title: string;
  description?: string;
  tags?: string[];
  path: string;
  mode: 'offline' | 'online';
  bytes?: number;
  updatedAt?: string;
}

export interface DemoCatalog {
  version: number;
  siteTitle: string;
  description?: string;
  updatedAt?: string;
  items: DemoCatalogItem[];
}

const CACHE_PREFIX = 'motu_demo_hub_cache_v1:';

/** 规整演示库地址：支持留空用默认库、支持 github:owner/repo 简写、确保以 / 结尾 */
export function normalizeDemoHubUrl(raw?: string): string {
  const s = (raw ?? '').trim();
  if (!s) return DEFAULT_DEMO_HUB_URL;
  const gh = s.match(/^github:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/i);
  if (gh) return `https://${gh[1]}.github.io/${gh[2]}/`;
  const url = new URL(normalizeWebUrl(s));
  // 去掉误粘贴的 catalog.json 或 index.html 尾巴
  url.pathname = url.pathname.replace(/\/(catalog\.json|index\.html?)$/i, '/');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  url.search = '';
  url.hash = '';
  return url.href;
}

export function resolveDemoUrl(hubUrl: string, itemPath: string): string {
  const base = normalizeDemoHubUrl(hubUrl);
  const url = new URL(itemPath, base);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('演示地址协议无效。');
  }
  return url.href;
}

function readCachedCatalog(baseUrl: string): DemoCatalog | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + baseUrl);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DemoCatalog;
    return parsed && Array.isArray(parsed.items) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedCatalog(baseUrl: string, catalog: DemoCatalog): void {
  try {
    localStorage.setItem(CACHE_PREFIX + baseUrl, JSON.stringify(catalog));
  } catch {
    // 忽略本地存储满
  }
}

export async function fetchDemoCatalog(
  hubUrl?: string,
  forceRefresh = false
): Promise<{ catalog: DemoCatalog; baseUrl: string; fromCache: boolean }> {
  const baseUrl = normalizeDemoHubUrl(hubUrl);
  const catalogUrl = new URL('catalog.json', baseUrl);
  if (forceRefresh) catalogUrl.searchParams.set('_t', String(Date.now()));

  try {
    const res = await fetch(catalogUrl.href, { cache: forceRefresh ? 'no-store' : 'no-cache' });
    if (!res.ok) throw new Error(`演示库返回 HTTP ${res.status}，请确认地址正确且已部署 catalog.json。`);
    const data = (await res.json()) as Partial<DemoCatalog>;
    if (!data || !Array.isArray(data.items)) {
      throw new Error('catalog.json 格式不正确（缺少 items 列表）。');
    }
    const items: DemoCatalogItem[] = data.items
      .filter((it): it is DemoCatalogItem => Boolean(it && typeof it.code === 'string' && typeof it.path === 'string'))
      .map((it) => ({
        code: String(it.code).trim(),
        aliases: Array.isArray(it.aliases) ? it.aliases.map((a) => String(a).trim()).filter(Boolean) : [],
        title: String(it.title || it.code).trim(),
        description: it.description ? String(it.description).trim() : '',
        tags: Array.isArray(it.tags) ? it.tags.map((t) => String(t).trim()).filter(Boolean) : [],
        path: String(it.path).trim(),
        mode: it.mode === 'online' ? 'online' : 'offline',
        bytes: typeof it.bytes === 'number' ? it.bytes : undefined,
        updatedAt: typeof it.updatedAt === 'string' ? it.updatedAt : undefined
      }));
    const catalog: DemoCatalog = {
      version: Number(data.version) || 1,
      siteTitle: String(data.siteTitle || 'HTML 演示动画库'),
      description: data.description ? String(data.description) : undefined,
      updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
      items
    };
    writeCachedCatalog(baseUrl, catalog);
    return { catalog, baseUrl, fromCache: false };
  } catch (err) {
    const cached = readCachedCatalog(baseUrl);
    if (cached && !forceRefresh) {
      return { catalog: cached, baseUrl, fromCache: true };
    }
    throw err instanceof Error ? err : new Error('无法连接演示库，请检查网络或库地址。');
  }
}

function normCode(raw: string): string {
  return raw.trim().replace(/^#/, '').replace(/\s+/g, '').toLowerCase();
}

/** 按口令码或别名精确匹配 */
export function matchDemoByCode(items: DemoCatalogItem[], input: string): DemoCatalogItem | null {
  const q = normCode(input);
  if (!q) return null;
  const byCode = items.find((it) => normCode(it.code) === q);
  if (byCode) return byCode;
  const byAlias = items.find((it) => (it.aliases ?? []).some((a) => normCode(a) === q));
  if (byAlias) return byAlias;
  const byStem = items.find((it) => {
    const file = it.path.split('/').pop() ?? '';
    return normCode(file.replace(/\.html?$/i, '')) === q;
  });
  return byStem ?? null;
}

export function filterDemos(items: DemoCatalogItem[], query: string, tag = '全部'): DemoCatalogItem[] {
  const q = query.trim().toLowerCase();
  const exact = matchDemoByCode(items, query);
  const filtered = items.filter((it) => {
    if (tag && tag !== '全部' && !(it.tags ?? []).includes(tag)) return false;
    if (!q) return true;
    const hay = [it.code, ...(it.aliases ?? []), it.title, it.description ?? '', ...(it.tags ?? []), it.path]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
  if (!exact) return filtered;
  return [exact, ...filtered.filter((it) => it !== exact)];
}

function safeFileSegment(raw: string): string {
  return raw.replace(/[\\/\x00-\x1f:*?"<>|]/g, '_').trim().slice(0, 60) || 'demo';
}

/**
 * 将演示库条目导入为当前笔记的文件空间条目：
 *   - offline：拉取 HTML 源码离线存入 IndexedDB，断网可看可编辑
 *   - online：创建 .url 网页链接，直接加载托管地址（支持多文件与 CDN）
 */
export async function importDemoToNoteFile(opts: {
  hubUrl?: string;
  item: DemoCatalogItem;
  existingFiles: NoteFile[];
  existingFolders: string[];
  targetDirectory?: string;
  modePref?: DemoImportMode;
}): Promise<{ file: NoteFile; actualMode: 'offline' | 'online'; reused: boolean }> {
  const { hubUrl, item, existingFiles, existingFolders, targetDirectory, modePref = 'auto' } = opts;
  const actualMode: 'offline' | 'online' = modePref === 'auto' ? item.mode : modePref;
  const demoUrl = resolveDemoUrl(hubUrl ?? DEFAULT_DEMO_HUB_URL, item.path);
  const folder = targetDirectory?.trim() ? targetDirectory.trim() : '演示库';
  const baseName = safeFileSegment(`${item.code}-${item.title}`);
  const occupied = [...existingFiles, ...existingFolders.map((p) => ({ path: p }))];

  if (actualMode === 'online') {
    for (const f of existingFiles) {
      if (!isWebLinkFile(f)) continue;
      const existingUrl = await readWebLinkUrl(f);
      if (existingUrl === demoUrl) {
        return { file: f, actualMode: 'online', reused: true };
      }
    }
    const src = await saveWebLink(demoUrl);
    const path = uniqueNoteFilePath(noteFilePath(`${folder}/${baseName}.url`), occupied);
    return {
      file: { id: uid('file'), path, type: WEB_LINK_TYPE, src },
      actualMode: 'online',
      reused: false
    };
  }

  const res = await fetch(demoUrl, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`下载演示 HTML 失败（HTTP ${res.status}）。`);
  const html = await res.text();
  const src = await saveMediaBlob(new Blob([html], { type: 'text/html' }), true);
  const path = uniqueNoteFilePath(noteFilePath(`${folder}/${baseName}.html`), occupied);
  return {
    file: { id: uid('file'), path, type: 'text/html', src },
    actualMode: 'offline',
    reused: false
  };
}
