import {
  Env,
  MEMBER_COOKIE,
  MemberRow,
  createSessionToken,
  json,
  makeSessionCookie,
  normalizeEmail,
  toPublicMember,
  verifyPassword,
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

  const email = normalizeEmail(String(body.email || ''));
  const password = String(body.password || '');
  if (!email || !password) {
    return json({ error: 'Kérlek, add meg az e-mail-címedet és a jelszavadat!' }, 400);
  }

  const member = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(email).first<MemberRow>();
  if (!member || !(await verifyPassword(password, member.password_hash))) {
    return json({ error: 'Hibás e-mail-cím vagy jelszó.' }, 401);
  }

  if (Number(member.blocked) === 1) {
    return json(
      { error: 'Ez a fiók jelenleg le van tiltva. Kérdés esetén írj a veledegyutt@gutgabi.hu címre!' },
      403
    );
  }

  await env.DB.prepare('UPDATE members SET last_login_at = ? WHERE id = ?')
    .bind(new Date().toISOString(), member.id)
    .run();

  const token = await createSessionToken(
    { sub: member.id, role: 'member', exp: Math.floor(Date.now() / 1000) + 30 * 24 * 3600 },
    env.SESSION_SECRET
  );

  return json(
    { ok: true, member: toPublicMember(member) },
    200,
    { 'Set-Cookie': makeSessionCookie(request, MEMBER_COOKIE, token, 30 * 24 * 3600) }
  );
}
