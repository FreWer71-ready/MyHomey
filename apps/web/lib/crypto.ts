import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// AES-256-GCM för nycklar och tokens som lagras i databasen (datakällor). Nyckeln SOURCES_ENC_KEY (32 byte, base64 eller 64 hex-tecken)
// finns bara i Vercel. Format: v1.<iv>.<tag>.<chiffertext> (base64url). `aad` binder texten till sin ägare (e-post|källa),
// så att en chiffertext inte kan flyttas till en annan användares rad.

function keyBytes(raw = process.env.SOURCES_ENC_KEY): Buffer | null {
  const v = raw?.trim();
  if (!v) return null;
  const b = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, 'hex') : Buffer.from(v, 'base64');
  return b.length === 32 ? b : null;
}

/** Sant om krypteringsnyckeln finns och är giltig. */
export const encryptionConfigured = (raw?: string) => keyBytes(raw) !== null;

export function encrypt(plain: string, aad: string, raw?: string): string {
  const key = keyBytes(raw);
  if (!key) throw new Error('SOURCES_ENC_KEY saknas eller är ogiltig');
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}

/** Dekrypterar; null om texten är skadad, har fel ägare (aad) eller fel nyckel. */
export function decrypt(enc: string | null | undefined, aad: string, raw?: string): string | null {
  const key = keyBytes(raw);
  const p = enc?.split('.');
  if (!key || !p || p.length !== 4 || p[0] !== 'v1') return null;
  try {
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(p[1], 'base64url'));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(Buffer.from(p[2], 'base64url'));
    return Buffer.concat([d.update(Buffer.from(p[3], 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
