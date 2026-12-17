import { Env, hashPassword, json, sha256Hex } from '../../_shared/security';

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) return json({ error: 'A tagsági adatbázis még nincs bekötve.' }, 503);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Érvénytelen kérés.' }, 400);
  }

  const rawToken = String(body.token || '').trim();
  const password = String(body.password || '');
  const passwordConfirm = String(body.passwordConfirm || '');

  if (!rawToken) return json({ error: 'Hiányzó vagy érvénytelen visszaállító link.' }, 400);
  if (password.length < 8) return json({ error: 'Az új jelszó legalább 8 karakter legyen!' }, 400);
  if (password !== passwordConfirm) return json({ error: 'A két jelszó nem egyezik!' }, 400);

  const tokenHash = await sha256Hex(rawToken);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    'SELECT member_id, expires_at, used FROM password_resets WHERE token_hash = ?'
  )
    .bind(tokenHash)
    .first<{ member_id: string; expires_at: number; used: number }>();

  if (!row || Number(row.used) === 1 || row.expires_at < now) {
    return json({ error: 'A jelszó-visszaállító link lejárt vagy már felhasználták. Kérj újat!' }, 400);
  }

  const newHash = await hashPassword(password);
  await env.DB.prepare('UPDATE members SET password_hash = ? WHERE id = ?').bind(newHash, row.member_id).run();
  await env.DB.prepare('UPDATE password_resets SET used = 1 WHERE token_hash = ?').bind(tokenHash).run();

  return json({ ok: true, message: 'Az új jelszavad elmentettük! Most már beléphetsz vele.' }, 200);
}
