const TO = ['jebb2023-1748-13408@bicol-u.edu.ph'];

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false });

  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.PASSWORD_EMAIL_FROM || '').trim();
  if (!apiKey || !from) {
    return res.status(503).json({
      ok: false,
      error: 'Email is not configured. Set RESEND_API_KEY and PASSWORD_EMAIL_FROM in the deployment environment.'
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const site = String(body?.site || 'Portfolio').replace(/[\r\n]/g, ' ').slice(0, 100);
  const confirmUrl = String(body?.confirmUrl || '');
  const cancelUrl = String(body?.cancelUrl || '');
  if (!confirmUrl) return res.status(400).json({ ok: false, error: 'Missing authorization link.' });

  const message =
    `Someone in the admin panel requested to change the admin password for ${site}.\n\n` +
    `The password will NOT change until you authorize it using the link below.\n` +
    `Authorizing will complete the password change and log out all active admin sessions on the site.\n\n` +
    `Authorize and confirm the password change:\n${confirmUrl}\n\n` +
    (cancelUrl ? `Cancel this request (if this was not you):\n${cancelUrl}\n` : '');

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from,
        to: TO,
        subject: `${site}: Authorize admin password change`,
        text: message
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = typeof result?.message === 'string' ? `: ${result.message}` : '';
      return res.status(502).json({
        ok: false,
        error: `Email provider rejected the message (HTTP ${response.status})${reason}.`
      });
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Password authorization email request failed:', error);
    return res.status(502).json({ ok: false, error: 'Could not connect to the email provider.' });
  }
}
