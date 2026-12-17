import { buildSignedEmbedUrl } from '../../_shared/bunny';
import { Env, getAuthenticatedMember, isMemberActive, json } from '../../_shared/security';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  const member = await getAuthenticatedMember(request, env);
  if (!member) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (!isMemberActive(member)) return json({ error: 'Nincs aktív Videótár-hozzáférésed.' }, 403);

  const id = (new URL(request.url).searchParams.get('id') || '').trim();
  if (!id || !/^[a-zA-Z0-9-]{6,64}$/.test(id)) {
    return json({ error: 'Érvénytelen videóazonosító.' }, 400);
  }

  const embedUrl = await buildSignedEmbedUrl(env, id);
  return json({ ok: true, embedUrl }, 200);
}
