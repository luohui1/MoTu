import {
  NoteTemplateCatalogItem,
  PaperCatalogItem,
  SampleDocCatalogItem,
  ShapeCatalogItem,
  SymbolGroup,
  TemplateCatalogItem,
  ThemeCatalogItem,
  WorkspaceData
} from '../types';
import { createSeedWorkspace } from './seed';

const DB_NAME = 'motu_web_db';
const DB_VERSION = 2;
const STORE_NAME = 'workspace';
const PDF_STORE = 'pdf_blobs';
const DB_KEY = 'current_v2';
const LS_FALLBACK_KEY = 'motu_web_v2_fallback';

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** 版本升级平滑迁移：保留用户原有笔记，并补充 3.0 内置示范结构化笔记与 PDF 学习集 */
function migrateWorkspace(ws: WorkspaceData): WorkspaceData {
  if ((ws.version ?? 2) >= 3) {
    return ws;
  }
  const seed = createSeedWorkspace();
  const existingIds = new Set(ws.notes.map((n) => n.id));
  const extraNotes = seed.notes.filter(
    (n) => (n.id === 'note_doc_lagrange' || n.id === 'note_study_calculus') && !existingIds.has(n.id)
  );
  return {
    ...ws,
    version: 3,
    notes: [...extraNotes, ...ws.notes],
    prefs: {
      ...seed.prefs,
      ...ws.prefs,
      aiVision: ws.prefs.aiVision ?? seed.prefs.aiVision
    }
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const timer = setTimeout(() => reject(new Error('IndexedDB timeout')), 1500);
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(PDF_STORE)) {
        db.createObjectStore(PDF_STORE);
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
        return migrateWorkspace(parsed);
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
      return migrateWorkspace(loaded);
    }
  } catch {
    // 回退到 localStorage
  }
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceData;
      if (parsed && Array.isArray(parsed.notes)) {
        return migrateWorkspace(parsed);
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

/** 持久化上传的本地 PDF 二进制流到 IndexedDB */
export async function savePdfBlob(key: string, data: ArrayBuffer | Uint8Array): Promise<void> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PDF_STORE, 'readwrite');
    tx.objectStore(PDF_STORE).put(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadPdfBlob(key: string): Promise<Uint8Array | null> {
  try {
    const db = await openDb();
    const res = await new Promise<ArrayBuffer | Uint8Array | undefined>((resolve, reject) => {
      const tx = db.transaction(PDF_STORE, 'readonly');
      const req = tx.objectStore(PDF_STORE).get(key);
      req.onsuccess = () => resolve(req.result as ArrayBuffer | Uint8Array | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!res) return null;
    return res instanceof Uint8Array ? res : new Uint8Array(res);
  } catch {
    return null;
  }
}

export async function deletePdfBlob(key: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PDF_STORE, 'readwrite');
      tx.objectStore(PDF_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export interface AssetCatalogs {
  themes: ThemeCatalogItem[];
  templates: TemplateCatalogItem[];
  noteTemplates: NoteTemplateCatalogItem[];
  papers: PaperCatalogItem[];
  symbols: SymbolGroup[];
  shapes: ShapeCatalogItem[];
  samples: SampleDocCatalogItem[];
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
  const [themes, templates, noteTemplates, papers, symRes, shapeRes, samples] = await Promise.all([
    fetchJson<ThemeCatalogItem[]>('./motu-assets/themes.json', []),
    fetchJson<TemplateCatalogItem[]>('./motu-assets/templates.json', []),
    fetchJson<NoteTemplateCatalogItem[]>('./motu-assets/note-templates.json', []),
    fetchJson<PaperCatalogItem[]>('./motu-assets/papers.json', []),
    fetchJson<{ groups?: SymbolGroup[] }>('./motu-assets/symbols.json', { groups: [] }),
    fetchJson<{ shapes?: ShapeCatalogItem[] }>('./motu-assets/shapes.json', { shapes: [] }),
    fetchJson<SampleDocCatalogItem[]>('./motu-assets/samples.json', [])
  ]);
  return {
    themes,
    templates,
    noteTemplates,
    papers,
    symbols: symRes.groups ?? [],
    shapes: shapeRes.shapes ?? [],
    samples
  };
}

export function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJson(filename: string, payload: unknown): void {
  downloadText(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
}
