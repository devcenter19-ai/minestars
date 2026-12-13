import crypto from 'node:crypto';

// Kody pelerynek leżą w MySQL tylko jako szyfrogram AES-256-GCM. Klucz pochodzi z CODE_SECRET w .env.
const key = () => {
  const s = process.env.CODE_SECRET;
  if (!s || s.length < 32) throw new Error('CODE_SECRET musi mieć co najmniej 32 znaki.');
  return crypto.createHash('sha256').update(s).digest();
};

export function encCode(plain) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const e = Buffer.concat([c.update(String(plain).trim(), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), e]).toString('base64');
}

export function decCode(b64) {
  const buf = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
}
