/**
 * Cloudflare Pages Function: POST /api/form
 * Compatible with /_cms/site-forms.js ({ form, page, fields })
 */

interface FormPayload {
  form?: string;
  page?: string;
  fields?: Array<[string, string]>;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function onRequestPost(context: {
  request: Request;
  env: {
    RESEND_API_KEY?: string;
    FORM_TO_EMAIL?: string;
    FORM_FROM_EMAIL?: string;
  };
}): Promise<Response> {
  try {
    const body = (await context.request.json()) as FormPayload;
    if (!body || !Array.isArray(body.fields) || body.fields.length === 0) {
      return Response.json({ error: 'Hiányzó űrlapadatok.' }, { status: 400 });
    }

    const sanitizedRows = body.fields
      .slice(0, 25)
      .map(([k, v]) => [String(k).slice(0, 80), String(v).slice(0, 2000)] as [string, string]);

    const apiKey = context.env.RESEND_API_KEY;
    if (!apiKey) {
      return Response.json({ error: 'Nincs konfigurálva a RESEND_API_KEY.' }, { status: 503 });
    }

    const toEmail = context.env.FORM_TO_EMAIL || 'veledegyutt@gutgabi.hu';
    const fromEmail = context.env.FORM_FROM_EMAIL || 'Gut Gabi Coaching <noreply@gutgabi.hu>';

    const tableRows = sanitizedRows
      .map(
        ([k, v]) =>
          `<tr><td style="padding:8px 12px;border:1px solid #e2e8f0;font-weight:700;">${escapeHtml(k)}</td><td style="padding:8px 12px;border:1px solid #e2e8f0;">${escapeHtml(v)}</td></tr>`
      )
      .join('');

    const emailRow = sanitizedRows.find(([k]) => /e-?mail/i.test(k));
    const replyTo = emailRow && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailRow[1].trim())
      ? emailRow[1].trim()
      : undefined;

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;">
        <h2>Új megkeresés érkezett a gutgabi.hu oldalról</h2>
        <p><strong>Űrlap:</strong> ${escapeHtml(String(body.form || 'kapcsolat'))} | <strong>Oldal:</strong> ${escapeHtml(String(body.page || '/'))}</p>
        <table style="border-collapse:collapse;width:100%;margin-top:12px;">${tableRows}</table>
      </div>
    `;

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject: `[gutgabi.hu] Új üzenet (${String(body.form || 'kapcsolat')})`,
        html,
      }),
    });

    if (!resendRes.ok) {
      return Response.json({ error: 'E-mail küldési hiba.' }, { status: 502 });
    }

    return Response.json({ ok: true, confirmation: false });
  } catch {
    return Response.json({ error: 'Érvénytelen kérés.' }, { status: 400 });
  }
}
