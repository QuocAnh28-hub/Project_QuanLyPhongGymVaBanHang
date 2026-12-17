let cachedTransporter = null;
const { getMergedEnv } = require('./runtime-env');

function parseSender(rawFrom) {
  const value = String(rawFrom || '').trim();
  const match = value.match(/^"?([^"<]+?)"?\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (match) {
    return { name: match[1].trim() || 'QA-Gym', email: match[2].trim() };
  }
  return { name: 'QA-Gym', email: value };
}

function buildRecoveryMessage(email, code) {
  return {
    to: email,
    subject: 'QA-Gym — Mã xác nhận đặt lại mật khẩu',
    text: `Mã xác nhận của bạn là: ${code}\nMã có hiệu lực trong 2 phút và chỉ sử dụng một lần. Không chia sẻ mã này với bất kỳ ai.\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.`,
  };
}

function resolveMailProvider(env = getMergedEnv()) {
  const explicit = String(env.MAIL_PROVIDER || '').trim().toLowerCase();
  if (['resend', 'brevo', 'webhook', 'smtp'].includes(explicit)) {
    return explicit;
  }
  if (String(env.RESEND_API_KEY || '').trim()) return 'resend';
  if (String(env.BREVO_API_KEY || '').trim()) return 'brevo';
  if (String(env.MAIL_WEBHOOK_URL || '').trim()) return 'webhook';
  if (String(env.SMTP_HOST || '').trim() && String(env.SMTP_USER || '').trim() && String(env.SMTP_PASS || '').trim()) {
    return 'smtp';
  }
  return 'none';
}

async function sendViaResend({ from, to, subject, text }, { env, fetchImpl }) {
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  if (!apiKey || !from) {
    throw Object.assign(new Error('MAIL_NOT_CONFIGURED'), { code: 'MAIL_NOT_CONFIGURED' });
  }
  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    throw Object.assign(new Error('RESEND_DELIVERY_FAILED'), {
      code: 'MAIL_API_ERROR',
      responseCode: response.status,
    });
  }
}

async function sendViaBrevo({ from, to, subject, text }, { env, fetchImpl }) {
  const apiKey = String(env.BREVO_API_KEY || '').trim();
  const sender = parseSender(from);
  if (!apiKey || !sender.email) {
    throw Object.assign(new Error('MAIL_NOT_CONFIGURED'), { code: 'MAIL_NOT_CONFIGURED' });
  }
  const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      textContent: text,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    throw Object.assign(new Error('BREVO_DELIVERY_FAILED'), {
      code: 'MAIL_API_ERROR',
      responseCode: response.status,
    });
  }
}

async function sendViaWebhook({ from, to, subject, text }, { env, fetchImpl }) {
  const webhookUrl = String(env.MAIL_WEBHOOK_URL || '').trim();
  const secret = String(env.MAIL_WEBHOOK_SECRET || '').trim();
  if (!webhookUrl) {
    throw Object.assign(new Error('MAIL_NOT_CONFIGURED'), { code: 'MAIL_NOT_CONFIGURED' });
  }
  const response = await fetchImpl(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(secret && { Authorization: `Bearer ${secret}` }),
    },
    body: JSON.stringify({ from: from || null, to, subject, text }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    throw Object.assign(new Error('MAIL_WEBHOOK_FAILED'), {
      code: 'MAIL_API_ERROR',
      responseCode: response.status,
    });
  }
}

async function sendViaSmtp({ from, to, subject, text }, { env }) {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    const missing = Object.entries({ SMTP_HOST, SMTP_USER, SMTP_PASS })
      .filter(([, value]) => !value?.trim())
      .map(([key]) => key);
    throw Object.assign(new Error('SMTP_NOT_CONFIGURED'), { code: 'SMTP_NOT_CONFIGURED', missing });
  }
  // Lazy-require nodemailer so serverless runtimes (Cloudflare Workers) using HTTP email APIs
  // do not initialize TCP/TLS modules unless SMTP fallback is explicitly configured.
  const nodemailer = require('nodemailer');
  if (!cachedTransporter) {
    const port = Number(env.SMTP_PORT || 587);
    cachedTransporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
  const result = await cachedTransporter.sendMail({
    from: from || SMTP_USER,
    to: { address: to, name: '' },
    subject,
    text,
  });
  if (!result.accepted?.length) throw new Error('MAIL_REJECTED');
}

async function sendRecoveryCode(email, code, { env = getMergedEnv(), fetchImpl = fetch } = {}) {
  const provider = resolveMailProvider(env);
  const from = String(env.MAIL_FROM || env.SMTP_USER || '').trim();
  const payload = { from, ...buildRecoveryMessage(email, code) };

  if (provider === 'resend') {
    return sendViaResend(payload, { env, fetchImpl });
  }
  if (provider === 'brevo') {
    return sendViaBrevo(payload, { env, fetchImpl });
  }
  if (provider === 'webhook') {
    return sendViaWebhook(payload, { env, fetchImpl });
  }
  if (provider === 'smtp') {
    return sendViaSmtp(payload, { env });
  }

  throw Object.assign(new Error('MAIL_NOT_CONFIGURED'), { code: 'MAIL_NOT_CONFIGURED' });
}

module.exports = {
  sendRecoveryCode,
  resolveMailProvider,
  parseSender,
  buildRecoveryMessage,
};
