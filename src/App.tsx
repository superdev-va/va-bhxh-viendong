import { useEffect, useRef, useState } from 'react';
import { Check, LogOut, Maximize2, Minimize2, Moon, RefreshCw, Sun, Type, X } from 'lucide-react';
import { bootBhxhApp } from './bhxhClient.js';
import { initialLang, setLang, type Lang } from './i18n';
import logoMark from './assets/va-mark.png';
import { fetchAuth, LoginScreen, logout, watchSessionExpiry, type AuthConfig, type AuthUser } from './auth';

type Theme = 'light' | 'dark';

const FONTS = [
  { id: 'be-vietnam-pro', label: 'Be Vietnam Pro', stack: '"Be Vietnam Pro", system-ui, sans-serif' },
  { id: 'inter', label: 'Inter', stack: '"Inter", system-ui, sans-serif' },
  { id: 'roboto', label: 'Roboto', stack: '"Roboto", system-ui, sans-serif' },
  { id: 'open-sans', label: 'Open Sans', stack: '"Open Sans", system-ui, sans-serif' },
  { id: 'montserrat', label: 'Montserrat', stack: '"Montserrat", system-ui, sans-serif' },
] as const;
type FontId = (typeof FONTS)[number]['id'];

const store = {
  get: (k: string) => {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set: (k: string, v: string) => {
    try { localStorage.setItem(k, v); } catch { /* ignore */ }
  },
};

const initialTheme = (): Theme => {
  const v = store.get('va.theme') || store.get('vd.theme');
  if (v === 'light' || v === 'dark') return v;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};
const initialFont = (): FontId => {
  const v = store.get('va.font') || store.get('vd.font');
  return (FONTS.some((f) => f.id === v) ? v : 'be-vietnam-pro') as FontId;
};

const T = {
  vi: { logout: 'Đăng xuất', font: 'Phông chữ', theme: 'Giao diện', light: 'Sáng', dark: 'Tối', lang: 'Ngôn ngữ', expand: 'Mở rộng (toàn màn hình)', collapse: 'Thu gọn (thoát toàn màn hình)' },
  en: { logout: 'Sign out', font: 'Font', theme: 'Appearance', light: 'Light', dark: 'Dark', lang: 'Language', expand: 'Expand (full screen)', collapse: 'Collapse (exit full screen)' },
};

export default function App() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [font, setFont] = useState<FontId>(initialFont);
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [full, setFull] = useState<boolean>(!!document.fullscreenElement);
  const [fontOpen, setFontOpen] = useState(false);
  const fontRef = useRef<HTMLDivElement>(null);
  const t = T[lang];
  const [auth, setAuth] = useState<{ phase: 'loading' | 'login' | 'app'; config?: AuthConfig; user?: AuthUser | null; expired?: boolean }>({ phase: 'loading' });

  // Kiểm tra đăng nhập trước khi mở ứng dụng
  useEffect(() => {
    fetchAuth()
      .then(({ config, user }) => setAuth({ phase: !config.enabled || user ? 'app' : 'login', config, user }))
      // Không kiểm tra được đăng nhập → vẫn chặn, hiện trang đăng nhập (không bao giờ vào thẳng)
      .catch(() => setAuth({ phase: 'login', config: { enabled: true, clientId: null, allowedDomain: null } }));
  }, []);

  useEffect(() => {
    if (auth.phase !== 'app') return;
    bootBhxhApp();
    if (auth.config?.enabled) watchSessionExpiry(() => setAuth((a) => ({ ...a, phase: 'login', user: null, expired: true })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.phase]);

  // Theme (Light / Dark) — luôn in ở chế độ sáng
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    store.set('va.theme', theme);
    const before = () => { root.dataset.theme = 'light'; };
    const after = () => { root.dataset.theme = theme; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, [theme]);

  // Font
  useEffect(() => {
    const f = FONTS.find((x) => x.id === font)!;
    document.documentElement.style.setProperty('--font', f.stack);
    store.set('va.font', font);
  }, [font]);

  // EN / VI
  useEffect(() => {
    setLang(lang);
  }, [lang]);

  // Toàn màn hình
  useEffect(() => {
    const on = () => {
      const isFull = !!document.fullscreenElement;
      setFull(isFull);
      document.body.classList.toggle('compact', isFull);
    };
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  // Đóng menu phông chữ khi bấm ra ngoài / Esc
  useEffect(() => {
    if (!fontOpen) return;
    const click = (e: MouseEvent) => {
      if (fontRef.current && !fontRef.current.contains(e.target as Node)) setFontOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setFontOpen(false);
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', click);
      document.removeEventListener('keydown', key);
    };
  }, [fontOpen]);

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const tools = (
    <>
    <div className="dd" ref={fontRef}>
      <button
        className="tool-btn"
        title={t.font}
        aria-label={t.font}
        aria-expanded={fontOpen}
        onClick={() => setFontOpen((v) => !v)}
      >
        <Type />
      </button>
      {fontOpen && (
        <div className="dd-menu" role="menu">
          <div className="dd-title">{t.font}</div>
          {FONTS.map((f) => (
            <button
              key={f.id}
              role="menuitemradio"
              aria-checked={font === f.id}
              className={'dd-item' + (font === f.id ? ' on' : '')}
              style={{ fontFamily: f.stack }}
              onClick={() => {
                setFont(f.id);
                setFontOpen(false);
              }}
            >
              <span>{f.label}</span>
              {font === f.id && <Check />}
            </button>
          ))}
        </div>
      )}
    </div>
    <div className="seg" role="group" aria-label={t.lang} title={t.lang}>
      <button className={lang === 'vi' ? 'on' : ''} onClick={() => setLangState('vi')} aria-pressed={lang === 'vi'}>
        VI
      </button>
      <button className={lang === 'en' ? 'on' : ''} onClick={() => setLangState('en')} aria-pressed={lang === 'en'}>
        EN
      </button>
    </div>
    <div className="seg" role="group" aria-label={t.theme} title={t.theme}>
      <button className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')} title={t.light} aria-label={t.light} aria-pressed={theme === 'light'}>
        <Sun />
      </button>
      <button className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')} title={t.dark} aria-label={t.dark} aria-pressed={theme === 'dark'}>
        <Moon />
      </button>
    </div>
    <button className="tool-btn" onClick={toggleFull} title={full ? t.collapse : t.expand} aria-label={full ? t.collapse : t.expand}>
      {full ? <Minimize2 /> : <Maximize2 />}
    </button>
    </>
  );

  if (auth.phase === 'loading') {
    return (
      <div className="login">
        <div className="spinner" />
      </div>
    );
  }
  if (auth.phase === 'login' && auth.config) {
    return (
      <LoginScreen
        config={auth.config}
        lang={lang}
        theme={theme}
        expired={auth.expired}
        tools={<div className="topbar-tools">{tools}</div>}
        onSignedIn={(user) => (auth.expired ? location.reload() : setAuth({ phase: 'app', config: auth.config, user }))}
      />
    );
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo">
            <img src={logoMark} alt="VA Schools" />
          </span>
          <span className="brand-text">
            <span>Quản lý BHXH</span>
          </span>
        </div>
        <nav id="nav"></nav>
        <button
          className="tool-btn refresh-btn no-print"
          title="Đọc lại toàn bộ dữ liệu từ máy chủ"
          onClick={() => (window as unknown as { refreshDanhMuc?: () => void }).refreshDanhMuc?.()}
        >
          <RefreshCw />
          <span>Làm mới dữ liệu</span>
        </button>
        <div className="topbar-tools no-print" data-no-i18n>
          <span className="tool-sep" />
          {tools}
          {auth.config?.enabled && (
            <button className="tool-btn logout-btn" onClick={logout} title={t.logout} aria-label={t.logout}>
              <LogOut />
              <span>{t.logout}</span>
            </button>
          )}
          <span className="tool-sep" />
        </div>
        <div className="userbox" id="userBox"></div>
      </header>

      <main id="view">
        <div className="card">Đang tải dữ liệu…</div>
      </main>

      <div id="modal" className="modal hidden">
        <div className="modal-card">
          <div className="modal-head">
            <h3 id="modalTitle"></h3>
            <button
              className="icon"
              onClick={() => (window as unknown as { closeModal?: () => void }).closeModal?.()}
              title="Đóng"
            >
              <X size={18} />
            </button>
          </div>
          <div id="modalBody"></div>
        </div>
      </div>

      <div id="confirmModal" className="modal hidden" style={{ zIndex: 55 }}>
        <div className="modal-card" style={{ width: 'min(480px, 100%)' }}>
          <div className="modal-head">
            <h3>Xác nhận thao tác</h3>
            <button className="icon" id="confirmCloseBtn" title="Đóng">
              <X size={18} />
            </button>
          </div>
          <div className="modal-body">
            <div id="confirmBody" className="confirm-msg"></div>
          </div>
          <div className="modal-foot">
            <button className="btn" id="confirmCancelBtn">
              Hủy
            </button>
            <button className="btn pri" id="confirmOkBtn">
              Xác nhận
            </button>
          </div>
        </div>
      </div>

      <div id="busy">
        <div className="spinner"></div>
      </div>
      <div id="toast"></div>
    </>
  );
}
