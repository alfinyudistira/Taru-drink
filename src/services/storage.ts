const PREFIX = 'taru:';

function safeKey(key: string): string {
  return `${PREFIX}${key}`;
}

/* ============================================================
   STORAGE AVAILABILITY
   ============================================================ */

let cachedAvailable: boolean | null = null;

/**
 * Cek apakah localStorage benar-benar bisa dipakai.
 * Safari Private Mode / iOS lockdown → setItem bisa throw silently.
 * Cached setelah call pertama (jarang berubah).
 */
export function hasStorage(): boolean {
  if (cachedAvailable !== null) return cachedAvailable;
  if (typeof window === 'undefined') {
    cachedAvailable = false;
    return false;
  }
  try {
    const probe = `${PREFIX}__probe__`;
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    cachedAvailable = true;
  } catch {
    cachedAvailable = false;
  }
  return cachedAvailable;
}

/* ============================================================
   CORE READ / WRITE
   ============================================================ */

export interface ReadOptions<T> {
  /**
   * Validator schema — return true kalau data valid.
   * Kalau false: data corrupt → dihapus dari storage, return fallback.
   *
   * @example
   *   readStorage('box', [], { validate: (r): r is string[] => Array.isArray(r) })
   */
  validate?: (raw: unknown) => raw is T;

  /**
   * Migration dari schema lama → schema baru.
   * Dipanggil hanya jika `validate` gagal.
   * Return `undefined` → tidak bisa dimigrasi, tetap pakai fallback.
   *
   * @example
   *   migrate: (raw) => {
   *     if (Array.isArray(raw)) return raw.map(v => ({...v, basePrice: 28000}));
   *     return undefined;
   *   }
   */
  migrate?: (raw: unknown) => T | undefined;
}

export function readStorage<T>(key: string, fallback: T, opts?: ReadOptions<T>): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(safeKey(key));
    if (raw === null) return fallback;

    const parsed: unknown = JSON.parse(raw);

    if (opts?.validate) {
      if (opts.validate(parsed)) return parsed;

      // Coba migrate kalau validator gagal
      if (opts.migrate) {
        try {
          const migrated = opts.migrate(parsed);
          if (migrated !== undefined) {
            // Auto-save hasil migrasi supaya next read lebih cepat
            writeStorage(key, migrated);
            return migrated;
          }
        } catch {
          /* migrasi gagal → fallback */
        }
      }

      // Data corrupt & tidak bisa dimigrasi → hapus
      removeStorage(key);
      return fallback;
    }

    return parsed as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(safeKey(key), JSON.stringify(value));
    notify(key);
    return true;
  } catch (err) {
    // Quota exceeded → coba purge corrupt data lalu retry sekali
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      try {
        purgeCorrupt();
        window.localStorage.setItem(safeKey(key), JSON.stringify(value));
        notify(key);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export function removeStorage(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(safeKey(key));
    notify(key);
  } catch {
    /* penyimpanan diblokir */
  }
}

/** Hapus semua key TARU di localStorage. Berguna untuk "reset app". */
export function clearAllStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
    notify('*');
  } catch {
    /* penyimpanan diblokir */
  }
}

/**
 * Hapus item corrupt di namespace TARU untuk membebaskan ruang.
 * Dipanggil otomatis saat QuotaExceededError.
 */
function purgeCorrupt(): void {
  if (typeof window === 'undefined') return;
  const toRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (!k?.startsWith(PREFIX)) continue;
    try {
      JSON.parse(window.localStorage.getItem(k) ?? 'null');
    } catch {
      toRemove.push(k);
    }
  }
  toRemove.forEach((k) => window.localStorage.removeItem(k));
}

/* ============================================================
   SUBSCRIPTIONS (cross-tab & same-tab)
   ============================================================ */

type Listener = (key: string) => void;
const listeners = new Set<Listener>();

/**
 * Dipanggil setiap ada perubahan storage.
 * `key` = nama key tanpa prefix, atau `'*'` untuk "semua berubah"
 * (dari clearAllStorage atau localStorage.clear() dari tab lain).
 */
function notify(key: string): void {
  listeners.forEach((fn) => fn(key));
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    // `e.key === null` → localStorage.clear() dari tab lain
    if (e.key === null) {
      notify('*');
      return;
    }
    if (!e.key.startsWith(PREFIX)) return;
    notify(e.key.slice(PREFIX.length));
  });
}

/**
 * Subscribe ke perubahan storage (same-tab + cross-tab).
 * Return unsubscribe function.
 *
 * @example
 *   useEffect(() => subscribeStorage((key) => {
 *     if (key === 'box' || key === '*') setBox(readStorage('box', []));
 *   }), []);
 */
export function subscribeStorage(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/* ============================================================
   ID GENERATION
   ============================================================ */

const PREFIX_RE = /^[A-Z0-9_-]{1,16}$/i;

export interface GenerateIdOptions {
  /**
   * 'low' (default): 4 chars hex → ~65.000 kombinasi/hari
   * 'high': 8 chars hex → ~4.3M kombinasi/hari
   */
  entropy?: 'low' | 'high';
}

/**
 * Generate ID unik ringkas untuk order / cart key.
 * Prefix di-sanitize (hanya alfanumerik + `_-`, max 16 char, uppercase).
 *
 * @example
 *   generateId('TARU')        // "TARU-20270101-A4F2"
 *   generateId('ORD', { entropy: 'high' })  // "ORD-20270101-A4F2B8C1"
 *   generateId('foo bar')     // "FOOBAR-20270101-A4F2"
 */
export function generateId(prefix: string, opts?: GenerateIdOptions): string {
  const clean = PREFIX_RE.test(prefix)
    ? prefix.toUpperCase()
    : prefix.replace(/[^A-Z0-9_-]/gi, '').slice(0, 16).toUpperCase() || 'ID';

  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const len = opts?.entropy === 'high' ? 8 : 4;

  let rand: string;

  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    // Modern browsers (2022+) — strongest
    rand = crypto.randomUUID().replace(/-/g, '').slice(0, len).toUpperCase();
  } else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    // Fallback: 2014+ browsers — cryptographically strong
    const buf = new Uint8Array(Math.ceil(len / 2));
    crypto.getRandomValues(buf);
    rand = Array.from(buf, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, len)
      .toUpperCase();
  } else {
    // Last resort (browser sangat lama) — not cryptographically strong
    rand = Math.random().toString(36).slice(2, 2 + len).toUpperCase().padEnd(len, '0');
  }

  return `${clean}-${date}-${rand}`;
}
