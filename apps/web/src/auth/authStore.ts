export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  avatarColor: string;
  createdAt: number;
}

interface StoredAccountRecord extends AuthUser {
  saltHex: string;
  passwordHashHex: string;
  iterations: number;
}

const ACCOUNTS_STORAGE_KEY = 'motu_accounts_v1';
const SESSION_STORAGE_KEY = 'motu_auth_session_v1';
const DEFAULT_PBKDF2_ITERATIONS = 120000;
const AVATAR_PALETTE = ['#2563EB', '#0F766E', '#7C3AED', '#D97706', '#DC2626'] as const;

/**
 * Built-in owner account metadata.
 * Credentials are stored strictly as a salted PBKDF2-HMAC-SHA256 digest.
 */
const BUILTIN_ACCOUNTS: StoredAccountRecord[] = [
  {
    id: 'usr_guo_primary',
    email: '3053763193@qq.com',
    displayName: 'Guo',
    avatarColor: '#2563EB',
    createdAt: 1735689600000,
    saltHex: '8f3a7c1d9e2b4056a1c8d3e7f0924b6d',
    passwordHashHex: '67ea459923797a52fd2020400623f8b3c8eb05fa2e7402be87ac0149210bc310',
    iterations: DEFAULT_PBKDF2_ITERATIONS
  }
];

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toPublicUser(rec: AuthUser): AuthUser {
  return {
    id: rec.id,
    email: rec.email,
    displayName: rec.displayName,
    avatarColor: rec.avatarColor,
    createdAt: rec.createdAt
  };
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const byteLen = Math.floor(clean.length / 2);
  const out = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function randomSaltHex(byteLen = 16): string {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function derivePasswordHashHex(
  password: string,
  saltHex: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('当前浏览环境不支持 WebCrypto 安全验证，请使用 HTTPS 或本地访问');
  }
  const encoded = new TextEncoder().encode(password);
  const pwdBytes = new Uint8Array(encoded.length);
  pwdBytes.set(encoded);

  const keyMaterial = await crypto.subtle.importKey('raw', pwdBytes, 'PBKDF2', false, ['deriveBits']);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

function readStoredOverrides(): Record<string, StoredAccountRecord> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredAccountRecord> | StoredAccountRecord[];
    const map: Record<string, StoredAccountRecord> = {};
    const list = Array.isArray(parsed) ? parsed : Object.values(parsed ?? {});
    for (const item of list) {
      if (item && typeof item.email === 'string' && typeof item.passwordHashHex === 'string') {
        map[normalizeEmail(item.email)] = {
          ...item,
          email: normalizeEmail(item.email)
        };
      }
    }
    return map;
  } catch {
    return {};
  }
}

function writeStoredOverrides(overrides: Record<string, StoredAccountRecord>): void {
  localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(overrides));
}

function getMergedAccounts(): Record<string, StoredAccountRecord> {
  const map: Record<string, StoredAccountRecord> = {};
  for (const builtin of BUILTIN_ACCOUNTS) {
    map[normalizeEmail(builtin.email)] = builtin;
  }
  const overrides = readStoredOverrides();
  for (const [key, rec] of Object.entries(overrides)) {
    map[key] = rec;
  }
  return map;
}

function persistSessionUser(user: AuthUser, rememberMe: boolean): void {
  const payload = JSON.stringify(toPublicUser(user));
  if (rememberMe) {
    localStorage.setItem(SESSION_STORAGE_KEY, payload);
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  } else {
    sessionStorage.setItem(SESSION_STORAGE_KEY, payload);
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
}

function pickAvatarColor(email: string): string {
  let hash = 0;
  for (let i = 0; i < email.length; i += 1) {
    hash = (hash * 31 + email.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function loadCurrentSession(): AuthUser | null {
  try {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      raw = null;
    }
    if (!raw) {
      try {
        raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      } catch {
        raw = null;
      }
    }
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<AuthUser> | null;
    if (!parsed || typeof parsed.email !== 'string') return null;

    const norm = normalizeEmail(parsed.email);
    const merged = getMergedAccounts();
    const matched = merged[norm];
    if (!matched) return null;

    return toPublicUser(matched);
  } catch {
    return null;
  }
}

export async function loginWithEmailPassword(
  email: string,
  password: string,
  rememberMe = true
): Promise<AuthUser> {
  const normEmail = normalizeEmail(email);
  if (!normEmail) {
    throw new Error('请输入邮箱账号');
  }
  if (!password) {
    throw new Error('请输入登录密码');
  }

  const accounts = getMergedAccounts();
  const record = accounts[normEmail];
  if (!record) {
    throw new Error('账号或密码不正确，请核对后重试');
  }

  const derivedHex = await derivePasswordHashHex(
    password,
    record.saltHex,
    record.iterations || DEFAULT_PBKDF2_ITERATIONS
  );

  if (!constantTimeEqualHex(derivedHex, record.passwordHashHex)) {
    throw new Error('账号或密码不正确，请核对后重试');
  }

  const user = toPublicUser(record);
  persistSessionUser(user, rememberMe);
  return user;
}

export async function registerAccount(
  email: string,
  displayName: string,
  password: string,
  rememberMe = true
): Promise<AuthUser> {
  const normEmail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
    throw new Error('请输入有效的邮箱地址');
  }
  if (password.length < 6) {
    throw new Error('密码长度至少需要 6 位字符');
  }

  const accounts = getMergedAccounts();
  if (accounts[normEmail]) {
    throw new Error('该邮箱账号已存在，请直接登录');
  }

  const cleanName = displayName.trim() || normEmail.split('@')[0] || 'MoTu User';
  const saltHex = randomSaltHex(16);
  const passwordHashHex = await derivePasswordHashHex(password, saltHex, DEFAULT_PBKDF2_ITERATIONS);

  const record: StoredAccountRecord = {
    id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    email: normEmail,
    displayName: cleanName,
    avatarColor: pickAvatarColor(normEmail),
    createdAt: Date.now(),
    saltHex,
    passwordHashHex,
    iterations: DEFAULT_PBKDF2_ITERATIONS
  };

  const overrides = readStoredOverrides();
  overrides[normEmail] = record;
  writeStoredOverrides(overrides);

  const user = toPublicUser(record);
  persistSessionUser(user, rememberMe);
  return user;
}

export async function changeAccountPassword(
  email: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const normEmail = normalizeEmail(email);
  if (!currentPassword) {
    throw new Error('请输入当前密码');
  }
  if (newPassword.length < 6) {
    throw new Error('新密码长度至少需要 6 位字符');
  }

  const accounts = getMergedAccounts();
  const record = accounts[normEmail];
  if (!record) {
    throw new Error('未找到当前账号记录');
  }

  const currentDerived = await derivePasswordHashHex(
    currentPassword,
    record.saltHex,
    record.iterations || DEFAULT_PBKDF2_ITERATIONS
  );
  if (!constantTimeEqualHex(currentDerived, record.passwordHashHex)) {
    throw new Error('当前密码验证失败，请核对后重试');
  }

  const nextSaltHex = randomSaltHex(16);
  const nextHashHex = await derivePasswordHashHex(newPassword, nextSaltHex, DEFAULT_PBKDF2_ITERATIONS);

  const overrides = readStoredOverrides();
  overrides[normEmail] = {
    ...record,
    saltHex: nextSaltHex,
    passwordHashHex: nextHashHex,
    iterations: DEFAULT_PBKDF2_ITERATIONS
  };
  writeStoredOverrides(overrides);
}

export function updateAccountDisplayName(email: string, displayName: string): AuthUser {
  const normEmail = normalizeEmail(email);
  const cleanName = displayName.trim();
  if (!cleanName) {
    throw new Error('昵称不能为空');
  }

  const accounts = getMergedAccounts();
  const existing = accounts[normEmail];
  if (!existing) {
    throw new Error('未找到当前账号记录');
  }

  const updatedRecord: StoredAccountRecord = {
    ...existing,
    displayName: cleanName
  };

  const overrides = readStoredOverrides();
  overrides[normEmail] = updatedRecord;
  writeStoredOverrides(overrides);

  const user = toPublicUser(updatedRecord);
  const hasLocalSession = Boolean(localStorage.getItem(SESSION_STORAGE_KEY));
  persistSessionUser(user, hasLocalSession);
  return user;
}

export function logoutSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
