const TO = ['jebb2023-1748-13408@bicol-u.edu.ph'];

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const site = String(body?.site || 'Portfolio');
  const confirmUrl = String(body?.confirmUrl || '');
  const cancelUrl = String(body?.cancelUrl || '');
  if (!confirmUrl) return res.status(400).json({ ok: false, error: 'Missing authorization link' });
  const message =
    `Someone in the admin panel requested to change the admin password for ${site}.\n\n` +
    `The password will NOT change until you authorize it using the link below.\n` +
    `Authorizing will complete the password change and log out all active admin sessions on the site.\n\n` +
    `Authorize & Confirm Password Change:\n${confirmUrl}\n\n` +
    (cancelUrl ? `Cancel this request (if this was not you):\n${cancelUrl}\n` : '');
  const results = [];
  for (const to of TO) {
    try {
       const r = await fetch('https://formsubmit.co/ajax/' + encodeURIComponent(to), {
         method: 'POST',
         headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: 'https://psnl-project.vercel.app', Referer: 'https://psnl-project.vercel.app/' },
         body: JSON.stringify({
          _subject: `${site}: Authorize admin password change`,
          _template: 'box',
          _captcha: 'false',
          message,
          authorize_link: confirmUrl,
          cancel_link: cancelUrl
        })
      });
      const data = await r.json().catch(() => ({}));
      const success = r.ok && String(data.success) !== 'false';
      results.push({ to, status: r.status, success, message: data.message || '' });
    } catch (err) {
      results.push({ to, success: false, error: String(err) });
    }
  }
  const ok = results.some(item => item.success);
  return res.status(ok ? 200 : 502).json({
    ok,
    error: ok ? '' : 'The authorization email could not be sent. The password was not changed.',
    results
  });
}
