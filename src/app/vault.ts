import { files, kv } from '../platform/kv'
import { native } from './native'

/**
 * Tijori, the iron safe. Everything in it is encrypted with a random key that
 * exists only in memory while the safe is open. The key itself is stored
 * locked by the password and, if wanted, behind Touch ID in the Mac's keychain.
 */
interface Box { iv: Uint8Array; data: ArrayBuffer }
interface Lock { v: 1; salt: Uint8Array; rounds: number; key: Box; check: Box; touch: boolean; hint?: string }

const LOCK = 'vault', ROUNDS = 700_000
const enc = new TextEncoder(), dec = new TextDecoder()
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n))
const AES = 'AES-GCM'

async function fromPassword(password: string, salt: Uint8Array, rounds: number) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, raw, { name: AES, length: 256 }, false, ['encrypt', 'decrypt'])
}
const seal = async (key: CryptoKey, bytes: BufferSource, name: string): Promise<Box> => {
  const iv = rnd(12)
  // The record's own name is mixed in, so one locked record can't be passed off as another.
  return { iv, data: await crypto.subtle.encrypt({ name: AES, iv: iv as BufferSource, additionalData: enc.encode(name) }, key, bytes) }
}
const unseal = (key: CryptoKey, b: Box, name: string) => crypto.subtle.decrypt({ name: AES, iv: b.iv as BufferSource, additionalData: enc.encode(name) }, key, b.data)
const load = (raw: BufferSource) => crypto.subtle.importKey('raw', raw, AES, false, ['encrypt', 'decrypt'])

export class Vault {
  private key: CryptoKey | null = null
  private listeners = new Set<() => void>()
  get open() { return !!this.key }
  onChange(f: () => void) { this.listeners.add(f); return () => this.listeners.delete(f) }
  private tell() { this.listeners.forEach(f => f()) }

  async made() { return !!(await kv.get<Lock>(LOCK)) }
  async hint() { return (await kv.get<Lock>(LOCK))?.hint }
  /** Whether Touch ID is set up here, and works on this Mac. */
  async touch() { return !!(await kv.get<Lock>(LOCK))?.touch && (await native.touchReady()) }

  /** Set the safe up. Returns nothing to write down: only the password opens it. */
  async create(password: string, touch: boolean, hint?: string) {
    if (await this.made()) throw new Error('The safe already exists.')
    const raw = rnd(32)
    await this.store(raw, password, touch, hint)
    this.key = await load(raw as BufferSource); raw.fill(0); this.tell()
  }
  private async store(raw: Uint8Array, password: string, touch: boolean, hint?: string) {
    const salt = rnd(16), key = await seal(await fromPassword(password, salt, ROUNDS), raw as BufferSource, LOCK)
    const check = await seal(await load(raw as BufferSource), enc.encode('open'), 'check')
    const ok = touch && (await native.keepKey(raw))
    if (!touch) await native.dropKey()
    await kv.set({ [LOCK]: { v: 1, salt, rounds: ROUNDS, key, check, touch: ok, ...(hint && { hint }) } satisfies Lock })
  }

  private async raw(password: string) {
    const l = await kv.get<Lock>(LOCK)
    if (!l) throw new Error('There is no safe yet.')
    try { return new Uint8Array(await unseal(await fromPassword(password, l.salt, l.rounds), l.key, LOCK)) } catch { throw new Error('That isn’t the password.') }
  }
  async unlock(password: string) { const raw = await this.raw(password); this.key = await load(raw as BufferSource); raw.fill(0); this.tell() }
  async unlockTouch() {
    const raw = await native.takeKey('open your private notes')
    if (!raw) throw new Error('Touch ID didn’t open it. Use your password.')
    const l = await kv.get<Lock>(LOCK), key = await load(raw as BufferSource)
    raw.fill(0)
    // A key left in the keychain by an older safe wouldn't open this one.
    try { await unseal(key, l!.check, 'check') } catch { throw new Error('Touch ID is out of date for this safe. Use your password, then turn Touch ID on again.') }
    this.key = key; this.tell()
  }
  lock() { if (!this.key) return; this.key = null; this.tell() }

  async change(old: string, next: string, hint?: string) {
    const l = await kv.get<Lock>(LOCK), raw = await this.raw(old)
    await this.store(raw, next, !!l?.touch, hint); raw.fill(0)
  }
  async setTouch(password: string, on: boolean) {
    const l = await kv.get<Lock>(LOCK), raw = await this.raw(password)
    if (on && !(await native.keepKey(raw))) throw new Error('This Mac didn’t allow it. Check Touch ID in System Settings.')
    if (!on) await native.dropKey()
    raw.fill(0); await kv.set({ [LOCK]: { ...l!, touch: on } })
  }
  /** Throw the safe away with everything in it. */
  async destroy() {
    for (const k of await kv.keys('safe:')) await kv.del([k])
    for (const k of await files.keys('safe:')) await files.del(k)
    await native.dropKey(); await kv.del([LOCK]); this.key = null; this.tell()
  }

  private get ready() { if (!this.key) throw new Error('The safe is locked.'); return this.key }
  async put(name: string, value: unknown) { await kv.set({ [`safe:${name}`]: await seal(this.ready, enc.encode(JSON.stringify(value)), name) }) }
  async get<T>(name: string): Promise<T | undefined> {
    const b = await kv.get<Box>(`safe:${name}`)
    return b && (JSON.parse(dec.decode(await unseal(this.ready, b, name))) as T)
  }
  del(name: string) { return kv.del([`safe:${name}`]) }
  async names(prefix: string) { return (await kv.keys(`safe:${prefix}`)).map(k => k.slice(5)) }

  async putFile(name: string, b: Blob) {
    const head = enc.encode(b.type.padEnd(40)), body = new Uint8Array(await b.arrayBuffer()), all = new Uint8Array(head.length + body.length)
    all.set(head); all.set(body, head.length)
    const s = await seal(this.ready, all as BufferSource, name)
    await files.put(`safe:${name}`, new Blob([s.iv as BlobPart, s.data]))
  }
  async getFile(name: string): Promise<Blob | undefined> {
    const b = await files.get(`safe:${name}`)
    if (!b) return
    const bytes = new Uint8Array(await b.arrayBuffer()), all = new Uint8Array(await unseal(this.ready, { iv: bytes.slice(0, 12), data: bytes.slice(12).buffer }, name))
    return new Blob([all.slice(40)], { type: dec.decode(all.slice(0, 40)).trim() })
  }
  delFile(name: string) { return files.del(`safe:${name}`) }
}
