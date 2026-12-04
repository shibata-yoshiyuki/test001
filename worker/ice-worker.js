// ================================================================================================
// worker/ice-worker.js — 通信の中継（Cloudflare TURN）の合言葉を配る小さなサーバー（Cloudflare Workers）
// The TURN key must never be in the game page (anyone could read it and use your relay). This Worker keeps the key
// as a secret, asks Cloudflare for pass words that last 6 hours, and hands only those to the game (GET /ice).
//
// Secrets to set in the Worker (Settings → Variables and Secrets, type "Secret"):
//   TURN_KEY_ID         the TURN key's ID          (Cloudflare dashboard → Realtime → TURN Server → the key)
//   TURN_KEY_API_TOKEN  the TURN key's API token   (shown once, when the key is created)
// ================================================================================================
const ALLOWED = ['https://shibata-yoshiyuki.github.io'];   // pages allowed to ask (plus http://localhost:… for testing)
const TTL = 6 * 3600;                                       // how long the pass words work (seconds; at most 48 hours)
let cache = null, cacheUntil = 0;                           // share one set for an hour (fewer calls to Cloudflare)

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    // other web pages may not use it (opening the URL directly, with no Origin, is fine: that is how you check it works)
    const ok = !origin || ALLOWED.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    const cors = { 'Access-Control-Allow-Origin': ok ? origin : ALLOWED[0], 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Vary': 'Origin' };
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (new URL(req.url).pathname !== '/ice') return json({ error: 'not found' }, 404);
    if (!ok) return json({ error: 'forbidden' }, 403);
    if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return json({ error: 'TURN_KEY_ID / TURN_KEY_API_TOKEN are not set' }, 500);
    const now = Date.now();
    if (!cache || now > cacheUntil) {
      const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.TURN_KEY_ID + '/credentials/generate-ice-servers', {
        method: 'POST', headers: { Authorization: 'Bearer ' + env.TURN_KEY_API_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: TTL }),
      });
      if (!r.ok) return json({ error: 'cloudflare ' + r.status }, 502);
      const j = await r.json();
      // browsers give up on port 53, so leave those addresses out (the others are enough)
      const iceServers = (j.iceServers || []).map(s => ({ ...s, urls: [].concat(s.urls).filter(u => !/:53(\?|$)/.test(u)) })).filter(s => s.urls.length);
      cache = { iceServers }; cacheUntil = now + 3600 * 1000;
    }
    return json(cache);
  },
};
