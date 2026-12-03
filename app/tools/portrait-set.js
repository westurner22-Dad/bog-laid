// The Phase 5 representative portrait set: the four sim heroes (exact builder looks + engine gear) and eight more
// covering every class and a spread of species. Pure data + helpers; used by app/tools/portraits.mjs and portrait-lab.html.
const inv = (...xs) => xs.map(([id, slot, extra]) => ({ id, slot, ...(extra || {}) }));
export const SIM_LOOK = { p1: { hairStyle: 'bald', beard: 'long', glow: 'gold' }, p2: { hairStyle: 'long', glow: 'ember' }, p3: { hairStyle: 'swept', glow: 'violet' }, p4: { glow: 'green' } };
export const EXTRA = [
  { id: 'rep-barbarian', name: 'Korra Stonehide', pronouns: 'she/her', species: 'goliath', cls: 'barbarian', look: { skin: '#9A9EA6', hair: '#2E2018', hairStyle: 'mohawk', beard: 'none', glow: 'ember', cape: '#5A1420' }, inv: inv(['greataxe', 'main'], ['handaxe', 'ranged']) },
  { id: 'rep-bard', name: 'Aurelian Vey', pronouns: 'he/him', species: 'elf', cls: 'bard', look: { skin: '#F5D7B8', hair: '#E8C468', hairStyle: 'long', beard: 'none', glow: 'gold', cape: '#1E3A4A', eyes: '#3D7A3A' }, inv: inv(['leather_armor', 'armor'], ['rapier', 'main']) },
  { id: 'rep-druid', name: 'Bramble Fennick', pronouns: 'she/her', species: 'gnome', cls: 'druid', size: 'small', look: { skin: '#D9A57A', hair: '#B5462E', hairStyle: 'long', beard: 'none', glow: 'green', cape: '#2E4A26', eyes: '#3D7A3A' }, inv: inv(['leather_armor', 'armor'], ['quarterstaff', 'main']) },
  { id: 'rep-monk', name: 'Sefa Ironpalm', pronouns: 'she/her', species: 'human', cls: 'monk', look: { skin: '#7A4E33', hair: '#2E2018', hairStyle: 'cropped', beard: 'none', glow: 'cyan', cape: '#8E1B3A', eyes: '#7A4E33' }, inv: inv(['spear', 'main']) },
  { id: 'rep-paladin', name: 'Dame Isolde Varr', pronouns: 'she/her', species: 'human', cls: 'paladin', look: { skin: '#A9744F', hair: '#C0C8D8', hairStyle: 'long', beard: 'none', glow: 'gold', cape: '#2F4FA8', eyes: '#2A5BD7' }, inv: inv(['chain_mail', 'armor'], ['longsword', 'main'], ['shield', 'off']) },
  { id: 'rep-ranger', name: 'Thessaly Wren', pronouns: 'she/her', species: 'elf', cls: 'ranger', look: { skin: '#B98A63', hair: '#5A3A22', hairStyle: 'long', beard: 'none', glow: 'cyan', cape: '#2E4A26', eyes: '#3D7A3A', prop: 'ranged' }, inv: inv(['studded_leather_armor', 'armor'], ['scimitar', 'main'], ['longbow', 'ranged']) },
  { id: 'rep-sorcerer', name: 'Scorchy Emberclaw', pronouns: 'he/him', species: 'dragonborn', cls: 'sorcerer', speciesChoices: { ancestry: 'red' }, look: { skin: '#C2513A', hairStyle: 'bald', beard: 'none', glow: 'ember', cape: '#5A1420', eyes: '#F7C948' }, inv: inv(['dagger', 'main']) },
  { id: 'rep-warlock', name: 'Grask the Oathbound', pronouns: 'he/him', species: 'orc', cls: 'warlock', look: { skin: '#6F9A55', hair: '#2E2018', hairStyle: 'cropped', beard: 'short', glow: 'green', cape: '#4B2E6B', eyes: '#7D1D2E' }, inv: inv(['leather_armor', 'armor'], ['dagger', 'main']) },
];
// {d, ch} pairs; sim heroes need the engine (pass F + simParty from the caller to keep this file dependency-free)
export function repSet(F, simParty) {
  const sim = simParty().map(h => { const d = { ...h.draft, look: { ...(h.draft.look || {}), ...SIM_LOOK[h.pid] } }; return { pid: h.pid, d, ch: F.evaluate(d).ch }; });
  const extra = EXTRA.map(x => ({ pid: x.id, d: { id: x.id, name: x.name, pronouns: x.pronouns, species: x.species, cls: x.cls, size: x.size || null, speciesChoices: x.speciesChoices || {}, look: x.look }, ch: { name: x.name, flavor: { pronouns: x.pronouns }, inventory: x.inv } }));
  return [...sim, ...extra];
}
