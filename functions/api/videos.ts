import { listBunnyLibrary } from '../_shared/bunny';
import { Env, getAuthenticatedMember, isMemberActive, json } from '../_shared/security';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  const member = await getAuthenticatedMember(request, env);
  if (!member) {
    return json({ error: 'A Videótár megtekintéséhez be kell jelentkezned.' }, 401);
  }
  if (!isMemberActive(member)) {
    return json({ error: 'Nincs aktív Videótár-hozzáférésed.' }, 403);
  }

  try {
    const library = await listBunnyLibrary(env);
    return json({ ok: true, ...library }, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Nem sikerült betölteni a videólistát.' }, 502);
  }
}
