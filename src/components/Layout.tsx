import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { Menu, X, LogOut } from 'lucide-react';
import { GarudaMark } from './GarudaMark';
import { useApp } from '../context/AppContext';
import { GoogleSignInButton } from './GoogleSignInButton';
import { getPlatformRoleLabel, getTopNavItemsForRole } from '../utils/garudaLogic';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isSigningIn, platformRole, signInGoogle, signOutUser } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const isHome = location.pathname === '/';

  const navItems = getTopNavItemsForRole(platformRole);
  const roleLabel = getPlatformRoleLabel(platformRole);

  useEffect(() => {
    setAccountOpen(false);
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [accountOpen]);

  return (
    <div className="min-h-screen bg-gd-bg text-gd-text flex flex-col">
      {/* Minimal monochrome single-row header — strict Top Bar Contract */}
      <header className="h-16 sticky top-0 z-40 bg-[#080809] border-b border-gd-border">
        <div className="h-full w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          {/* Left: Brand */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-full text-gd-text-secondary hover:text-gd-text hover:bg-gd-surface-hover transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link
              to="/"
              className="flex items-center gap-2.5 text-gd-text whitespace-nowrap shrink-0"
            >
              <GarudaMark className="w-8 h-3 text-white shrink-0" />
              <span className="font-display text-[15px] font-semibold tracking-tight">
                Garuda Dynamics
              </span>
            </Link>
          </div>

          {/* Center: Role-gated horizontal navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-1 h-full"
          >
            {navItems.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative h-full inline-flex items-center px-3.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-white'
                      : 'text-gd-text-muted hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>{label}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-3.5 right-3.5 h-[2px] bg-white"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Right: Single account control */}
          <div className="flex items-center shrink-0" ref={accountRef}>
            {isAuthenticated ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen((open) => !open)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  aria-label={`Account menu for ${user.name}`}
                  className="w-9 h-9 rounded-full bg-white text-[#080809] text-xs font-semibold flex items-center justify-center shrink-0 hover:bg-zinc-200 transition-colors"
                >
                  {user.avatarInitials}
                </button>

                {accountOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2.5 w-64 rounded-2xl bg-[#111114] border border-gd-border-strong p-4 space-y-3 shadow-2xl z-50"
                  >
                    <div className="space-y-0.5 pb-3 border-b border-gd-border">
                      <p className="text-sm font-semibold text-white truncate">{user.name}</p>
                      <p className="text-xs text-gd-text-muted truncate">{user.email}</p>
                      <div className="pt-2 flex items-center justify-between text-xs font-mono">
                        <span className="text-gd-text-secondary">{roleLabel}</span>
                        <span className="text-white tabular-nums">
                          {user.rewardBalance.toLocaleString()} pts
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Link
                        to="/dashboard"
                        role="menuitem"
                        onClick={() => setAccountOpen(false)}
                        className="block w-full px-3 py-2 rounded-lg text-xs font-medium text-gd-text-secondary hover:text-white hover:bg-gd-surface-hover transition-colors"
                      >
                        Open dashboard
                      </Link>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          void signOutUser();
                        }}
                        className="w-full inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-gd-text-muted hover:text-white hover:bg-gd-surface-hover transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden sm:block">
                <GoogleSignInButton
                  onClick={() => void signInGoogle()}
                  disabled={isSigningIn}
                  label="Sign in"
                />
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/80"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[82vw] bg-[#080809] border-r border-gd-border flex flex-col h-full z-10">
            <div className="h-16 flex items-center justify-between px-5 border-b border-gd-border">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-2.5 text-gd-text font-semibold"
              >
                <GarudaMark className="w-8 h-3 text-white shrink-0" />
                <span className="font-display text-sm font-semibold">Garuda Dynamics</span>
              </Link>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-full text-gd-text-muted hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav aria-label="Mobile navigation" className="flex-1 py-4 px-3 flex flex-col gap-1 overflow-y-auto">
              <NavLink
                to="/"
                end
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `px-3.5 py-2.5 rounded-full text-sm font-medium transition-colors ${
                    isActive ? 'bg-white/10 text-white' : 'text-gd-text-muted hover:text-white hover:bg-gd-surface'
                  }`
                }
              >
                Home
              </NavLink>
              {navItems.map(({ to, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `px-3.5 py-2.5 rounded-full text-sm font-medium transition-colors ${
                      isActive ? 'bg-white/10 text-white' : 'text-gd-text-muted hover:text-white hover:bg-gd-surface'
                    }`
                  }
                >
                  {label}
                </NavLink>
              ))}
            </nav>

            <div className="p-4 border-t border-gd-border space-y-3">
              {isAuthenticated ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-white text-[#080809] text-xs font-semibold flex items-center justify-center shrink-0">
                      {user.avatarInitials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{user.name}</p>
                      <p className="text-xs text-gd-text-muted truncate">
                        {roleLabel} · {user.rewardBalance.toLocaleString()} pts
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      void signOutUser();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-gd-text-secondary border border-gd-border rounded-full hover:bg-gd-surface hover:text-white transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              ) : (
                <GoogleSignInButton
                  onClick={() => {
                    setDrawerOpen(false);
                    void signInGoogle();
                  }}
                  disabled={isSigningIn}
                  label="Sign in with Google"
                />
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main
        className={
          isHome
            ? 'flex-1 w-full'
            : 'flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10'
        }
      >
        {children}
      </main>

      {/* Quiet horizontal monochrome footer with MSME registration */}
      <footer className="border-t border-gd-border bg-gd-bg">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-gd-text-subtle">
          <div className="flex flex-wrap items-center gap-2.5">
            <GarudaMark className="w-6 h-2.5 text-zinc-400 shrink-0" />
            <span className="text-gd-text-muted font-medium">Garuda Dynamics</span>
            <span aria-hidden="true">·</span>
            <span className="text-zinc-300 font-medium">
              Registered with MSME (Government of India)
            </span>
          </div>
          <p className="font-mono text-[11px] text-gd-text-subtle">
            © {new Date().getFullYear()} Garuda Dynamics
          </p>
        </div>
      </footer>
    </div>
  );
}
