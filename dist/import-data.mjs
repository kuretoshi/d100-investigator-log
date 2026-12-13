import { editionOf } from './rules.mjs';

export const normalizeCharacterName = name => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

export function findSheetCharacter(characters, sheet) {
  const matches = characters.filter(character =>
    editionOf(character) === editionOf(sheet) && normalizeCharacterName(character.name) === normalizeCharacterName(sheet.name));
  if (matches.length > 1) throw new Error('同名・同じ版の探索者が複数います。取り込み先の探索者を指定してください。');
  return matches[0];
}

export function copySheetCharacter(sheet, createId) {
  return { ...sheet, id: createId(), skills: sheet.skills.map(skill => ({ ...skill, id: createId() })) };
}

export function importId(prefix, parts) {
  const text = JSON.stringify(parts);
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(text.charCodeAt(i))) * 0x100000001b3n);
  return prefix + '-' + hash.toString(16);
}
