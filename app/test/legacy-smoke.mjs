// Smoke test that the merged rules still behave for the pre-existing paths (games, chat, bog4, dbg) on the emulator.
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000'; const ns = 'c-thug-default-rtdb';
const u = (p) => `http://${host}/${p}.json?ns=${ns}`;
const sfx = Math.random().toString(36).slice(2, 10); const gid = 'x'.repeat(32) + sfx, room = 'r'.repeat(24) + sfx; const now = Date.now();
const t = []; const chk = async (name, p, method, body, want) => {
  const r = await fetch(u(p), { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const got = r.ok ? 'allow' : 'deny'; t.push({ name, want, got, ok: got === want }); };
await chk('bog4 game create', `bog4/games/${gid}`, 'PUT', { v: 1, game: { a: 1 }, players: { a: 1 } }, 'allow');
await chk('bog4 game read', `bog4/games/${gid}`, 'GET', undefined, 'allow');
await chk('bog4 game bad version', `bog4/games/${gid}`, 'PUT', { v: 5, game: { a: 1 }, players: { a: 1 } }, 'deny');
await chk('bog4 chat post', `bog4/chat/${gid}/m1`, 'PUT', { p: 2, text: 'hi', ts: now - 1000 }, 'allow');
await chk('bog4 request post', `bog4/requests/${gid}/r1`, 'PUT', { p: 1, who: 'Wes', text: 'x', ts: now - 1000 }, 'allow');
await chk('bog4 rulings write', `bog4/rulings/${gid}/a`, 'PUT', 1, 'deny');
await chk('bog4 batches read', `bog4/batches/${gid}`, 'GET', undefined, 'allow');
await chk('games (legacy) create', `games/${gid}`, 'PUT', { v: 1, scene: 1, turn: 1, hp: 1, log: 1 }, 'allow');
await chk('chat (legacy) post', `chat/${gid}/m1`, 'PUT', { p: 1, text: 'hi', ts: now - 1000 }, 'allow');
await chk('dbg room write', `dbg/v1/rooms/${room}`, 'PUT', { a: 1 }, 'allow');
await chk('dbg room read', `dbg/v1/rooms/${room}`, 'GET', undefined, 'allow');
await chk('root read', ``, 'GET', undefined, 'deny');
await chk('anon bog5 read', `bog5`, 'GET', undefined, 'deny');
for (const x of t) console.log(x.ok ? 'PASS' : 'FAIL', x.name, x.want, x.got);
const f = t.filter(x => !x.ok).length; console.log(`legacy smoke ${t.length - f}/${t.length}`); process.exit(f ? 1 : 0);
