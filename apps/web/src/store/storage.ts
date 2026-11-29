import {
  PaperCatalogItem,
  TemplateCatalogItem,
  ThemeCatalogItem,
  WorkspaceData
} from '../types';
import { createSeedWorkspace } from './seed';

const DB_NAME = 'motu_web_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const DB_KEY = 'current_v2';
const LS_FALLBACK_KEY = 'motu_web_v2_fallback';

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const timer = setTimeout(() => reject(new Error('IndexedDB timeout')), 1200);
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error ?? new Error('IndexedDB open failed'));
    };
  });
}

/** 同步优先加载工作空间（首帧 0ms 秒开），无本地数据时立即播撒示例书架 */
export function loadWorkspaceSync(): WorkspaceData {
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceData;
      if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.notebooks)) {
        return parsed;
      }
    }
  } catch {
    // 忽略损坏缓存
  }
  return createSeedWorkspace();
}

export async function loadWorkspace(): Promise<WorkspaceData> {
  try {
    const db = await openDb();
    const loaded = await new Promise<WorkspaceData | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(DB_KEY);
      req.onsuccess = () => resolve(req.result as WorkspaceData | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (loaded && Array.isArray(loaded.notes) && Array.isArray(loaded.notebooks)) {
      return loaded;
    }
  } catch {
    // 回退到 localStorage
  }
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceData;
      if (parsed && Array.isArray(parsed.notes)) {
        return parsed;
      }
    }
  } catch {
    // 忽略损坏缓存，重播示例数据
  }
  const seed = createSeedWorkspace();
  await saveWorkspace(seed);
  return seed;
}

export async function saveWorkspace(data: WorkspaceData): Promise<void> {
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(data));
  } catch {
    // localStorage 空间满时不阻塞 IndexedDB 写入
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(data, DB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // 已回退 localStorage
  }
}

export interface AssetCatalogs {
  themes: ThemeCatalogItem[];
  templates: TemplateCatalogItem[];
  papers: PaperCatalogItem[];
}

export async function loadAssetCatalogs(): Promise<AssetCatalogs> {
  const fetchJson = async <T>(url: string, fallback: T): Promise<T> => {
    try {
      const res = await fetch(url);
      if (!res.ok) return fallback;
      return (await res.json()) as T;
    } catch {
      return fallback;
    }
  };
  const [themes, templates, papers] = await Promise.all([
    fetchJson<ThemeCatalogItem[]>('./motu-assets/themes.json', []),
    fetchJson<TemplateCatalogItem[]>('./motu-assets/templates.json', []),
    fetchJson<PaperCatalogItem[]>('./motu-assets/papers.json', [])
  ]);
  return { themes, templates, papers };
}

export function downloadJson(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
