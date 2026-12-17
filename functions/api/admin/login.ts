import {
  ADMIN_COOKIE,
  Env,
  createSessionToken,
  isAuthenticatedAdmin,
  json,
  makeSessionCookie,
  timingSafeEqualText,
} from '../../_shared/security';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const ok = await isAuthenticatedAdmin(context.request, context.env);
  return json({ authenticated: ok }, 200);
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return json({ error: 'Az admin belépés még nincs beállítva a szerveren.' }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Érvénytelen kérés.' }, 400);
  }

  const password = String(body.password || '');
  if (!password || !(await timingSafeEqualText(password, env.ADMIN_PASSWORD))) {
    return json({ error: 'Hibás admin jelszó.' }, 401);
  }

  const token = await createSessionToken(
    { sub: 'admin', role: 'admin', exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600 },
    env.SESSION_SECRET
  );

  return json(
    { ok: true },
    200,
    { 'Set-Cookie': makeSessionCookie(request, ADMIN_COOKIE, token, 7 * 24 * 3600) }
  );
}
