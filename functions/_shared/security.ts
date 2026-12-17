export interface D1Database {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
      run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
    };
  };
}

export interface Env {
  DB?: D1Database;
  RESEND_API_KEY?: string;
  FORM_TO_EMAIL?: string;
  FORM_FROM_EMAIL?: string;
  BUNNY_API_KEY?: string;
  BUNNY_LIBRARY_ID?: string;
  BUNNY_CDN_HOSTNAME?: string;
  BUNNY_TOKEN_KEY?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
}

export interface MemberRow {
  id: string;
  last_name: string;
  first_name: string;
  email: string;
  phone: string;
  password_hash: string;
  video_access: number;
  access_scope: string;
  access_until: string | null;
  blocked: number;
  note: string;
  created_at: string;
  last_login_at: string | null;
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function todayBudapest(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function isMemberActive(m: Pick<MemberRow, 'video_access' | 'access_until' | 'blocked'>): boolean {
  if (Number(m.blocked) === 1 || Number(m.video_access) !== 1) return false;
  return !m.access_until || m.access_until >= todayBudapest();
}

export function toPublicMember(m: MemberRow) {
  return {
    id: m.id,
    lastName: m.last_name,
    firstName: m.first_name,
    email: m.email,
    phone: m.phone || '',
    videoAccess: Number(m.video_access) === 1,
    active: isMemberActive(m),
    accessScope: m.access_scope || 'all',
    accessUntil: m.access_until || null,
    blocked: Number(m.blocked) === 1,
    note: m.note || '',
    createdAt: m.created_at,
    lastLoginAt: m.last_login_at || null,
  };
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function timingSafeEqualText(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  return timingSafeEqualBytes(new Uint8Array(ha), new Uint8Array(hb));
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toHex(digest);
}

const PBKDF2_ITERS = 100_000;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' }, key, 256);
  return `pbkdf2_sha256$${PBKDF2_ITERS}$${toHex(salt)}$${toHex(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iters = Number(parts[1]);
  if (!Number.isFinite(iters) || iters < 10_000) return false;
  const salt = fromHex(parts[2]);
  const expected = fromHex(parts[3]);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iters, hash: 'SHA-256' }, key, expected.length * 8);
  return timingSafeEqualBytes(new Uint8Array(bits), expected);
}

function base64UrlEncode(data: Uint8Array): string {
  let str = '';
  for (let i = 0; i < data.length; i++) str += String.fromCharCode(data[i]);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Uint8Array {
  const norm = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signHmac(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return base64UrlEncode(new Uint8Array(sig));
}

export interface SessionPayload {
  sub: string;
  role: 'member' | 'admin';
  exp: number;
}

export async function createSessionToken(payload: SessionPayload, secret: string): Promise<string> {
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await signHmac(encoded, secret);
  return `${encoded}.${sig}`;
}

export async function verifySessionToken(token: string, secret: string): Promise<SessionPayload | null> {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = await signHmac(encoded, secret);
  const enc = new TextEncoder();
  if (!timingSafeEqualBytes(enc.encode(sig), enc.encode(expected))) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded))) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export function makeSessionCookie(request: Request, name: string, value: string, maxAgeSeconds: number): string {
  const url = new URL(request.url);
  const isLocal = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${isLocal ? '' : '; Secure'}`;
}

export const MEMBER_COOKIE = 'gg_session';
export const ADMIN_COOKIE = 'gg_admin';

export async function getAuthenticatedMember(request: Request, env: Env): Promise<MemberRow | null> {
  if (!env.DB || !env.SESSION_SECRET) return null;
  const raw = getCookie(request, MEMBER_COOKIE);
  if (!raw) return null;
  const session = await verifySessionToken(raw, env.SESSION_SECRET);
  if (!session || session.role !== 'member' || !session.sub) return null;
  return await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(session.sub).first<MemberRow>();
}

export async function isAuthenticatedAdmin(request: Request, env: Env): Promise<boolean> {
  if (!env.SESSION_SECRET) return false;
  const raw = getCookie(request, ADMIN_COOKIE);
  if (!raw) return false;
  const session = await verifySessionToken(raw, env.SESSION_SECRET);
  return Boolean(session && session.role === 'admin');
}

export async function sendResendEmail(env: Env, to: string, subject: string, html: string): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  const from = env.FORM_FROM_EMAIL || 'Gut Gabi Coaching <noreply@gutgabi.hu>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  return res.ok;
}
