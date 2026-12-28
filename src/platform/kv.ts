/** Small key-value store: chrome.storage inside the extension, IndexedDB in the Mac app. */
export interface KV {
  get<T>(key: string): Promise<T | undefined>
  getMany<T>(keys: string[]): Promise<Record<string, T>>
  set(entries: Record<string, unknown>): Promise<void>
  del(keys: string[]): Promise<void>
  keys(prefix: string): Promise<string[]>
  /** Called when another tab or window changes the key. What this page has written itself is no news to it. */
  watch<T>(key: string, cb: (value: T | undefined) => void): () => void
}

export const inExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id

/** Chrome gives its hidden helper page no storage, so there the background worker fetches and carries. */
export interface KVCall { type: 'kv'; op: 'get' | 'getMany' | 'set' | 'del' | 'keys'; arg: unknown }
function carriedKV(): KV {
  const call = async (op: KVCall['op'], arg: unknown) => {
    const r = (await chrome.runtime.sendMessage({ type: 'kv', op, arg } satisfies KVCall)) as { ok: boolean; value?: unknown; error?: string }
    if (!r?.ok) throw new Error(r?.error ?? 'Storage didn’t answer.')
    return r.value
  }
  return {
    get: k => call('get', k) as never, getMany: k => call('getMany', k) as never, keys: p => call('keys', p) as never,
    set: e => call('set', e) as never, del: k => call('del', k) as never, watch: () => () => {},
  }
}

function chromeKV(): KV {
  const area = chrome.storage.local
  // This tab hears its own writes too, so remember them and skip the echo. Several may be on their way at once, and
  // taking the first of them for news would undo what has been changed since.
  const mine = new Map<string, string[]>()
  const alive = () => {
    if (!chrome.runtime?.id) throw new Error('Screen Writer was updated. Reload this page to keep writing.')
  }
  return {
    async get<T>(key: string) { alive(); return (await area.get(key))[key] as T | undefined },
    async getMany<T>(keys: string[]) { alive(); return (await area.get(keys)) as Record<string, T> },
    async set(entries) {
      alive()
      for (const [k, v] of Object.entries(entries)) mine.set(k, [...(mine.get(k) ?? []).slice(-9), signOf(v)])
      await area.set(entries)
    },
    async del(keys) { alive(); await area.remove(keys) },
    async keys(prefix) {
      alive()
      const a = area as typeof area & { getKeys?(): Promise<string[]> }
      return (a.getKeys ? await a.getKeys() : Object.keys(await area.get(null))).filter(k => k.startsWith(prefix))
    },
    watch(key, cb) {
      const f = (c: Record<string, chrome.storage.StorageChange>) => {
        if (!(key in c)) return
        const v = c[key].newValue
        if (v === undefined || !mine.get(key)?.includes(signOf(v))) cb(v as never)
      }
      area.onChanged.addListener(f)
      return () => { try { area.onChanged.removeListener(f) } catch { /* extension was reloaded */ } }
    },
  }
}

/** What tells one value from another. Chrome hands objects back with keys in a different order, so they are known by their mark where there is one. */
function signOf(v: unknown): string {
  const o = v as { mark?: unknown; stamp?: unknown } | null, m = o?.mark ?? o?.stamp
  return typeof m === 'string' ? m : JSON.stringify(v)
}

const wait = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
let opened: Promise<IDBDatabase> | null = null
const db = () => (opened ??= new Promise((ok, no) => {
  const r = indexedDB.open('screen-writer', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files') }
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
}))
const store = async (name: 'kv' | 'files') => (await db()).transaction(name, 'readonly').objectStore(name)
/**
 * Write, and come back only when it is sure to last. A single request says it
 * has worked before that: if the page goes away just then, as when a tab is
 * closed right after the last word, everything it wrote is taken back.
 */
async function write(name: 'kv' | 'files', f: (s: IDBObjectStore) => void): Promise<void> {
  const t = (await db()).transaction(name, 'readwrite')
  const done = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = () => no(t.error ?? new Error('The disk may be full.')) })
  f(t.objectStore(name)); t.commit()
  await done
}

function idbKV(): KV {
  // A page that both speaks and listens on a channel hears itself. Read back while more was being written, its own
  // news was old already, and took the pen just picked up, or the last stroke, away again.
  const me = crypto.randomUUID()
  let chan: BroadcastChannel | undefined
  const tell = (keys: string[]) => (chan ??= new BroadcastChannel('screen-writer')).postMessage({ from: me, keys })
  return {
    async get<T>(k: string) { return (await wait((await store('kv')).get(k))) as T | undefined },
    async getMany<T>(keys: string[]) {
      const s = await store('kv'), vals = await Promise.all(keys.map(k => wait(s.get(k))))
      return Object.fromEntries(keys.map((k, i) => [k, vals[i]]).filter(e => e[1] !== undefined)) as Record<string, T>
    },
    async set(entries) {
      await write('kv', s => { for (const [k, v] of Object.entries(entries)) s.put(v, k) })
      tell(Object.keys(entries))
    },
    async del(keys) {
      await write('kv', s => { for (const k of keys) s.delete(k) }); tell(keys)
    },
    async keys(prefix) { return ((await wait((await store('kv')).getAllKeys())) as string[]).filter(k => k.startsWith(prefix)) },
    watch(key, cb) {
      const c = new BroadcastChannel('screen-writer')
      c.onmessage = async e => { const { from, keys } = e.data as { from: string; keys: string[] }; if (from !== me && keys.includes(key)) cb(await this.get(key)) }
      return () => c.close()
    },
  }
}

export const kv: KV = !inExtension ? idbKV() : chrome.storage?.local ? chromeKV() : carriedKV()

/** PDFs the person opened, kept so the library can reopen them. Extension and Mac app pages only. */
export const files = {
  async get(id: string) { return (await wait((await store('files')).get(id))) as Blob | undefined },
  put: (id: string, b: Blob) => write('files', s => { s.put(b, id) }),
  del: (id: string) => write('files', s => { s.delete(id) }),
  async keys(prefix = '') { return ((await wait((await store('files')).getAllKeys())) as string[]).filter(k => k.startsWith(prefix)) },
}
