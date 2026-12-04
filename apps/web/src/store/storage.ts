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
import { noteFiles, updateNoteMedia } from './noteFiles';

const DB_NAME = 'motu_web_db';
const DB_VERSION = 3;
const STORE_NAME = 'workspace';
const PDF_STORE = 'pdf_blobs';
const MEDIA_STORE = 'media_blobs';
const PENDING_MEDIA_KEY = 'pending_media_gc';
const WORKSPACE_LOCK = 'motu-workspace-session';
const DB_KEY = 'current_v2';
const LS_FALLBACK_KEY = 'motu_web_v2_fallback';
const PRIMARY_OWNER_EMAIL = '3053763193@qq.com';
const mediaUrlCache = new Map<string, string>();
const activeBackupReferences = new Set<Set<string>>();

function usesMedia(data: WorkspaceData, src: string): boolean {
  return data.notes.some((note) => noteFiles(note).some((file) => file.src === src));
}

function usesMediaInLocalWorkspaces(src: string): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== LS_FALLBACK_KEY && (!key?.startsWith('motu_ws_') || key.endsWith('_vision_key'))) continue;
      const data = JSON.parse(localStorage.getItem(key!) ?? 'null') as WorkspaceData | null;
      if (data && usesMedia(data, src)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

function normalizeAccount(accountEmail?: string): string {
  return (accountEmail ?? '').trim().toLowerCase();
}

function getDbKey(accountEmail?: string): string {
  const norm = normalizeAccount(accountEmail);
  return norm ? `ws_${norm}` : DB_KEY;
}

function getLsKey(accountEmail?: string): string {
  const norm = normalizeAccount(accountEmail);
  return norm ? `motu_ws_${norm}` : LS_FALLBACK_KEY;
}

export function readVisionApiKey(accountEmail?: string): string {
  return localStorage.getItem(`${getLsKey(accountEmail)}_vision_key`) ?? '';
}

export function writeVisionApiKey(apiKey: string, accountEmail?: string): void {
  localStorage.setItem(`${getLsKey(accountEmail)}_vision_key`, apiKey);
}

function separateVisionKey(data: WorkspaceData): { data: WorkspaceData; apiKey?: string } {
  const vision = data.prefs.aiVision as (NonNullable<WorkspaceData['prefs']['aiVision']> & { apiKey?: unknown }) | undefined;
  if (!vision || !Object.hasOwn(vision, 'apiKey')) return { data };
  const { apiKey, ...aiVision } = vision;
  return { data: { ...data, prefs: { ...data.prefs, aiVision } }, apiKey: typeof apiKey === 'string' ? apiKey : undefined };
}

function migrateStoredVision(data: WorkspaceData, accountEmail?: string) {
  const separated = separateVisionKey(data);
  try {
    if (separated.apiKey && localStorage.getItem(`${getLsKey(accountEmail)}_vision_key`) === null) {
      writeVisionApiKey(separated.apiKey, accountEmail);
    }
  } catch {
    return { ...separated, migrated: false };
  }
  return { ...separated, migrated: true };
}

function canFallbackToLegacy(accountEmail?: string): boolean {
  const norm = normalizeAccount(accountEmail);
  return !norm || norm === PRIMARY_OWNER_EMAIL;
}

export function safeSvgViewBox(vb: unknown): string {
  if (typeof vb === 'string' && vb.trim()) {
    const parts = vb.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
      return parts.join(' ');
    }
    if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
      return `0 0 ${parts[0]} ${parts[1]}`;
    }
    return vb;
  }
  if (Array.isArray(vb)) {
    const nums = vb.map(Number);
    if (nums.length === 2 && nums.every((n) => Number.isFinite(n))) {
      return `0 0 ${nums[0]} ${nums[1]}`;
    }
    if (nums.length === 4 && nums.every((n) => Number.isFinite(n))) {
      return nums.join(' ');
    }
  }
  return '0 0 120 80';
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** 版本升级平滑迁移：保留用户原有笔记，并平滑升级纯 PDF 标题 */
function migrateWorkspace(ws: WorkspaceData): WorkspaceData {
  const normalizedNotes = ws.notes.map((n) => {
    if (n.kind !== 'study') return n;
    const nextTitle =
      n.title === '微积分精讲 PDF 学习集（示例讲义）'
        ? '微积分核心定理讲义.pdf'
        : n.title === 'PDF 学习集' || n.title === 'PDF 协同学习集'
          ? '纯 PDF'
          : n.title;
    return nextTitle !== n.title ? { ...n, title: nextTitle } : n;
  });

  if ((ws.version ?? 2) >= 3) {
    return normalizedNotes.some((n, idx) => n !== ws.notes[idx])
      ? { ...ws, notes: normalizedNotes }
      : ws;
  }
  const seed = createSeedWorkspace();
  const existingIds = new Set(normalizedNotes.map((n) => n.id));
  const extraNotes = seed.notes.filter(
    (n) => (n.id === 'note_doc_lagrange' || n.id === 'note_study_calculus') && !existingIds.has(n.id)
  );
  return {
    ...ws,
    version: 3,
    notes: [...extraNotes, ...normalizedNotes],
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
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE);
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
    req.onblocked = () => {
      clearTimeout(timer);
      reject(new Error('IndexedDB upgrade blocked'));
    };
  });
}

function parseWorkspaceJson(raw: string | null): WorkspaceData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as WorkspaceData;
    if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.notebooks)) {
      return migrateWorkspace(parsed);
    }
  } catch {
    // 忽略损坏缓存
  }
  return null;
}

function loadLocalWorkspace(key: string, accountEmail?: string): ReturnType<typeof migrateStoredVision> | null {
  const data = parseWorkspaceJson(localStorage.getItem(key));
  if (!data) return null;
  const result = migrateStoredVision(data, accountEmail);
  if (result.migrated && result.data !== data) {
    try {
      localStorage.setItem(key, JSON.stringify(result.data));
    } catch {
      // 本地缓存写入失败不阻止加载。
    }
  }
  return result;
}

/** 同步优先加载工作空间（首帧 0ms 秒开），按账号隔离本地缓存并迁移历史数据 */
export function loadWorkspaceSync(accountEmail?: string): WorkspaceData {
  const scoped = loadLocalWorkspace(getLsKey(accountEmail), accountEmail);
  if (scoped) return scoped.data;

  if (canFallbackToLegacy(accountEmail)) {
    const legacy = loadLocalWorkspace(LS_FALLBACK_KEY, accountEmail);
    if (legacy) return legacy.data;
  }

  return createSeedWorkspace();
}

export async function loadWorkspace(accountEmail?: string): Promise<WorkspaceData> {
  const dbKey = getDbKey(accountEmail);
  const lsKey = getLsKey(accountEmail);

  try {
    const db = await openDb();
    const loaded = await new Promise<WorkspaceData | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(dbKey);
      req.onsuccess = () => resolve(req.result as WorkspaceData | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (loaded && Array.isArray(loaded.notes) && Array.isArray(loaded.notebooks)) {
      const sanitized = migrateStoredVision(loaded, accountEmail);
      const migrated = migrateWorkspace(sanitized.data);
      if (sanitized.migrated && sanitized.data !== loaded) await saveWorkspace(migrated, accountEmail);
      return migrated;
    }
  } catch {
    // 回退到 localStorage
  }

  const scopedLs = loadLocalWorkspace(lsKey, accountEmail);
  if (scopedLs) {
    if (scopedLs.migrated) await saveWorkspace(scopedLs.data, accountEmail);
    return scopedLs.data;
  }

  if (canFallbackToLegacy(accountEmail)) {
    try {
      const db = await openDb();
      const legacyDb = await new Promise<WorkspaceData | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(DB_KEY);
        req.onsuccess = () => resolve(req.result as WorkspaceData | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (legacyDb && Array.isArray(legacyDb.notes) && Array.isArray(legacyDb.notebooks)) {
        const sanitized = migrateStoredVision(legacyDb, accountEmail);
        const migrated = migrateWorkspace(sanitized.data);
        if (sanitized.migrated) {
          if (sanitized.data !== legacyDb) await saveWorkspaceToDb(DB_KEY, migrated);
          await saveWorkspace(migrated, accountEmail);
        }
        return migrated;
      }
    } catch {
      // 回退到历史 localStorage
    }

    const legacyLs = loadLocalWorkspace(LS_FALLBACK_KEY, accountEmail);
    if (legacyLs) {
      if (legacyLs.migrated) await saveWorkspace(legacyLs.data, accountEmail);
      return legacyLs.data;
    }
  }

  const seed = createSeedWorkspace();
  await saveWorkspace(seed, accountEmail);
  return seed;
}

export async function saveWorkspace(data: WorkspaceData, accountEmail?: string, obsoleteMedia?: string[]): Promise<void> {
  const dbKey = getDbKey(accountEmail);
  const lsKey = getLsKey(accountEmail);

  const sanitized = separateVisionKey(data).data;
  try {
    localStorage.setItem(lsKey, JSON.stringify(sanitized));
  } catch {
    // localStorage 空间满时不阻塞 IndexedDB 写入
  }
  try {
    await saveWorkspaceToDb(dbKey, sanitized, obsoleteMedia);
  } catch {
    // 已回退 localStorage
  }
}

async function saveWorkspaceToDb(dbKey: string, data: WorkspaceData, obsoleteMedia?: string[]): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const candidates = obsoleteMedia?.filter((src) => src.startsWith('idb://')) ?? [];
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const workspace = tx.objectStore(STORE_NAME);
      workspace.put(data, dbKey);
      if (candidates.length) {
        const pending = workspace.get(PENDING_MEDIA_KEY);
        pending.onsuccess = () => {
          workspace.put([...new Set([...((pending.result as string[] | undefined) ?? []), ...candidates])], PENDING_MEDIA_KEY);
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function collectObsoleteMedia(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, MEDIA_STORE], 'readwrite');
      const workspace = tx.objectStore(STORE_NAME);
      const pending = workspace.get(PENDING_MEDIA_KEY);
      pending.onsuccess = () => {
        const queued = new Set<string>(pending.result ?? []);
        const candidates = new Set(queued);
        if (!candidates.size) return;
        const request = workspace.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor) {
            try {
              if (cursor.key !== PENDING_MEDIA_KEY) {
                for (const src of candidates) {
                  if (usesMedia(cursor.value as WorkspaceData, src)) candidates.delete(src);
                }
              }
              if (candidates.size) cursor.continue();
            } catch {
              // 无法验证引用时保留附件。
            }
            return;
          }
          for (const src of candidates) {
            if (!usesMediaInLocalWorkspaces(src) && ![...activeBackupReferences].some((refs) => refs.has(src))) {
              tx.objectStore(MEDIA_STORE).delete(src.slice('idb://'.length));
              queued.delete(src);
            }
          }
          workspace.put([...queued], PENDING_MEDIA_KEY);
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function prepareWorkspaceSession(): Promise<void> {
  const locks = navigator.locks;
  if (!locks) return;
  await locks.request(WORKSPACE_LOCK, { ifAvailable: true }, (lock) =>
    lock ? collectObsoleteMedia() : undefined
  ).catch(() => undefined);
  await new Promise<void>((ready) => {
    void locks.request(WORKSPACE_LOCK, { mode: 'shared' }, () => {
      ready();
      // 页面关闭时由浏览器释放锁。
      return new Promise<void>(() => {});
    }).catch(() => ready());
  });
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

export async function exportWorkspaceBackup(data: WorkspaceData): Promise<number> {
  const notes = data.notes.map((note) => ({ ...note, files: noteFiles(note) }));
  const references = new Set(notes.flatMap(({ files }) => files.map(({ src }) => src)));
  activeBackupReferences.add(references);
  try {
    return await downloadWorkspaceBackup({ ...data, notes });
  } finally {
    activeBackupReferences.delete(references);
  }
}

async function downloadWorkspaceBackup(data: WorkspaceData & { notes: (WorkspaceData['notes'][number] & { files: ReturnType<typeof noteFiles> })[] }): Promise<number> {
  const keys = new Set(data.notes.flatMap((note) => note.studyDoc?.pdfBlobKey ? [note.studyDoc.pdfBlobKey] : []));
  const pdfAttachments: Record<string, string> = Object.create(null);
  let missing = 0;
  for (const key of keys) {
    const bytes = await loadPdfBlob(key);
    if (!bytes) {
      missing++;
      continue;
    }
    pdfAttachments[key] = encodeBytes(bytes);
  }
  const { notes } = data;
  const mediaAttachments: Record<string, { type: string; data: string } | null> = Object.create(null);
  for (const { files } of notes) {
    for (const { src } of files) {
      if (Object.hasOwn(mediaAttachments, src)) continue;
      const blob = await loadMediaBlob(src);
      if (!blob) missing++;
      mediaAttachments[src] = blob ? { type: blob.type, data: encodeBytes(new Uint8Array(await blob.arrayBuffer())) } : null;
    }
  }
  downloadJson(`motu-backup-${new Date().toISOString().slice(0, 10)}.json`, {
    ...separateVisionKey(data).data,
    notes,
    pdfAttachments,
    fileSpace: { version: 1, attachments: mediaAttachments }
  });
  return missing;
}

function encodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export async function restoreWorkspaceBackup(text: string): Promise<WorkspaceData> {
  const backup = JSON.parse(text) as (WorkspaceData & {
    pdfAttachments?: Record<string, string>;
    fileSpace?: { version: number; attachments: Record<string, { type: string; data: string } | null> };
  }) | null;
  if (!backup || !Array.isArray(backup.notes) || !Array.isArray(backup.notebooks) ||
      !Array.isArray(backup.folders) || !Array.isArray(backup.tags) || !backup.prefs || typeof backup.prefs !== 'object') {
    throw new Error('备份格式无效');
  }
  const { pdfAttachments = {}, fileSpace, ...raw } = backup;
  const data = migrateWorkspace(separateVisionKey(raw).data);
  if (!pdfAttachments || typeof pdfAttachments !== 'object' || Array.isArray(pdfAttachments)) {
    throw new Error('备份中的 PDF 附件格式无效');
  }
  if (fileSpace !== undefined && (
    !fileSpace || fileSpace.version !== 1 || !fileSpace.attachments ||
    typeof fileSpace.attachments !== 'object' || Array.isArray(fileSpace.attachments)
  )) throw new Error('备份中的文件空间格式无效');
  const mediaKeys = new Map<string, string>();
  if (fileSpace) {
    for (const note of data.notes) {
      for (const file of noteFiles(note)) {
        if (mediaKeys.has(file.src)) continue;
        const value = Object.hasOwn(fileSpace.attachments, file.src) ? fileSpace.attachments[file.src] : null;
        if (value === null) {
          mediaKeys.set(file.src, `idb://${uid('missing')}`);
          continue;
        }
        if (!value || typeof value.type !== 'string' || typeof value.data !== 'string') {
          throw new Error('备份中的附件格式无效');
        }
        const bytes = Uint8Array.from(atob(value.data), (ch) => ch.charCodeAt(0));
        mediaKeys.set(file.src, await saveMediaBlob(new Blob([bytes], { type: value.type }), true));
      }
    }
  }
  const restoredKeys = new Map<string, string>();
  for (const note of data.notes) {
    const key = note.studyDoc?.pdfBlobKey;
    if (!key || restoredKeys.has(key) || !Object.hasOwn(pdfAttachments, key)) continue;
    const encoded = pdfAttachments[key];
    if (typeof encoded !== 'string' || !encoded) throw new Error('备份中的 PDF 附件格式无效');
    const bytes = Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
    const newKey = uid('pdf');
    await savePdfBlob(newKey, bytes);
    restoredKeys.set(key, newKey);
  }
  return {
    ...data,
    notes: data.notes.map((note) => {
      const studyDoc = note.studyDoc;
      const restoredKey = studyDoc?.pdfBlobKey && restoredKeys.get(studyDoc.pdfBlobKey);
      const files = noteFiles(note);
      const restored = mediaKeys.size ? updateNoteMedia(note, (src) => mediaKeys.get(src) ?? src) : note;
      return {
        ...restored,
        files: files.length ? files.map((file) => ({ ...file, src: mediaKeys.get(file.src) ?? file.src })) : undefined,
        studyDoc: studyDoc && restoredKey ? { ...studyDoc, pdfBlobKey: restoredKey } : studyDoc
      };
    })
  };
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

/** 持久化本地上传的图片、视频或现场录音 Blob 到 IndexedDB */
export async function saveMediaBlob(blob: Blob, requirePersistence = false): Promise<string> {
  const key = uid('media');
  const uri = `idb://${key}`;
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        tx.objectStore(MEDIA_STORE).put(blob, key);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch (error) {
    if (requirePersistence) throw error;
    // 若无 IndexedDB，仍可在本会话使用 objUrl
    mediaUrlCache.set(uri, URL.createObjectURL(blob));
  }
  return uri;
}

/** 解析 idb:// 媒体键为可直接渲染播放的 ObjectURL */
export async function loadMediaBlob(src: string): Promise<Blob | null> {
  if (!src.startsWith('idb://')) return null;
  const key = src.slice('idb://'.length);
  try {
    const db = await openDb();
    const res = await new Promise<Blob | ArrayBuffer | Uint8Array | undefined>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_STORE).get(key);
      req.onsuccess = () => resolve(req.result as Blob | ArrayBuffer | Uint8Array | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!res) return null;
    return (
      res instanceof Blob
        ? res
        : res instanceof Uint8Array
          ? new Blob([res.slice()])
          : new Blob([res]));
  } catch {
    return null;
  }
}

export async function resolveMediaSrc(src: string): Promise<string> {
  if (!src || !src.startsWith('idb://')) return src;
  const cached = mediaUrlCache.get(src);
  if (cached) return cached;
  const blob = await loadMediaBlob(src);
  if (blob) {
    const existing = mediaUrlCache.get(src);
    if (existing) return existing;
    const url = URL.createObjectURL(blob);
    mediaUrlCache.set(src, url);
    return url;
  }
  return '';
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
    fetchJson<{ shapes?: Array<Record<string, unknown>> }>('./motu-assets/shapes.json', { shapes: [] }),
    fetchJson<SampleDocCatalogItem[]>('./motu-assets/samples.json', [])
  ]);

  const normalizedShapes: ShapeCatalogItem[] = (shapeRes.shapes ?? []).map((raw) => {
    const defSize = raw.defaultSize;
    const defaultObj = Array.isArray(defSize)
      ? { w: Number(defSize[0]) || 120, h: Number(defSize[1]) || 80 }
      : (defSize as { w: number; h: number } | undefined);
    return {
      id: String(raw.id ?? ''),
      name: String(raw.name ?? ''),
      category: String(raw.category ?? 'basic'),
      viewBox: safeSvgViewBox(raw.viewBox),
      defaultSize: defaultObj,
      paths: Array.isArray(raw.paths) ? (raw.paths as ShapeCatalogItem['paths']) : []
    };
  });

  return {
    themes,
    templates,
    noteTemplates,
    papers,
    symbols: symRes.groups ?? [],
    shapes: normalizedShapes,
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
