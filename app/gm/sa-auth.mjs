// GM-only writes with a Google service account (OAuth2 JWT bearer grant, RFC 7523), signed with node:crypto.
// P3-2 (locked Nov 11, 2026, "All recommended"): BoG V has its OWN service account, read from BOG5_SA_JSON.
// BOG4_SA_JSON (BoG IV's key) is refused, so a BoG V tool can never act with BoG IV's identity.
// The key is read from that environment variable only and is
// never printed, logged, written to disk or put in an error message. Admin tokens bypass RTDB rules, which is why
// only the GM tool on Wes's machine may hold one; players use Firebase Auth ID tokens and the bog5 rules.
// Used by the GM CLI --target live after Wes's sign-off, with allowLive and BOG5_ALLOW_LIVE=1 in that environment only.
import crypto from 'node:crypto';
export const SCOPES = ['https://www.googleapis.com/auth/firebase.database', 'https://www.googleapis.com/auth/userinfo.email'];
const b64u = b => Buffer.from(b).toString('base64url');
export const SA_ENV = 'BOG5_SA_JSON';
export function loadServiceAccount(envName = SA_ENV, env = process.env) {
  if (envName === 'BOG4_SA_JSON') throw new Error('BoG V uses its own service account (BOG5_SA_JSON), not BoG IV\u2019s');
  const raw = env[envName]; if (!raw) throw new Error(`${envName} is not set`);
  let sa; try { sa = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')); } catch { throw new Error(`${envName} is not valid service-account JSON (contents not shown)`); }
  for (const k of ['client_email', 'private_key', 'token_uri']) if (!sa[k]) throw new Error(`${envName} is missing ${k}`);
  return { email: sa.client_email, project: sa.project_id, tokenUri: sa.token_uri, key: crypto.createPrivateKey(sa.private_key), toJSON() { return { email: this.email, project: this.project, key: '[redacted]' }; }, [Symbol.for('nodejs.util.inspect.custom')]() { return `ServiceAccount<${this.email}, key redacted>`; } };
}
export function signAssertion(sa, { now = Math.floor(Date.now() / 1000), scopes = SCOPES } = {}) {
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })); const claim = b64u(JSON.stringify({ iss: sa.email, scope: scopes.join(' '), aud: sa.tokenUri, iat: now, exp: now + 3600 }));
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${claim}`), sa.key).toString('base64url'); return `${head}.${claim}.${sig}`;
}
// returns an auth provider for RtdbRest: async () => ({headers: {Authorization: Bearer}}) (header, so the token never sits in a URL), cached until 5 minutes before expiry
export function serviceAccountAuth(sa, { fetch: f = globalThis.fetch, clock = () => Date.now() } = {}) {
  let tok = null, exp = 0;
  return async () => {
    if (!tok || clock() > exp - 300e3) {
      const res = await f(sa.tokenUri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signAssertion(sa, { now: Math.floor(clock() / 1000) }) }).toString() });
      if (!res.ok) throw new Error(`service-account token exchange failed: HTTP ${res.status}`); const j = await res.json(); tok = j.access_token; exp = clock() + (j.expires_in || 3600) * 1000;
    }
    return { headers: { Authorization: 'Bearer ' + tok } };
  };
}
