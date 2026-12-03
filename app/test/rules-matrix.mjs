// One security matrix for the bog_laid/ rules, run against (a) the local dev server's evaluator and (b) the real
// Firebase Realtime Database emulator. client(who) → RtdbRest as 'admin' | a uid | null (signed out).
export async function runMatrix(client, { log = () => {} } = {}) {
  const results = []; const A = client('admin'); const t0 = Date.now();
  const scene = (cutoffMs, status = 'open') => ({ n: 1, status, cutoffMs, commit: 'x', json: '{}' });
  const exp = async (name, want, fn) => { let got; try { await fn(); got = 'allow'; } catch (e) { if (e.status === 401 || e.status === 403 || /Permission denied/i.test(e.message)) got = 'deny'; else throw e; }
    results.push({ name, want, got, ok: want === got }); log(`${want === got ? 'ok  ' : 'FAIL'} ${want.padEnd(5)} ${name}${want === got ? '' : ` (got ${got})`}`); };
  // GM tool (service-account / admin) sets up the campaign
  await A.set('', null); await A.set(['members', 'p1'], { pid: 'p1', role: 'player' }); await A.set(['members', 'p2'], { pid: 'p2', role: 'player' });
  // P3-4: Google sign-in. members/{uid} → {pid}; Google uids map to seats, dev/emulator test uids equal their pid
  await A.set(['members', 'g-wes-google-uid'], { pid: 'p1', role: 'player' });
  await A.set('campaign', { adventureStarted: false, currentNight: 1, host: 'p1', players: { p1: { name: 'Wes' }, p2: { name: 'Player 2' } } });
  await A.set(['nights', '1', 'scene'], scene(t0 + 3600e3));
  const p1 = client('p1'), p2 = client('p2'), p9 = client('p9'), anon = client(null);
  const hero = (owner, id = 'h1') => ({ id, owner, savedAt: 1, json: '{"name":"x"}' });
  await exp('member reads campaign', 'allow', () => p1.get('campaign'));
  await exp('non-member reads campaign', 'deny', () => p9.get('campaign'));
  await exp('signed-out reads campaign', 'deny', () => anon.get('campaign'));
  await exp('member reads the whole bog5 root', 'deny', () => p1.get(''));
  await exp('player creates own hero (before adventure)', 'allow', () => p1.set(['heroes', 'h1'], hero('p1')));
  await exp('player overwrites another player\u2019s hero', 'deny', () => p2.set(['heroes', 'h1'], hero('p2')));
  await exp('player writes a hero owned by someone else', 'deny', () => p2.set(['heroes', 'h2'], hero('p1', 'h2')));
  await exp('hero id must match its key', 'deny', () => p1.set(['heroes', 'h3'], hero('p1', 'other')));
  await exp('non-member creates a hero', 'deny', () => p9.set(['heroes', 'h9'], hero('p9', 'h9')));
  await exp('member reads heroes', 'allow', () => p2.get('heroes'));
  await exp('player writes own draft', 'allow', () => p1.set(['drafts', 'p1'], { json: '{}' }));
  await exp('player reads another\u2019s draft', 'deny', () => p2.get(['drafts', 'p1']));
  await exp('player writes own action before cutoff', 'allow', () => p1.set(['nights', '1', 'actions', 'p1'], { at: 1, json: '{"kind":"move"}' }));
  await exp('player writes another player\u2019s action', 'deny', () => p1.set(['nights', '1', 'actions', 'p2'], { at: 1, json: '{}' }));
  // Phase 5 note 3: party seats see each other's move and party line while the night is open (closed/resolved: owner only)
  await exp('party seat reads a teammate\u2019s action while the night is open', 'allow', () => p2.get(['nights', '1', 'actions', 'p1']));
  await exp('non-member reads a seat\u2019s action while the night is open', 'deny', () => p9.get(['nights', '1', 'actions', 'p1']));
  await exp('signed-out reads a seat\u2019s action', 'deny', () => anon.get(['nights', '1', 'actions', 'p1']));
  await exp('member reads all actions at once', 'deny', () => p2.get(['nights', '1', 'actions']));
  await exp('player reads own action', 'allow', () => p1.get(['nights', '1', 'actions', 'p1']));
  await exp('player sets own lock', 'allow', () => p1.set(['nights', '1', 'locks', 'p1'], { state: 'locked', at: 1 }));
  await exp('lock with a bad state', 'deny', () => p1.set(['nights', '1', 'locks', 'p1'], { state: 'resolved', at: 1 }));
  await exp('everyone reads locks', 'allow', () => p2.get(['nights', '1', 'locks']));
  await exp('player writes the night result', 'deny', () => p1.set(['nights', '1', 'result'], { json: '{}' }));
  await exp('player edits the scene (e.g. cutoff)', 'deny', () => p1.set(['nights', '1', 'scene', 'cutoffMs'], t0 + 9e9));
  await exp('player writes game state', 'deny', () => p1.set('game', { json: '{}' }));
  await exp('player flips adventureStarted', 'deny', () => p1.set(['campaign', 'adventureStarted'], false));
  await exp('player promotes self to GM', 'deny', () => p1.set(['members', 'p1', 'role'], 'gm'));
  await exp('player sets own stance', 'allow', () => p1.set(['stances', 'p1'], 'support'));
  await exp('player sets an unknown stance', 'deny', () => p1.set(['stances', 'p1'], 'yolo'));
  await exp('player sets another\u2019s stance', 'deny', () => p1.set(['stances', 'p2'], 'aggressive'));
  // Google uid mapped to seat p1 acts as p1, and only as p1
  const gw = client('g-wes-google-uid'); const gx = client('g-stranger-google-uid');
  await exp('Google-signed-in seat writes its own action', 'allow', () => gw.set(['nights', '1', 'actions', 'p1'], { at: 4, json: '{"kind":"free"}' }));
  await exp('Google-signed-in seat writes another seat’s action', 'deny', () => gw.set(['nights', '1', 'actions', 'p2'], { at: 4, json: '{}' }));
  await exp('Google-signed-in seat reads campaign', 'allow', () => gw.get('campaign'));
  await exp('unlinked Google account reads campaign', 'deny', () => gx.get('campaign'));
  await exp('unlinked Google account links itself to a seat', 'deny', () => gx.set(['members', 'g-stranger-google-uid'], { pid: 'p2', role: 'player' }));
  await exp('signed-in seat reads own member record', 'allow', () => gw.get(['members', 'g-wes-google-uid']));
  // Phase 4 issue log: file as yourself; triage is GM-only; only the host seat decides, once, when options are up
  const issue = (by, id = 'i1', extra = {}) => ({ id, by, cat: 'rules', text: 'Sneak attack did not apply', status: 'filed', at: 1, ...extra });
  await exp('player files an issue as themselves', 'allow', () => p2.set(['issues', 'i1'], issue('p2')));
  await exp('player files an issue as someone else', 'deny', () => p2.set(['issues', 'i2'], issue('p1', 'i2')));
  await exp('player files an issue with a bad category', 'deny', () => p2.set(['issues', 'i3'], issue('p2', 'i3', { cat: 'vibes' })));
  await exp('player files an issue pre-triaged with options', 'deny', () => p2.set(['issues', 'i4'], issue('p2', 'i4', { options: { A: 'x' } })));
  await exp('player edits a filed issue', 'deny', () => p2.set(['issues', 'i1', 'text'], 'edited'));
  await exp('player sets an issue status', 'deny', () => p2.set(['issues', 'i1', 'status'], 'built'));
  await exp('member reads the issue log', 'allow', () => p1.get('issues'));
  await exp('non-member files an issue', 'deny', () => p9.set(['issues', 'i9'], issue('p9', 'i9')));
  await exp('host decides before options are up', 'deny', () => p1.set(['issues', 'i1', 'decision'], { pick: 'A', by: 'p1', at: 5 }));
  await exp('GM tool adds options (triage)', 'allow', () => A.update(['issues', 'i1'], { status: 'options', options: '[{"key":"A"}]' }));
  await exp('non-host player decides', 'deny', () => p2.set(['issues', 'i1', 'decision'], { pick: 'A', by: 'p1', at: 5 }));
  await exp('host decides with a bad pick', 'deny', () => p1.set(['issues', 'i1', 'decision'], { pick: 'Z', by: 'p1', at: 5 }));
  await exp('host (Google seat) picks an option', 'allow', () => gw.set(['issues', 'i1', 'decision'], { pick: 'B', by: 'p1', at: 5, note: 'B, but keep it small' }));
  await exp('host changes the decision afterwards', 'deny', () => p1.set(['issues', 'i1', 'decision'], { pick: 'C', by: 'p1', at: 6 }));
  await exp('player marks an issue built', 'deny', () => p1.set(['issues', 'i1', 'status'], 'built'));
  // Phase 5 Ask the GM: ask as yourself; answers are GM-tool only and words only
  const askq = (by, id = 'q1', extra = {}) => ({ id, by, night: 1, text: 'Can I hear the river from camp?', status: 'asked', at: 1, ...extra });
  await exp('player asks the GM as themselves', 'allow', () => p2.set(['asks', 'q1'], askq('p2')));
  await exp('player asks as someone else', 'deny', () => p2.set(['asks', 'q2'], askq('p1', 'q2')));
  await exp('player asks with an answer already filled in', 'deny', () => p2.set(['asks', 'q3'], askq('p2', 'q3', { answer: { text: 'yes', at: 1 } })));
  await exp('player answers a question', 'deny', () => p1.set(['asks', 'q1', 'answer'], { text: 'yes', at: 2 }));
  await exp('player edits a question after asking', 'deny', () => p2.set(['asks', 'q1', 'text'], 'edited'));
  await exp('non-member asks', 'deny', () => p9.set(['asks', 'q9'], askq('p9', 'q9')));
  await exp('member reads the questions', 'allow', () => p1.get('asks'));
  await exp('GM tool answers', 'allow', () => A.update(['asks', 'q1'], { answer: { text: 'Loudly.', at: 3 }, status: 'answered' }));
  // Reforge lock: the GM opens Night 1 → adventureStarted
  await A.set(['campaign', 'adventureStarted'], true);
  await exp('player edits own hero after the adventure started', 'deny', () => p1.set(['heroes', 'h1'], hero('p1')));
  await exp('player deletes own hero after the adventure started', 'deny', () => p1.remove(['heroes', 'h1']));
  await exp('GM tool writes the result', 'allow', () => A.set(['nights', '1', 'result'], { n: 1, json: '{}' }));
  // cutoff
  await A.set(['nights', '1', 'scene', 'cutoffMs'], Date.now() - 1000);
  await exp('player writes action after 9 PM cutoff', 'deny', () => p1.set(['nights', '1', 'actions', 'p1'], { at: 2, json: '{}' }));
  await exp('player changes lock after cutoff', 'deny', () => p1.set(['nights', '1', 'locks', 'p1'], { state: 'thinking', at: 2 }));
  await A.set(['nights', '1', 'scene'], scene(Date.now() + 3600e3, 'closed'));
  await exp('player writes action while GM is resolving (closed)', 'deny', () => p1.set(['nights', '1', 'actions', 'p1'], { at: 3, json: '{}' }));
  await exp('player reads another player\u2019s action once the night is closed', 'deny', () => p2.get(['nights', '1', 'actions', 'p1']));
  await exp('player reads own action once the night is closed', 'allow', () => p1.get(['nights', '1', 'actions', 'p1']));
  await A.set(['members', 'p5'], { pid: 'p5', role: 'player' }); await A.set(['nights', '1', 'scene'], scene(Date.now() + 3600e3, 'open'));
  await exp('member without a seat in the campaign reads a seat\u2019s action', 'deny', () => client('p5').get(['nights', '1', 'actions', 'p1']));
  return results;
}
