const ZIP_END = 0x06054b50;
const ZIP_ENTRY = 0x02014b50;
const ZIP_FILE = 0x04034b50;
const LIMIT = 100 * 1024 * 1024;
const INVALID = 'ZIPを読み取れません。ココフォリアから出力し直すか、ZIP内のHTML・JSONを選んでください。';

function archiveEntries(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const read16 = offset => view.getUint16(offset, true);
  const read32 = offset => view.getUint32(offset, true);
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 65535);
  while (end >= earliest && (read32(end) !== ZIP_END || end + 22 + read16(end + 20) !== bytes.length)) end--;
  if (end < earliest || read16(end + 4) || read16(end + 6)) throw new Error(INVALID);
  const directoryStart = read32(end + 16);
  const directoryEnd = directoryStart + read32(end + 12);
  if (directoryEnd > end) throw new Error(INVALID);
  const count = read16(end + 10);
  if (count === 65535) throw new Error(INVALID);
  const decoder = new TextDecoder();
  const entries = [];
  let offset = directoryStart;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > directoryEnd || read32(offset) !== ZIP_ENTRY) throw new Error(INVALID);
    const flags = read16(offset + 8);
    const method = read16(offset + 10);
    const compressedSize = read32(offset + 20);
    const size = read32(offset + 24);
    const nameLength = read16(offset + 28);
    const localOffset = read32(offset + 42);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    offset = nameEnd + read16(offset + 30) + read16(offset + 32);
    if (offset > directoryEnd) throw new Error(INVALID);
    const name = decoder.decode(bytes.subarray(nameStart, nameEnd)).split('/').at(-1);
    if (!/\.(?:html?|json)$/i.test(name)) continue;
    if (flags & 1 || ![0, 8].includes(method) || localOffset + 30 > directoryStart || read32(localOffset) !== ZIP_FILE) {
      throw new Error(INVALID);
    }
    const start = localOffset + 30 + read16(localOffset + 26) + read16(localOffset + 28);
    if (start + compressedSize > directoryStart) throw new Error(INVALID);
    entries.push({ name, size, method, compressed: bytes.subarray(start, start + compressedSize) });
  }
  return entries;
}

async function readEntry(entry) {
  if (entry.method === 0) {
    if (entry.compressed.length !== entry.size) throw new Error(INVALID);
    return new TextDecoder().decode(entry.compressed);
  }
  let stream;
  try { stream = new DecompressionStream('deflate-raw'); }
  catch { throw new Error('このブラウザではZIPを展開できません。ZIP内のHTML・JSONを選んでください。'); }
  const reader = new Blob([entry.compressed]).stream().pipeThrough(stream).getReader();
  const decoder = new TextDecoder();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > entry.size) {
      await reader.cancel();
      throw new Error(INVALID);
    }
    chunks.push(decoder.decode(value, { stream: true }));
  }
  if (size !== entry.size) throw new Error(INVALID);
  return chunks.join('') + decoder.decode();
}

export async function readCCfoliaZip(buffer, isAllLog) {
  const entries = archiveEntries(buffer);
  const json = entries.filter(entry => /\.json$/i.test(entry.name));
  const full = entries.filter(entry => isAllLog(entry.name));
  const logs = json.length ? json : full.length ? full : entries;
  if (!logs.length) throw new Error(INVALID);
  if (logs.reduce((total, entry) => total + entry.size, 0) > LIMIT) throw new Error('ZIP内のログが大きすぎます。必要なタブのログを選んでください。');
  const files = [];
  for (const entry of logs) files.push({ name: entry.name, text: await readEntry(entry) });
  return files;
}
