/**
 * Màn hình đăng nhập bằng Google (Firebase Authentication hoặc Google Identity Services).
 * Chỉ tài khoản có trong tab "Phân quyền" (không bị Khóa) mới vào được – máy chủ xác minh token.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  indexedDBLocalPersistence,
  inMemoryPersistence,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react';
import type { Lang } from './i18n';
import logoMark from './assets/va-mark.png';

export interface AuthUser {
  email: string;
  hoTen: string;
  vaiTro: string;
  picture?: string;
}

export interface FirebaseWebConfig {
  projectId: string;
  appId?: string;
  apiKey: string;
  authDomain: string;
  storageBucket?: string;
  messagingSenderId?: string;
  oAuthClientId?: string;
}

export interface AuthConfig {
  enabled: boolean;
  mode?: 'firebase' | 'gis' | 'none';
  clientId: string | null;
  firebaseConfig?: FirebaseWebConfig | null;
  allowedDomain: string | null;
}

// Token phiên lưu thuần trong bộ nhớ JS (không lưu localStorage/sessionStorage), dự phòng khi iframe chặn cookie.
let memorySessionToken: string | null = null;
let firebaseClientApp: FirebaseApp | null = null;

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (memorySessionToken) {
    headers['Authorization'] = `Bearer ${memorySessionToken}`;
  }
  return headers;
}

function getOrInitFirebaseApp(cfg: FirebaseWebConfig): FirebaseApp {
  if (firebaseClientApp) return firebaseClientApp;
  firebaseClientApp = getApps().length ? getApp() : initializeApp(cfg);
  return firebaseClientApp;
}

function getFirebaseClientAuth(app: FirebaseApp): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

function randomHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

let gapiLoading: Promise<void> | null = null;
function preloadGapiIframes(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const w = window as unknown as { gapi?: { load?: (m: string, o: unknown) => void; iframes?: { Iframe?: unknown } } };
  if (w.gapi?.iframes?.Iframe) return Promise.resolve();
  if (!gapiLoading) {
    gapiLoading = new Promise<void>((resolve) => {
      const done = () => resolve();
      const tryLoad = () => {
        if (w.gapi?.iframes?.Iframe) return done();
        if (w.gapi?.load) {
          try {
            w.gapi.load('gapi.iframes', { callback: done, ontimeout: done, timeout: 4000 });
          } catch {
            done();
          }
        } else {
          done();
        }
      };
      if (w.gapi?.load) return tryLoad();
      const s = document.createElement('script');
      s.src = 'https://apis.google.com/js/api.js';
      s.async = true;
      s.onload = tryLoad;
      s.onerror = done;
      document.head.appendChild(s);
    });
  }
  return gapiLoading;
}

type GoogleId = {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
  disableAutoSelect: () => void;
};
const gis = () => (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;

let gisLoading: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (gis()) return Promise.resolve();
  if (!gisLoading) {
    gisLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gisLoading = null;
        reject(new Error('gis'));
      };
      document.head.appendChild(s);
    });
  }
  return gisLoading;
}

export async function fetchAuth(): Promise<{ config: AuthConfig; user: AuthUser | null }> {
  const config = (await fetch('/api/auth/config', { credentials: 'same-origin' }).then((r) => r.json())) as AuthConfig;
  if (!config.enabled) return { config, user: null };
  const r = await fetch('/api/auth/me', {
    credentials: 'same-origin',
    headers: getAuthHeaders(),
  });
  const j = await r.json().catch(() => ({}));
  return { config, user: r.ok ? (j.user as AuthUser) : null };
}

export async function logout() {
  memorySessionToken = null;
  try {
    if (firebaseClientApp) {
      await signOut(getFirebaseClientAuth(firebaseClientApp));
    }
  } catch { /* ignore */ }
  try {
    gis()?.disableAutoSelect();
  } catch { /* ignore */ }
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  }).catch(() => {});
  try { sessionStorage.setItem('vd.signedOut', '1'); } catch { /* ignore */ }
  location.reload();
}

/** Phiên hết hạn / tài khoản bị khóa giữa chừng: máy chủ trả 401 auth_required → quay về màn hình đăng nhập. */
let sessionExpiredCb: (() => void) | null = null;
export function watchSessionExpiry(onExpired: () => void) {
  sessionExpiredCb = onExpired;
}
export function notifySessionExpired() {
  memorySessionToken = null;
  sessionExpiredCb?.();
}

const TXT = {
  vi: {
    title: 'Đăng nhập',
    sub: 'Hệ thống Quản lý Bảo hiểm xã hội',
    hint: 'Dùng tài khoản Google đã được cấp quyền trong mục Phân quyền.',
    domain: (d: string) => `Chỉ chấp nhận tài khoản @${d}.`,
    googleBtn: 'Đăng nhập bằng Google',
    directOAuthBtn: 'Đăng nhập Google qua tab mới',
    openNewTab: 'Mở ứng dụng ở tab mới',
    loading: 'Đang kiểm tra đăng nhập…',
    verifying: 'Đang xác thực tài khoản…',
    gisFail: 'Không tải được dịch vụ đăng nhập Google. Kiểm tra kết nối mạng rồi tải lại trang.',
    popupClosed: 'Cửa sổ đăng nhập Google đã đóng trước khi hoàn tất. Nếu bạn dùng trình duyệt chặn cookie bên thứ ba trong iframe, hãy thử nút "Đăng nhập Google qua tab mới" bên dưới.',
    popupBlocked: 'Trình duyệt đang chặn cửa sổ bật lên (pop-up). Hãy cho phép pop-up hoặc dùng nút "Đăng nhập Google qua tab mới" bên dưới.',
    webStorageErr: 'Trình duyệt đang chặn bộ nhớ bên thứ ba trong khung xem trước. Hãy dùng nút "Đăng nhập Google qua tab mới" bên dưới.',
    networkErr: 'Không kết nối được dịch vụ xác thực Google. Kiểm tra mạng hoặc thử nút "Đăng nhập Google qua tab mới" bên dưới.',
    unauthorizedDomain: 'Tên miền hiện tại chưa được cấp phép xác thực Firebase. Hãy kiểm tra cấu hình Authorized domains.',
    internalErr: 'Trình duyệt hoặc khung xem trước chặn giao tiếp cửa sổ đăng nhập. Hãy thử nút "Đăng nhập Google qua tab mới" bên dưới.',
    noClient: 'Hệ thống chưa được cấu hình đăng nhập Google. Vui lòng liên hệ quản trị viên.',
    secure: 'Xác thực bởi Google · Phiên được mã hóa',
    noAccess: 'Chưa có quyền? Liên hệ quản trị viên để được thêm vào danh sách phân quyền.',
    expired: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    signedOut: 'Bạn đã đăng xuất an toàn. Hẹn gặp lại!',
    denied: (e: string) => `Tài khoản ${e} không có trong danh sách phân quyền hoặc đã bị khóa. Vui lòng liên hệ quản trị viên.`,
  },
  en: {
    title: 'Sign in',
    sub: 'Social Insurance Management System',
    hint: 'Use a Google account that has been granted access under Permissions.',
    domain: (d: string) => `Only @${d} accounts are accepted.`,
    googleBtn: 'Sign in with Google',
    directOAuthBtn: 'Sign in with Google in a new tab',
    openNewTab: 'Open app in a new tab',
    loading: 'Checking your session…',
    verifying: 'Verifying your account…',
    gisFail: 'Could not load Google Sign-In. Check your connection and reload the page.',
    popupClosed: 'Google Sign-In popup closed before completing. If third-party storage is blocked inside the preview frame, use "Sign in with Google in a new tab" below.',
    popupBlocked: 'Pop-up window was blocked by your browser. Allow pop-ups or use "Sign in with Google in a new tab" below.',
    webStorageErr: 'Third-party storage is blocked in the embedded frame. Use "Sign in with Google in a new tab" below.',
    networkErr: 'Could not reach Google authentication. Check your network or try "Sign in with Google in a new tab" below.',
    unauthorizedDomain: 'This domain is not authorized for Firebase authentication.',
    internalErr: 'Embedded frame blocked sign-in communication. Try "Sign in with Google in a new tab" below.',
    noClient: 'Google sign-in is not configured yet. Please contact an administrator.',
    secure: 'Secured by Google · Encrypted session',
    noAccess: 'No access yet? Ask an administrator to add you to the permission list.',
    expired: 'Your session has expired. Please sign in again.',
    signedOut: 'You have been signed out safely. See you soon!',
    denied: (e: string) => `${e} is not on the permission list or has been locked. Please contact an administrator.`,
  },
};

function GoogleGIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function LoginScreen({
  config,
  lang,
  theme,
  expired,
  tools,
  onSignedIn,
}: {
  config: AuthConfig;
  lang: Lang;
  theme: 'light' | 'dark';
  expired?: boolean;
  tools: React.ReactNode;
  onSignedIn: (u: AuthUser) => void;
}) {
  const t = TXT[lang];
  const btnRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string>(expired ? t.expired : '');
  const [signedOut, setSignedOut] = useState<boolean>(() => {
    try {
      const v = sessionStorage.getItem('vd.signedOut') === '1';
      sessionStorage.removeItem('vd.signedOut');
      return v;
    } catch { return false; }
  });
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [oauthPair, setOauthPair] = useState<{ state: string; nonce: string }>(() => ({
    state: randomHex(16),
    nonce: randomHex(16),
  }));
  const oauthPairRef = useRef(oauthPair);
  oauthPairRef.current = oauthPair;

  const isFramed = typeof window !== 'undefined' && window.self !== window.top;
  const useFirebase = config.mode === 'firebase' || (!config.clientId && !!config.firebaseConfig);
  const useGis = !useFirebase && !!config.clientId;

  const canDirectOAuth = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.protocol === 'https:' &&
      window.location.hostname.endsWith('.run.app') &&
      !!config.firebaseConfig?.oAuthClientId
    );
  }, [config.firebaseConfig?.oAuthClientId]);

  const directOAuthHref = useMemo(() => {
    if (!canDirectOAuth || !config.firebaseConfig?.oAuthClientId) return '';
    const params = new URLSearchParams({
      client_id: config.firebaseConfig.oAuthClientId,
      redirect_uri: `${window.location.origin}/__/auth/handler`,
      response_type: 'id_token',
      scope: 'openid email profile',
      nonce: oauthPair.nonce,
      state: oauthPair.state,
      prompt: 'select_account',
    });
    if (config.allowedDomain) params.set('hd', config.allowedDomain);
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }, [canDirectOAuth, config.firebaseConfig?.oAuthClientId, config.allowedDomain, oauthPair]);

  async function verifyOnServer(payload: { firebaseIdToken?: string; credential?: string; nonce?: string }) {
    setBusy(true);
    setError('');
    setSignedOut(false);
    try {
      const r = await fetch('/api/auth/google', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 403 && j.code === 'not_authorized') throw new Error(TXT[lang].denied(j.email || ''));
      if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
      if (typeof j.sessionToken === 'string' && j.sessionToken) {
        memorySessionToken = j.sessionToken;
      }
      onSignedIn(j.user as AuthUser);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!canDirectOAuth) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; idToken?: string; state?: string; error?: string } | null;
      if (!data || data.type !== 'vd-google-oauth') return;
      const currentPair = oauthPairRef.current;
      if (!data.state || data.state !== currentPair.state) return;
      // Luôn cấp state/nonce mới cho lần thử kế tiếp
      setOauthPair({ state: randomHex(16), nonce: randomHex(16) });
      if (data.error) {
        setError(data.error);
        setBusy(false);
        return;
      }
      if (!data.idToken) {
        setError(t.popupClosed);
        setBusy(false);
        return;
      }
      void verifyOnServer({ credential: data.idToken, nonce: currentPair.nonce });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canDirectOAuth, lang]);

  async function handleFirebaseSignIn() {
    if (!config.firebaseConfig || busy) return;
    setBusy(true);
    setError('');
    setSignedOut(false);
    try {
      const app = getOrInitFirebaseApp(config.firebaseConfig);
      const fbAuth = getFirebaseClientAuth(app);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({
        prompt: 'select_account',
        ...(config.allowedDomain ? { hd: config.allowedDomain } : {}),
      });
      const cred = await signInWithPopup(fbAuth, provider);
      const idToken = await cred.user.getIdToken();
      await verifyOnServer({ firebaseIdToken: idToken });
    } catch (err: unknown) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: string }).code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError(`${t.popupClosed} (${code})`);
      } else if (code === 'auth/popup-blocked') {
        setError(`${t.popupBlocked} (${code})`);
      } else if (code === 'auth/web-storage-unsupported') {
        setError(`${t.webStorageErr} (${code})`);
      } else if (code === 'auth/unauthorized-domain') {
        setError(`${t.unauthorizedDomain} (${code})`);
      } else if (code === 'auth/network-request-failed') {
        setError(`${t.networkErr} (${code})`);
      } else if (code === 'auth/internal-error') {
        setError(`${t.internalErr} (${code})`);
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        setError(code && !msg.includes(code) ? `${msg} (${code})` : msg);
      }
      setBusy(false);
    }
  }

  useEffect(() => {
    if (useFirebase && config.firebaseConfig) {
      try {
        const app = getOrInitFirebaseApp(config.firebaseConfig);
        getFirebaseClientAuth(app);
        void preloadGapiIframes();
        setReady(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.noClient);
      }
      return;
    }
    if (!useGis || !config.clientId) {
      setError(t.noClient);
      return;
    }
    let alive = true;
    loadGis()
      .then(() => {
        if (!alive || !btnRef.current) return;
        const id = gis()!;
        id.initialize({
          client_id: config.clientId,
          ux_mode: 'popup',
          auto_select: false,
          cancel_on_tap_outside: true,
          hd: config.allowedDomain || undefined,
          callback: async (resp: { credential?: string }) => {
            await verifyOnServer({ credential: resp.credential });
          },
        });
        btnRef.current.innerHTML = '';
        id.renderButton(btnRef.current, {
          type: 'standard',
          theme: theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          shape: 'pill',
          text: 'signin_with',
          logo_alignment: 'left',
          locale: lang,
          width: 320,
        });
        setReady(true);
      })
      .catch(() => alive && setError(t.gisFail));
    return () => {
      alive = false;
    };
    // Vẽ lại nút khi đổi ngôn ngữ / giao diện
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.mode, config.clientId, config.firebaseConfig?.projectId, lang, theme]);

  return (
    <div className="login" data-no-i18n>
      <div className="login-tools">{tools}</div>
      <div className="login-card" role="main">
        <div className="login-logo">
          <img src={logoMark} alt="VA Schools" />
        </div>
        <div className="login-brand">Việt Mỹ</div>
        <h1>{t.title}</h1>
        <p className="login-sub">{t.sub}</p>

        <div className="login-btn-wrap">
          {useFirebase ? (
            <button
              type="button"
              className="google-signin-btn"
              disabled={!ready || busy}
              onClick={handleFirebaseSignIn}
            >
              <GoogleGIcon />
              <span>{t.googleBtn}</span>
            </button>
          ) : (
            <div ref={btnRef} className="login-gbtn" aria-busy={!ready} />
          )}
          {canDirectOAuth && (error || isFramed) && (
            <a
              href={directOAuthHref}
              target="_blank"
              rel="opener"
              className="login-alt-link"
              onClick={() => {
                setError('');
                setSignedOut(false);
              }}
            >
              <ExternalLink size={14} />
              <span>{t.directOAuthBtn}</span>
            </a>
          )}
          {isFramed && error && (
            <a
              href={typeof window !== 'undefined' ? window.location.href : '/'}
              target="_blank"
              rel="noopener noreferrer"
              className="login-alt-link"
            >
              <ExternalLink size={14} />
              <span>{t.openNewTab}</span>
            </a>
          )}
          {!ready && !error && (
            <div className="login-wait">
              <Loader2 className="spin" /> {t.loading}
            </div>
          )}
          {busy && (
            <div className="login-wait">
              <Loader2 className="spin" /> {t.verifying}
            </div>
          )}
        </div>

        {signedOut && !error && (
          <div className="login-ok" role="status">
            <CheckCircle2 />
            <span>{t.signedOut}</span>
          </div>
        )}

        {error && (
          <div className="login-err" role="alert">
            <AlertCircle />
            <span>{error}</span>
          </div>
        )}

        <p className="login-hint">
          <LockKeyhole />
          <span>
            {t.hint}
            {config.allowedDomain ? ' ' + t.domain(config.allowedDomain) : ''}
          </span>
        </p>
        <div className="login-foot">
          <ShieldCheck /> {t.secure}
        </div>
      </div>
      <p className="login-note">{t.noAccess}</p>
      <p className="login-company">CÔNG TY CỔ PHẦN VĂN HÓA GIÁO DỤC VIỆT MỸ · MST 0305072778</p>
    </div>
  );
}
