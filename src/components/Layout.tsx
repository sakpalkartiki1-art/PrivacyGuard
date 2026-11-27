import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Menu,
  Moon,
  Shield,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { CursorAndBubbleEffects } from './CursorAndBubbleEffects';

type ThemeMode = 'dark' | 'light';

interface ThemeRippleState {
  id: number;
  x: number;
  y: number;
  diameter: number;
  targetTheme: ThemeMode;
}

interface NavItem {
  to: string;
  label: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Sanitizer' },
  { to: '/rules', label: 'Detection Rules' },
  { to: '/activity', label: 'Activity Log' },
  { to: '/privacy', label: 'Architecture' },
];

const THEME_STORAGE_KEY = 'privacyguard-theme';

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage failures
  }
  return document.documentElement.classList.contains('dark') ? 'dark' : 'dark';
}

function applyThemeToDocument(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore storage failures
  }
}

function ThemeModeSwitch({
  theme,
  onSelect,
}: {
  theme: ThemeMode;
  onSelect: (nextTheme: ThemeMode, event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Color theme mode"
      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-[#152922] dark:bg-[#050D0A]"
    >
      <button
        type="button"
        onClick={(e) => onSelect('dark', e)}
        aria-pressed={theme === 'dark'}
        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
          theme === 'dark'
            ? 'bg-[#14533D] text-emerald-50 font-semibold shadow-xs border border-emerald-700/40'
            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
        }`}
      >
        <Moon className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Dark</span>
      </button>

      <button
        type="button"
        onClick={(e) => onSelect('light', e)}
        aria-pressed={theme === 'light'}
        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
          theme === 'light'
            ? 'bg-white text-slate-900 font-semibold shadow-xs'
            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
        }`}
      >
        <Sun className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
        <span>Light</span>
      </button>
    </div>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [effectsEnabled, setEffectsEnabled] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [themeRipple, setThemeRipple] = useState<ThemeRippleState | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { rules, pseudonymStoreRef, pseudonymVersion, toasts, dismissToast } = usePrivacy();

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const handleThemeChange = (
    nextTheme: ThemeMode,
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (nextTheme === theme) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const rect = event.currentTarget.getBoundingClientRect();
    const originX = event.clientX > 0 ? event.clientX : rect.left + rect.width / 2;
    const originY = event.clientY > 0 ? event.clientY : rect.top + rect.height / 2;
    const maxRadius = Math.hypot(
      Math.max(originX, window.innerWidth - originX),
      Math.max(originY, window.innerHeight - originY)
    );

    const docWithVT = document as Document & {
      startViewTransition?: (callback: () => void) => {
        ready: Promise<void>;
        finished: Promise<void>;
      };
    };

    if (!prefersReducedMotion && typeof docWithVT.startViewTransition === 'function') {
      const transition = docWithVT.startViewTransition(() => {
        flushSync(() => {
          setTheme(nextTheme);
        });
        applyThemeToDocument(nextTheme);
      });

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${originX}px ${originY}px)`,
                `circle(${maxRadius}px at ${originX}px ${originY}px)`,
              ],
            },
            {
              duration: 500,
              easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {
          // ignore if view transition was aborted
        });
      return;
    }

    // Fallback radial ripple & smooth color crossfade
    const root = document.documentElement;
    root.classList.add('pg-theme-transition');

    if (!prefersReducedMotion) {
      const rippleId = Date.now();
      setThemeRipple({
        id: rippleId,
        x: originX,
        y: originY,
        diameter: maxRadius * 2.2,
        targetTheme: nextTheme,
      });
      window.setTimeout(() => {
        setThemeRipple((prev) => (prev?.id === rippleId ? null : prev));
      }, 540);
    }

    setTheme(nextTheme);
    applyThemeToDocument(nextTheme);
    window.setTimeout(() => {
      root.classList.remove('pg-theme-transition');
    }, 380);
  };

  const activeRuleCount = rules.filter((r) => r.enabled).length;
  const sessionMappingCount = pseudonymVersion >= 0 ? pseudonymStoreRef.current.size : 0;

  const handlePrimaryCta = () => {
    setMobileMenuOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
      window.setTimeout(() => {
        document.getElementById('sanitizer-workspace')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
      return;
    }
    document.getElementById('sanitizer-workspace')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="relative min-h-screen bg-[#F5F9FA] text-slate-900 dark:bg-[#040A08] dark:text-slate-100">
      {/* Subtle architectural cyber grid */}
      <div aria-hidden="true" className="pg-cyber-grid pointer-events-none fixed inset-0 z-0" />
      <CursorAndBubbleEffects enabled={effectsEnabled} />

      {/* Fallback radial theme-changing wipe overlay */}
      {themeRipple && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
          <div
            style={{
              left: `${themeRipple.x}px`,
              top: `${themeRipple.y}px`,
              width: `${themeRipple.diameter}px`,
              height: `${themeRipple.diameter}px`,
              animation: 'pg-theme-wipe 520ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
            }}
            className={`absolute rounded-full ${
              themeRipple.targetTheme === 'dark'
                ? 'bg-radial from-[#14533D]/40 via-[#040A08]/75 to-transparent'
                : 'bg-radial from-amber-300/45 via-white/75 to-transparent'
            }`}
          />
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-[#152922] dark:bg-[#040A08]/92">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single clean wordmark */}
          <NavLink
            to="/"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <Shield className="h-5 w-5 text-emerald-700 dark:text-emerald-400/90" aria-hidden="true" />
            <span>PrivacyGuard</span>
          </NavLink>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>{item.label}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0 -bottom-[21px] left-0 h-0.5 bg-emerald-700 dark:bg-emerald-500/80"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="pg-btn-lift hidden sm:inline-flex items-center rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 dark:border dark:border-emerald-700/50 dark:bg-[#14533D] dark:text-emerald-50 dark:hover:bg-[#19674C] whitespace-nowrap shrink-0"
            >
              Launch Scanner
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#152922] dark:text-slate-200 dark:hover:bg-[#0B1914] md:hidden"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 dark:border-[#152922] dark:bg-[#06100D] md:hidden">
            <nav className="flex flex-col space-y-1" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-[#134232]/70 dark:text-emerald-200'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#0C1C17]'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="mt-2 w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-600 dark:bg-[#14533D] dark:text-emerald-50"
              >
                Launch Scanner
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* Main Content */}
      <div className="relative z-10 flex min-h-[calc(100vh-4rem)] flex-col">
        {/* Sub-Header Controls Strip (Two-Mode Dark/Light Switcher & Ambient Effects) */}
        <div className="border-b border-slate-200/70 bg-white/60 px-4 py-2.5 dark:border-[#152922] dark:bg-[#060F0C]/80 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400/80" aria-hidden="true" />
              <span>Local-only browser execution · Zero document transmission</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <ThemeModeSwitch theme={theme} onSelect={handleThemeChange} />

              <button
                type="button"
                role="switch"
                aria-checked={effectsEnabled}
                onClick={() => setEffectsEnabled((v) => !v)}
                className={`pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  effectsEnabled
                    ? 'border-emerald-700/30 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/50 dark:bg-[#0D261D] dark:text-emerald-200 dark:hover:bg-[#123327]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#081310] dark:text-slate-400 dark:hover:bg-[#0E201A]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Effects: {effectsEnabled ? 'On' : 'Off'}</span>
              </button>
            </div>
          </div>
        </div>

        <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">{children}</main>

        {/* Quiet Cybersecurity Footer */}
        <footer className="border-t border-slate-200/80 bg-white/70 px-4 py-8 dark:border-[#152922] dark:bg-[#060F0C]/85 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1360px] flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <Shield className="h-4 w-4 text-emerald-700 dark:text-emerald-400/85" aria-hidden="true" />
                <span>PrivacyGuard</span>
              </div>
              <p className="max-w-xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                All document parsing, checksum validation, redaction, and PDF/CSV exports run strictly inside browser memory. Sensitive payloads never touch the backend.
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                <span>Active rules: {activeRuleCount}</span>
                <span aria-hidden="true">·</span>
                <span>Session aliases: {sessionMappingCount}</span>
                <span aria-hidden="true">·</span>
                <span>Zero-transmission mode</span>
              </div>
            </div>
          </div>
        </footer>
      </div>

      {/* Toast Notifications */}
      <div
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2 sm:right-6 sm:bottom-6"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 shadow-lg dark:border-[#1B352C] dark:bg-[#081310] dark:text-slate-100"
          >
            <CheckCircle2
              className={`h-4 w-4 shrink-0 ${
                toast.tone === 'error'
                  ? 'text-rose-600 dark:text-rose-400'
                  : toast.tone === 'success'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-sky-600 dark:text-sky-400'
              }`}
              aria-hidden="true"
            />
            <span>{toast.title}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="ml-2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
