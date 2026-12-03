// Emulator only: unsigned (alg "none") Firebase ID tokens, which the RTDB emulator accepts as `?auth=` so the
// bog5 rules see auth.uid. Production would use real Firebase Auth ID tokens; these are rejected there.
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
export function emuToken(uid) {
  const t = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: 'https://securetoken.google.com/demo-c-thug', aud: 'demo-c-thug', sub: uid, user_id: uid, iat: t, exp: t + 3600, auth_time: t, firebase: { sign_in_provider: 'custom', identities: {} } })}.`;
}
