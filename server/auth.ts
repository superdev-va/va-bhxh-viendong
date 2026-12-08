/**
 * Đăng nhập bằng Google cho các tài khoản có trong tab "Phân quyền".
 *
 * Hỗ trợ 2 chế độ:
 * 1) Firebase Authentication (mặc định trong AI Studio qua firebase-applet-config.json):
 *    Trình duyệt đăng nhập Google bằng Firebase Auth (signInWithPopup), gửi ID token lên POST /api/auth/google;
 *    máy chủ xác minh bằng firebase-admin verifyIdToken().
 * 2) Google Identity Services (khi đặt GOOGLE_CLIENT_ID):
 *    Trình duyệt lấy ID token qua GIS, gửi lên POST /api/auth/google; máy chủ xác minh với Google tokeninfo.
 *
 * Phiên đăng nhập sử dụng cookie HttpOnly (SameSite=None; Secure; Partitioned khi HTTPS) ký HMAC-SHA256,
 * đồng thời hỗ trợ header Authorization: Bearer cho môi trường iframe chặn cookie bên thứ ba.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { ensureInitialGoogleAdmin, listAvailableUsers } from './bhxhCore.js';

interface FirebaseAppletConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  oAuthClientId?: string;
}

function loadFirebaseWebConfig(): FirebaseAppletConfig | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseAppletConfig;
    if (!raw?.projectId || raw.projectId === 'remixed-project-id' || !raw.apiKey || !raw.authDomain) {
      return null;
    }
    return {
      projectId: raw.projectId,
      appId: raw.appId,
      apiKey: raw.apiKey,
      authDomain: raw.authDomain,
      storageBucket: raw.storageBucket,
      messagingSenderId: raw.messagingSenderId,
      oAuthClientId: typeof raw.oAuthClientId === 'string' ? raw.oAuthClientId.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export const FIREBASE_WEB_CONFIG = loadFirebaseWebConfig();
export const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
/** Bắt buộc đăng nhập. Chỉ tắt khi đặt rõ AUTH_DISABLED=true (môi trường phát triển). */
export const AUTH_ENABLED = String(process.env.AUTH_DISABLED || '').toLowerCase() !== 'true';
export const AUTH_MODE: 'gis' | 'firebase' | 'none' = GOOGLE_CLIENT_ID
  ? 'gis'
  : FIREBASE_WEB_CONFIG
    ? 'firebase'
    : 'none';

if (AUTH_ENABLED && AUTH_MODE === 'none') {
  console.warn('[BHXH] Bắt buộc đăng nhập nhưng chưa cấu hình Firebase hoặc GOOGLE_CLIENT_ID: chưa ai đăng nhập được.');
}

function getFirebaseAdminAuth() {
  if (!FIREBASE_WEB_CONFIG?.projectId) return null;
  const app = getApps().length
    ? getApp()
    : initializeApp({ projectId: FIREBASE_WEB_CONFIG.projectId });
  return getAdminAuth(app);
}

/** Tùy chọn: chỉ nhận tài khoản thuộc tên miền Google Workspace này (vd: vaschools.edu.vn). */
const ALLOWED_HD = (process.env.GOOGLE_ALLOWED_DOMAIN || '').trim().toLowerCase();
const SESSION_HOURS = Math.max(1, Number(process.env.SESSION_HOURS) || 12);
const COOKIE = 'bhxh_session';

const SECRET = (() => {
  const s = (process.env.SESSION_SECRET || '').trim();
  if (s) return s;
  if (AUTH_ENABLED) {
    console.warn('[BHXH] SESSION_SECRET chưa đặt: dùng khóa ngẫu nhiên, mọi phiên sẽ mất khi khởi động lại máy chủ.');
  }
  return crypto.randomBytes(32).toString('hex');
})();

export interface AuthUser {
  email: string;
  hoTen: string;
  vaiTro: string;
  picture?: string;
}

/** Tài khoản còn hiệu lực trong Phân quyền (không bị Khóa), hoặc null. */
export function findAuthorizedUser(email: string): AuthUser | null {
  const e = String(email || '').toLowerCase().trim();
  if (!e) return null;
  const u = listAvailableUsers().find((x: { email: string }) => x.email === e);
  return u ? { email: u.email, hoTen: u.hoTen, vaiTro: u.vaiTro } : null;
}

// ---------- Cookie / Token phiên ----------
const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const sign = (data: string) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

function makeToken(email: string, picture?: string): string {
  const payload = b64url(JSON.stringify({ e: email, p: picture || '', x: Date.now() + SESSION_HOURS * 3600_000 }));
  return payload + '.' + sign(payload);
}

function readToken(token: string): { email: string; picture?: string } | null {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const expect = sign(payload);
  if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!d.e || typeof d.x !== 'number' || d.x < Date.now()) return null;
    return { email: String(d.e), picture: d.p || undefined };
  } catch {
    return null;
  }
}

function getCookie(req: Request, name: string): string {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}

function getBearerToken(req: Request): string {
  const h = req.headers.authorization;
  if (!h || typeof h !== 'string') return '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function setSessionCookie(req: Request, res: Response, value: string, maxAgeSec: number) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const sameSite = secure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; ${sameSite}; Max-Age=${maxAgeSec}`,
  );
}

/** Người dùng của phiên hiện tại (kiểm tra lại Phân quyền mỗi lần, để khóa tài khoản có hiệu lực ngay). */
export function sessionUser(req: Request): AuthUser | null {
  const cookieToken = getCookie(req, COOKIE);
  const bearerToken = getBearerToken(req);
  const t = readToken(cookieToken || bearerToken);
  if (!t) return null;
  const u = findAuthorizedUser(t.email);
  return u ? { ...u, picture: t.picture } : null;
}

/** Kiểm tra chống CSRF cho các yêu cầu thay đổi dữ liệu sử dụng cookie. */
export function verifyCsrf(req: Request, res: Response, next: NextFunction) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  // Yêu cầu có Bearer token không chịu rủi ro CSRF từ cookie tự động gửi
  if (getBearerToken(req)) return next();
  // Yêu cầu có header tùy chỉnh XMLHttpRequest được bảo vệ bởi CORS preflight
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return next();
  const origin = req.headers.origin;
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host === host) return next();
    } catch {
      // fall through
    }
    res.status(403).json({ ok: false, error: 'Yêu cầu không hợp lệ (CSRF).' });
    return;
  }
  next();
}

// ---------- Xác minh ID token Google (GIS / OAuth2) & Firebase ----------
interface GoogleClaims {
  aud: string;
  iss: string;
  exp: string | number;
  nonce?: string;
  email?: string;
  email_verified?: string | boolean;
  hd?: string;
  picture?: string;
  name?: string;
}

/** Xác minh bằng endpoint tokeninfo của Google (Google kiểm tra chữ ký), rồi tự kiểm aud/iss/hạn/email. */
export async function verifyGoogleIdToken(idToken: string, expectedNonce?: string): Promise<GoogleClaims> {
  if (!idToken || idToken.length > 4096) throw new Error('Thiếu thông tin đăng nhập Google.');
  const allowedAudiences = [GOOGLE_CLIENT_ID, FIREBASE_WEB_CONFIG?.oAuthClientId].filter(Boolean) as string[];
  if (!allowedAudiences.length) throw new Error('Máy chủ chưa cấu hình Google Client ID.');
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken));
  if (!r.ok) throw new Error('Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn.');
  const c = (await r.json()) as GoogleClaims;
  if (!allowedAudiences.includes(c.aud)) throw new Error('Token không dành cho ứng dụng này.');
  if (c.iss !== 'accounts.google.com' && c.iss !== 'https://accounts.google.com') throw new Error('Nguồn token không hợp lệ.');
  if (Number(c.exp) * 1000 < Date.now()) throw new Error('Phiên đăng nhập Google đã hết hạn.');
  if (expectedNonce && c.nonce !== expectedNonce) throw new Error('Mã xác thực phiên (nonce) không khớp.');
  if (!c.email || !(c.email_verified === true || c.email_verified === 'true')) throw new Error('Email Google chưa được xác minh.');
  if (ALLOWED_HD && String(c.hd || '').toLowerCase() !== ALLOWED_HD) {
    throw new Error(`Chỉ chấp nhận tài khoản thuộc tên miền ${ALLOWED_HD}.`);
  }
  return c;
}

async function verifyFirebaseGoogleToken(idToken: string): Promise<{ email: string; name?: string; picture?: string }> {
  if (!idToken || idToken.length > 8192) throw new Error('Thiếu thông tin đăng nhập Google.');
  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) throw new Error('Máy chủ chưa cấu hình Firebase Authentication.');
  const decoded = await adminAuth.verifyIdToken(idToken);
  const email = String(decoded.email || '').toLowerCase().trim();
  if (!email || decoded.email_verified !== true) {
    throw new Error('Email Google chưa được xác minh.');
  }
  if (decoded.firebase?.sign_in_provider && decoded.firebase.sign_in_provider !== 'google.com') {
    throw new Error('Vui lòng đăng nhập bằng tài khoản Google.');
  }
  if (ALLOWED_HD) {
    const domain = email.split('@')[1] || '';
    if (domain !== ALLOWED_HD) {
      throw new Error(`Chỉ chấp nhận tài khoản thuộc tên miền ${ALLOWED_HD}.`);
    }
  }
  return {
    email,
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
    picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
  };
}

// ---------- Route handlers ----------
export function authConfig(_req: Request, res: Response) {
  res.json({
    enabled: AUTH_ENABLED,
    mode: AUTH_MODE,
    clientId: GOOGLE_CLIENT_ID || null,
    firebaseConfig: AUTH_MODE === 'firebase' ? FIREBASE_WEB_CONFIG : null,
    allowedDomain: ALLOWED_HD || null,
  });
}

export function authMe(req: Request, res: Response) {
  if (!AUTH_ENABLED) return res.json({ enabled: false, user: null });
  const u = sessionUser(req);
  if (!u) return res.status(401).json({ enabled: true, user: null });
  res.json({ enabled: true, user: u });
}

export async function authGoogle(req: Request, res: Response) {
  if (!AUTH_ENABLED) return res.status(400).json({ error: 'Đăng nhập đang tắt (AUTH_DISABLED=true).' });
  if (AUTH_MODE === 'none') return res.status(503).json({ error: 'Máy chủ chưa cấu hình xác thực Google.' });

  try {
    let email = '';
    let name: string | undefined;
    let picture: string | undefined;

    const fbToken = typeof req.body?.firebaseIdToken === 'string' ? req.body.firebaseIdToken.trim() : '';
    const gisCredential = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';
    const expectedNonce = typeof req.body?.nonce === 'string' ? req.body.nonce.trim() : undefined;

    if (fbToken && FIREBASE_WEB_CONFIG) {
      const verified = await verifyFirebaseGoogleToken(fbToken);
      email = verified.email;
      name = verified.name;
      picture = verified.picture;
    } else if (gisCredential && (GOOGLE_CLIENT_ID || FIREBASE_WEB_CONFIG?.oAuthClientId)) {
      const claims = await verifyGoogleIdToken(gisCredential, expectedNonce);
      email = String(claims.email).toLowerCase().trim();
      name = claims.name;
      picture = claims.picture;
    } else {
      return res.status(400).json({ error: 'Thiếu mã xác thực Google hợp lệ.' });
    }

    let u = findAuthorizedUser(email);
    if (!u) {
      u = ensureInitialGoogleAdmin(email, name);
    }
    if (!u) {
      return res.status(403).json({
        error: `Tài khoản ${email} không có trong danh sách phân quyền hoặc đã bị khóa. Vui lòng liên hệ quản trị viên.`,
        code: 'not_authorized',
        email,
      });
    }

    const sessionToken = makeToken(email, picture);
    setSessionCookie(req, res, sessionToken, SESSION_HOURS * 3600);
    res.json({ ok: true, user: { ...u, picture }, sessionToken });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : String(err) });
  }
}

export function authLogout(req: Request, res: Response) {
  setSessionCookie(req, res, '', 0);
  res.json({ ok: true });
}
