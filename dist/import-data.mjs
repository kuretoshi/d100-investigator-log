import { editionOf, normalizeCharacterName, validateBackup } from './rules.mjs';

export function mergeBackup(current, backup) {
  const scenarios = new Map(current.scenarios.map(scenario => [scenario.id, scenario]));
  const rolls = new Map(current.rolls.map(roll => [roll.id, roll]));
  const added = { scenarios: 0, characters: 0, rolls: 0 };
  for (const incoming of backup.scenarios) {
    const existing = scenarios.get(incoming.id);
    if (!existing) {
      scenarios.set(incoming.id, incoming);
      added.scenarios++;
      added.characters += incoming.characters.length;
      continue;
    }
    const characters = new Map(existing.characters.map(character => [character.id, character]));
    for (const character of incoming.characters) {
      const found = characters.get(character.id);
      if (found) {
        if (editionOf(found) !== editionOf(character)) throw new Error('同じ探索者IDのルールの版が異なるため、結合できません。');
        continue;
      }
      characters.set(character.id, character);
      added.characters++;
    }
    scenarios.set(existing.id, { ...existing, characters: [...characters.values()] });
  }
  for (const roll of backup.rolls) {
    const found = rolls.get(roll.id);
    if (found) {
      if (found.scenarioId !== roll.scenarioId || found.characterId !== roll.characterId || found.pushOf !== roll.pushOf) {
        throw new Error('同じロールIDの紐づけ先が異なるため、結合できません。');
      }
      continue;
    }
    rolls.set(roll.id, roll);
    added.rolls++;
  }
  if (!added.scenarios && !added.characters && !added.rolls) return { data: current, added };
  try {
    const merged = validateBackup({
      version: current.version,
      scenarios: [...scenarios.values()],
      rolls: [...rolls.values()].sort((a, b) => a.at.localeCompare(b.at)),
    });
    return { data: merged, added };
  } catch (error) {
    throw new Error('データの紐づけが競合しているか、結合後の件数が上限を超えています。', { cause: error });
  }
}

function findSheetCharacter(characters, sheet) {
  const matches = characters.filter(character =>
    editionOf(character) === editionOf(sheet) && normalizeCharacterName(character.name) === normalizeCharacterName(sheet.name));
  if (matches.length > 1) throw new Error('同名・同じ版の探索者が複数います。取り込み先の探索者を指定してください。');
  return matches[0];
}

export function findImportCharacter(scenarios, scenario, characterId, sheet) {
  const local = scenario.characters.find(character => character.id === characterId);
  if (local) return { character: local };
  const template = characterId ? scenarios.flatMap(item => item.characters).find(character => character.id === characterId) : sheet;
  if (characterId && !template) throw new Error('取り込み先の探索者を選び直してください。');
  return { character: template && findSheetCharacter(scenario.characters, template), template };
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
