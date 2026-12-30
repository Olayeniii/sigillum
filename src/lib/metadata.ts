export interface TokenMetadata { name?: string; symbol?: string }

const clean = (s: string) => s.replace(/\0+$/g, '').trim() || undefined

function readString(data: Uint8Array, offset: number): { value?: string; next: number } | null {
  if (offset + 4 > data.length) return null
  const len = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(offset, true)
  if (len > 256 || offset + 4 + len > data.length) return null
  return { value: clean(new TextDecoder().decode(data.subarray(offset + 4, offset + 4 + len))), next: offset + 4 + len }
}

/** Metaplex Token Metadata account: key(1) + update authority(32) + mint(32),
 * then borsh strings name, symbol, uri. Returns null on any malformed layout. */
export function parseMetaplexMetadata(data: Uint8Array): TokenMetadata | null {
  const name = readString(data, 65)
  if (!name) return null
  const symbol = readString(data, name.next)
  if (!symbol) return null
  return name.value || symbol.value ? { name: name.value, symbol: symbol.value } : null
}

/** Token-2022 mint with the TokenMetadata extension (type 19), or a
 * MetadataPointer extension (type 18) naming another account to read.
 * Extensions are TLV after the 82-byte mint + padding to 165 + account type. */
export function parseToken2022Mint(data: Uint8Array): { metadata?: TokenMetadata; pointer?: Uint8Array } {
  let offset = 166
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  while (offset + 4 <= data.length) {
    const type = view.getUint16(offset, true)
    const len = view.getUint16(offset + 2, true)
    const start = offset + 4
    if (type === 0 || start + len > data.length) break
    if (type === 19) {
      // update authority(32) + mint(32), then name, symbol, uri strings
      const name = readString(data, start + 64)
      const symbol = name && readString(data, name.next)
      if (name && symbol && (name.value || symbol.value)) return { metadata: { name: name.value, symbol: symbol.value } }
    }
    if (type === 18 && len >= 64) {
      // authority(32) + metadata address(32); all-zero address means none set
      const pointer = data.subarray(start + 32, start + 64)
      if (pointer.some(b => b !== 0)) return { pointer: new Uint8Array(pointer) }
    }
    offset = start + len
  }
  return {}
}

/** A standalone Token-2022 TokenMetadata account (pointed to by MetadataPointer):
 * update authority(32) + mint(32), then name, symbol, uri strings. */
export function parseTokenMetadataAccount(data: Uint8Array): TokenMetadata | null {
  const name = readString(data, 64)
  if (!name) return null
  const symbol = readString(data, name.next)
  if (!symbol) return null
  return name.value || symbol.value ? { name: name.value, symbol: symbol.value } : null
}
