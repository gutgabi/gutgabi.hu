export async function onRequest(context: { request: Request; next: () => Promise<Response> }): Promise<Response> {
  const url = new URL(context.request.url);
  if (url.hostname === 'fittforma.gutgabi.hu') {
    if (url.pathname.startsWith('/admin')) {
      return Response.redirect('https://gutgabi.hu/admin.html', 302);
    }
    return Response.redirect('https://gutgabi.hu/videotar.html', 302);
  }
  return context.next();
}
