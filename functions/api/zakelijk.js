// Business quote requests from /zakelijk.
// POST /api/zakelijk  JSON {company, name, email, phone?, city, type, volume?, interest?, message?}  -> saves a lead
// GET  /api/zakelijk?key=KEY  -> { leads: [...] }  (same EXPORT_KEY as the other private pages)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function ensure(DB) {
  await DB.prepare(
    'CREATE TABLE IF NOT EXISTS b2b_leads (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, company TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, city TEXT, type TEXT, volume TEXT, interest TEXT, message TEXT)'
  ).run();
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, error: 'not_configured' }, 503);
  let d = {};
  try {
    const type = request.headers.get('content-type') || '';
    d = type.includes('application/json') ? await request.json() : Object.fromEntries(await request.formData());
  } catch (e) { return json({ ok: false, error: 'bad_request' }, 400); }
  if (d['bot-field']) return json({ ok: true }); // honeypot
  const t = (v, n) => String(v || '').trim().slice(0, n);
  const lead = {
    company: t(d.company, 120), name: t(d.name, 80), email: t(d.email, 254).toLowerCase(), phone: t(d.phone, 30),
    city: t(d.city, 60), type: t(d.type, 60), volume: t(d.volume, 40), interest: t(d.interest, 40), message: t(d.message, 1000),
  };
  if (!lead.company || !lead.name || !lead.city || !lead.type) return json({ ok: false, error: 'missing' }, 400);
  if (!EMAIL_RE.test(lead.email)) return json({ ok: false, error: 'invalid_email' }, 400);
  await ensure(env.DB);
  await env.DB.prepare(
    'INSERT INTO b2b_leads (created_at, company, name, email, phone, city, type, volume, interest, message) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)'
  ).bind(new Date().toISOString(), lead.company, lead.name, lead.email, lead.phone, lead.city, lead.type, lead.volume, lead.interest, lead.message).run();
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  const key = new URL(request.url).searchParams.get('key') || request.headers.get('x-key') || '';
  if (!env.EXPORT_KEY || key !== env.EXPORT_KEY) return json({ ok: false, error: 'key' }, 401);
  if (!env.DB) return json({ ok: false, error: 'not_configured' }, 503);
  await ensure(env.DB);
  const { results } = await env.DB.prepare('SELECT * FROM b2b_leads ORDER BY id DESC LIMIT 1000').all();
  return json({ ok: true, leads: results });
}
