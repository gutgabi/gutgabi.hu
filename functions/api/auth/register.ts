import {
  Env,
  MEMBER_COOKIE,
  MemberRow,
  createSessionToken,
  escapeHtml,
  hashPassword,
  json,
  makeSessionCookie,
  normalizeEmail,
  sendResendEmail,
  toPublicMember,
} from '../../_shared/security';

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB || !env.SESSION_SECRET) {
    return json({ error: 'A tagsági adatbázis még nincs bekötve.' }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Érvénytelen kérés.' }, 400);
  }

  const lastName = String(body.lastName || '').trim();
  const firstName = String(body.firstName || '').trim();
  const email = normalizeEmail(String(body.email || ''));
  const phone = String(body.phone || '').trim();
  const password = String(body.password || '');
  const passwordConfirm = String(body.passwordConfirm || '');
  const consent = Boolean(body.consent);

  if (!lastName || lastName.length > 80) return json({ error: 'Kérlek, add meg a vezetékneved!' }, 400);
  if (!firstName || firstName.length > 80) return json({ error: 'Kérlek, add meg a keresztneved!' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 180) {
    return json({ error: 'Kérlek, adj meg egy érvényes e-mail-címet!' }, 400);
  }
  if (phone.replace(/\D/g, '').length < 7 || phone.length > 40) {
    return json({ error: 'Kérlek, add meg a telefonszámodat (legalább 7 számjegy)!' }, 400);
  }
  if (password.length < 8) return json({ error: 'A jelszó legalább 8 karakter legyen!' }, 400);
  if (password !== passwordConfirm) return json({ error: 'A két jelszó nem egyezik!' }, 400);
  if (!consent) return json({ error: 'A regisztrációhoz el kell fogadnod az adatkezelési tájékoztatót!' }, 400);

  const existing = await env.DB.prepare('SELECT id FROM members WHERE email = ?').bind(email).first();
  if (existing) {
    return json({ error: 'Ezzel az e-mail-címmel már létezik regisztráció. Lépj be, vagy kérj új jelszót!' }, 409);
  }

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO members (id, last_name, first_name, email, phone, password_hash, video_access, access_scope, blocked, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 'all', 0, ?)`
  )
    .bind(id, lastName, firstName, email, phone, passwordHash, nowIso)
    .run();

  const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first<MemberRow>();
  if (!member) return json({ error: 'Nem sikerült létrehozni a fiókot.' }, 500);

  const origin = new URL(request.url).origin;
  const adminEmail = env.FORM_TO_EMAIL || 'veledegyutt@gutgabi.hu';
  if (!email.endsWith('@example.com')) {
    await sendResendEmail(
      env,
      adminEmail,
      `[gutgabi.hu] Új Videótár regisztráció: ${lastName} ${firstName}`,
      `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;">
        <h2>Új tag regisztrált a Videótárba</h2>
        <p><strong>Név:</strong> ${escapeHtml(lastName)} ${escapeHtml(firstName)}<br/>
        <strong>E-mail:</strong> ${escapeHtml(email)}<br/>
        <strong>Telefon:</strong> ${escapeHtml(phone)}</p>
        <p>Ha beérkezett az átutalás, 1 kattintással jóváhagyhatod az admin felületen:</p>
        <p><a href="${escapeHtml(origin)}/admin.html" style="display:inline-block;padding:10px 18px;background:#D4AF37;color:#252525;text-decoration:none;border-radius:999px;font-weight:700;">Megnyitás az Adminban →</a></p>
      </div>`
    ).catch(() => false);
  }

  const token = await createSessionToken(
    { sub: id, role: 'member', exp: Math.floor(Date.now() / 1000) + 30 * 24 * 3600 },
    env.SESSION_SECRET
  );

  return json(
    { ok: true, member: toPublicMember(member) },
    201,
    { 'Set-Cookie': makeSessionCookie(request, MEMBER_COOKIE, token, 30 * 24 * 3600) }
  );
}
