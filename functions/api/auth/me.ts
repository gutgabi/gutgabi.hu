import { Env, getAuthenticatedMember, json, toPublicMember } from '../../_shared/security';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const member = await getAuthenticatedMember(context.request, context.env);
  if (!member) {
    return json({ authenticated: false, member: null }, 200);
  }
  return json({ authenticated: true, member: toPublicMember(member) }, 200);
}
