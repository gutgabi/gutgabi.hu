import {
  Env,
  MemberRow,
  addDays,
  escapeHtml,
  hashPassword,
  isAuthenticatedAdmin,
  json,
  normalizeEmail,
  sendResendEmail,
  toPublicMember,
  todayBudapest,
} from '../../_shared/security';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  if (!(await isAuthenticatedAdmin(request, env))) {
    return json({ error: 'Admin bejelentkezés szükséges.' }, 401);
  }
  if (!env.DB) return json({ error: 'Az adatbázis még nincs bekötve.' }, 503);

  const res = await env.DB.prepare(
    'SELECT * FROM members ORDER BY video_access ASC, created_at DESC'
  )
    .bind()
    .all<MemberRow>();

  return json({ ok: true, members: (res.results || []).map(toPublicMember) }, 200);
}

async function notifyActivated(request: Request, env: Env, m: MemberRow, accessUntil: string | null) {
  if (m.email.endsWith('@example.com')) return;
  const origin = new URL(request.url).origin;
  const expiryText = accessUntil ? `Érvényes eddig: <strong>${escapeHtml(accessUntil)}</strong>.` : '<strong>Korlátlan hozzáférés</strong>.';
  await sendResendEmail(
    env,
    m.email,
    '[gutgabi.hu] Videótár-hozzáférésed aktiválva!',
    `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;">
      <h2>Szia ${escapeHtml(m.first_name)}!</h2>
      <p>Örömmel értesítünk, hogy a <strong>Gut Gabi Videótár</strong> hozzáférésedet aktiváltuk!</p>
      <p>${expiryText}</p>
      <p><a href="${escapeHtml(origin)}/videotar.html" style="display:inline-block;padding:12px 22px;background:#D4AF37;color:#252525;text-decoration:none;border-radius:999px;font-weight:700;">Belépés a Videótárba →</a></p>
      <p style="font-size:13px;color:#475569;">Szeretettel,<br/>Gut Gabi Coaching</p>
    </div>`
  ).catch(() => false);
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  if (!(await isAuthenticatedAdmin(request, env))) {
    return json({ error: 'Admin bejelentkezés szükséges.' }, 401);
  }
  if (!env.DB) return json({ error: 'Az adatbázis még nincs bekötve.' }, 503);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Érvénytelen kérés.' }, 400);
  }

  const action = String(body.action || '');

  if (action === 'create_member') {
    const lastName = String(body.lastName || '').trim();
    const firstName = String(body.firstName || '').trim();
    const email = normalizeEmail(String(body.email || ''));
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const days = Number(body.days ?? 30);

    if (!lastName || !firstName || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return json({ error: 'Add meg a vezetéknevet, keresztnevet és egy érvényes e-mail-címet!' }, 400);
    }
    if (password.length < 8) {
      return json({ error: 'A kezdő jelszó legalább 8 karakter legyen!' }, 400);
    }
    const existing = await env.DB.prepare('SELECT id FROM members WHERE email = ?').bind(email).first();
    if (existing) return json({ error: 'Ezzel az e-mail-címmel már van tag!' }, 409);

    const id = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const accessUntil = days > 0 ? addDays(todayBudapest(), days) : null;
    const videoAccess = days === -1 ? 0 : 1;

    await env.DB.prepare(
      `INSERT INTO members (id, last_name, first_name, email, phone, password_hash, video_access, access_scope, access_until, blocked, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'all', ?, 0, ?, ?)`
    )
      .bind(id, lastName, firstName, email, phone, passwordHash, videoAccess, accessUntil, String(body.note || ''), new Date().toISOString())
      .run();

    const created = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first<MemberRow>();
    if (created && videoAccess === 1) await notifyActivated(request, env, created, accessUntil);
    return json({ ok: true, member: created ? toPublicMember(created) : null }, 201);
  }

  const id = String(body.id || '').trim();
  if (!id) return json({ error: 'Hiányzó tagazonosító.' }, 400);

  const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first<MemberRow>();
  if (!member) return json({ error: 'A tag nem található.' }, 404);

  if (action === 'approve_30') {
    const today = todayBudapest();
    const base = member.access_until && member.access_until > today ? member.access_until : today;
    const nextUntil = addDays(base, 30);
    await env.DB.prepare('UPDATE members SET video_access = 1, blocked = 0, access_until = ? WHERE id = ?')
      .bind(nextUntil, id)
      .run();
    if (Number(member.video_access) === 0 || !member.access_until || member.access_until < today) {
      await notifyActivated(request, env, member, nextUntil);
    }
  } else if (action === 'approve_unlimited') {
    await env.DB.prepare('UPDATE members SET video_access = 1, blocked = 0, access_until = NULL WHERE id = ?')
      .bind(id)
      .run();
    if (Number(member.video_access) === 0) {
      await notifyActivated(request, env, member, null);
    }
  } else if (action === 'revoke') {
    await env.DB.prepare('UPDATE members SET video_access = 0 WHERE id = ?').bind(id).run();
  } else if (action === 'block') {
    await env.DB.prepare('UPDATE members SET blocked = 1 WHERE id = ?').bind(id).run();
  } else if (action === 'unblock') {
    await env.DB.prepare('UPDATE members SET blocked = 0 WHERE id = ?').bind(id).run();
  } else if (action === 'set_date') {
    const accessUntil = body.accessUntil ? String(body.accessUntil).trim() : null;
    if (accessUntil && !/^\d{4}-\d{2}-\d{2}$/.test(accessUntil)) {
      return json({ error: 'Érvénytelen dátumformátum (ÉÉÉÉ-HH-NN).' }, 400);
    }
    await env.DB.prepare('UPDATE members SET video_access = 1, blocked = 0, access_until = ? WHERE id = ?')
      .bind(accessUntil, id)
      .run();
  } else if (action === 'update_note') {
    await env.DB.prepare('UPDATE members SET note = ? WHERE id = ?').bind(String(body.note || '').slice(0, 500), id).run();
  } else if (action === 'delete') {
    await env.DB.prepare('DELETE FROM members WHERE id = ?').bind(id).run();
    return json({ ok: true, deleted: true }, 200);
  } else {
    return json({ error: 'Ismeretlen művelet.' }, 400);
  }

  const updated = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first<MemberRow>();
  return json({ ok: true, member: updated ? toPublicMember(updated) : null }, 200);
}
