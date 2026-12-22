import { grab, peek, type Peek } from '../platform/peek'
import { inExtension } from '../platform/kv'
import { native } from './native'

/** The app asks through the Mac, since a page may not read other sites itself. The extension is allowed to. */
export const lookAt = async (url: string): Promise<Peek | null> => {
  if (inExtension) return peek(url, fetch.bind(globalThis))
  const p = await native.peek(url)
  return p && { ...p, picture: p.picture && new Blob([p.picture.bytes as BlobPart], { type: p.picture.type }) }
}
/** A picture named in pasted text: from the web, or written out inside the text itself. */
export const fetchPicture = async (src: string): Promise<Blob | null> => {
  if (src.startsWith('data:')) return fetch(src).then(r => r.blob()).catch(() => null)
  if (inExtension) return grab(src, fetch.bind(globalThis))
  const p = await native.grab(src)
  return p && new Blob([p.bytes as BlobPart], { type: p.type })
}
