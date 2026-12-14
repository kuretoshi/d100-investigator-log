const ZIP_END = 0x06054b50;
const ZIP_ENTRY = 0x02014b50;
const ZIP_FILE = 0x04034b50;
function archiveEntries(buffer, invalid, include) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const read16 = offset => view.getUint16(offset, true);
  const read32 = offset => view.getUint32(offset, true);
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 65535);
  while (end >= earliest && (read32(end) !== ZIP_END || end + 22 + read16(end + 20) !== bytes.length)) end--;
  if (end < earliest || read16(end + 4) || read16(end + 6)) throw new Error(invalid);
  const directoryStart = read32(end + 16);
  const directoryEnd = directoryStart + read32(end + 12);
  if (directoryEnd > end) throw new Error(invalid);
  const count = read16(end + 10);
  if (count === 65535) throw new Error(invalid);
  const decoder = new TextDecoder();
  const entries = [];
  let offset = directoryStart;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > directoryEnd || read32(offset) !== ZIP_ENTRY) throw new Error(invalid);
    const flags = read16(offset + 8);
    const method = read16(offset + 10);
    const compressedSize = read32(offset + 20);
    const size = read32(offset + 24);
    const nameLength = read16(offset + 28);
    const localOffset = read32(offset + 42);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    offset = nameEnd + read16(offset + 30) + read16(offset + 32);
    if (offset > directoryEnd) throw new Error(invalid);
    const name = decoder.decode(bytes.subarray(nameStart, nameEnd));
    if (!include(name)) continue;
    if (flags & 1 || ![0, 8].includes(method) || localOffset + 30 > directoryStart || read32(localOffset) !== ZIP_FILE) {
      throw new Error(invalid);
    }
    const start = localOffset + 30 + read16(localOffset + 26) + read16(localOffset + 28);
    if (start + compressedSize > directoryStart) throw new Error(invalid);
    entries.push({ name, size, method, compressed: bytes.subarray(start, start + compressedSize) });
  }
  return entries;
}

async function readEntry(entry, invalid, unsupported) {
  if (entry.method === 0) {
    if (entry.compressed.length !== entry.size) throw new Error(invalid);
    return new TextDecoder().decode(entry.compressed);
  }
  let stream;
  try { stream = new DecompressionStream('deflate-raw'); }
  catch { throw new Error(unsupported); }
  const reader = new Blob([entry.compressed]).stream().pipeThrough(stream).getReader();
  const decoder = new TextDecoder();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => { throw new Error(invalid); });
    if (done) break;
    size += value.byteLength;
    if (size > entry.size) {
      await reader.cancel();
      throw new Error(invalid);
    }
    chunks.push(decoder.decode(value, { stream: true }));
  }
  if (size !== entry.size) throw new Error(invalid);
  return chunks.join('') + decoder.decode();
}

export function openTextZip(buffer, { invalid, unsupported, tooLarge, limit, include }) {
  const entries = archiveEntries(buffer, invalid, include);
  const byName = new Map(entries.map(entry => [entry.name, entry]));
  if (entries.length !== byName.size) throw new Error(invalid);
  const read = new Map();
  let expanded = 0;
  return {
    names: [...byName.keys()],
    get expandedBytes() { return expanded; },
    async text(name) {
      if (read.has(name)) return read.get(name);
      const entry = byName.get(name);
      if (!entry) throw new Error(invalid);
      if (expanded + entry.size > limit) throw new Error(tooLarge);
      expanded += entry.size;
      const result = readEntry(entry, invalid, unsupported);
      read.set(name, result);
      return result;
    },
  };
}
