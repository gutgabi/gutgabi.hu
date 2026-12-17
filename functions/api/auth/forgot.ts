import {
  Env,
  MemberRow,
  escapeHtml,
  json,
  normalizeEmail,
  sendResendEmail,
  sha256Hex,
} from '../../_shared/security';

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) return json({ error: 'A tagsági adatbázis még nincs bekötve.' }, 503);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Érvénytelen kérés.' }, 400);
  }

  const email = normalizeEmail(String(body.email || ''));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return json({ error: 'Kérlek, adj meg egy érvényes e-mail-címet!' }, 400);
  }

  const genericOk = {
    ok: true,
    message: 'Ha létezik fiók ezzel az e-mail-címmel, elküldtük rá a jelszó-visszaállító linket.',
  };

  const member = await env.DB.prepare('SELECT id, first_name, blocked FROM members WHERE email = ?')
    .bind(email)
    .first<Pick<MemberRow, 'id' | 'first_name' | 'blocked'>>();

  if (!member || Number(member.blocked) === 1) {
    return json(genericOk, 200);
  }

  const rawBytes = crypto.getRandomValues(new Uint8Array(24));
  const rawToken = Array.from(rawBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;

  await env.DB.prepare('INSERT INTO password_resets (token_hash, member_id, expires_at, used) VALUES (?, ?, ?, 0)')
    .bind(tokenHash, member.id, expiresAt)
    .run();

  const origin = new URL(request.url).origin;
  const resetUrl = `${origin}/videotar.html?reset=${rawToken}`;

  await sendResendEmail(
    env,
    email,
    '[gutgabi.hu] Új jelszó beállítása a Videótárhoz',
    `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;">
      <h2>Szia ${escapeHtml(member.first_name)}!</h2>
      <p>Kérésedre küldünk egy linket a Videótár jelszavad megváltoztatásához (1 óráig érvényes):</p>
      <p><a href="${escapeHtml(resetUrl)}" style="display:inline-block;padding:12px 22px;background:#D4AF37;color:#252525;text-decoration:none;border-radius:999px;font-weight:700;">Új jelszó beállítása →</a></p>
      <p style="font-size:13px;color:#475569;">Ha nem te kérted ezt a levelet, egyszerűen hagyd figyelmen kívül.</p>
    </div>`
  ).catch(() => false);

  return json(genericOk, 200);
}
