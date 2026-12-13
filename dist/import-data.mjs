export function importId(prefix, parts) {
  const text = JSON.stringify(parts);
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(text.charCodeAt(i))) * 0x100000001b3n);
  return prefix + '-' + hash.toString(16);
}
