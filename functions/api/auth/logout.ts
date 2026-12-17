import { MEMBER_COOKIE, json, makeSessionCookie } from '../../_shared/security';

export async function onRequestPost(context: { request: Request }): Promise<Response> {
  return json({ ok: true }, 200, { 'Set-Cookie': makeSessionCookie(context.request, MEMBER_COOKIE, '', 0) });
}
