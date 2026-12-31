import React, { useMemo, useState } from 'react';
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  User,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { getInitials } from '../../lib/exportUtils';

export interface NavItem {
  id: string;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords?: string[];
  badge?: number;
}

interface PortalShellProps {
  workspaceLabel: string;
  navItems: NavItem[];
  mobileBottomNavIds?: string[];
  activeView: string;
  onSelectView: (viewId: string) => void;
  children: React.ReactNode;
}

export function PortalShell({
  workspaceLabel,
  navItems,
  mobileBottomNavIds,
  activeView,
  onSelectView,
  children,
}: PortalShellProps) {
  const { session, db, logout, switchActiveRole } = usePortal();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [quickJump, setQuickJump] = useState('');

  const bottomNavItems = useMemo(() => {
    if (mobileBottomNavIds && mobileBottomNavIds.length > 0) {
      return mobileBottomNavIds
        .map((id) => navItems.find((item) => item.id === id))
        .filter((item): item is NavItem => Boolean(item));
    }
    return navItems.slice(0, 4);
  }, [navItems, mobileBottomNavIds]);

  const unreadCount = useMemo(() => {
    if (!db || !session) return 0;
    return db.notifications.filter((n) => n.user_id === session.auth_user_id && !n.is_read).length;
  }, [db, session]);

  const handleQuickJump = (val: string) => {
    setQuickJump(val);
    const q = val.trim().toLowerCase();
    if (!q) return;
    const match = navItems.find(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.keywords?.some((k) => k.toLowerCase().includes(q))
    );
    if (match) {
      onSelectView(match.id);
    }
  };

  const handleNavClick = (id: string) => {
    onSelectView(id);
    setMobileOpen(false);
  };

  const renderSidebarContent = (isMobileDrawer = false) => {
    const isNarrow = collapsed && !isMobileDrawer;
    return (
      <div className="flex flex-col justify-between h-full">
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Header with Official REC Logo (expanded) / Mini R-Torch Logo (collapsed) */}
          <div className={`px-4 pt-4 pb-3.5 border-b border-outline-subtle ${isNarrow ? 'flex flex-col items-center gap-3' : 'flex items-start justify-between gap-2'}`}>
            {!isNarrow ? (
              <div className="flex flex-col gap-1.5 min-w-0">
                <img
                  src="/rec-logo.png"
                  alt="Rajalakshmi Engineering College"
                  className="h-11 w-auto max-w-[190px] object-contain object-left"
                />
                <p className="font-label text-label-sm text-primary tracking-wide">{workspaceLabel}</p>
              </div>
            ) : (
              <img
                src="/rec-mini-logo.png"
                alt="REC"
                className="w-10 h-10 object-contain"
              />
            )}
            {isMobileDrawer ? (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 rounded-md text-on-surface-muted hover:bg-primary-container hover:text-primary shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="p-1.5 rounded-md text-on-surface-muted hover:bg-primary-container hover:text-primary shrink-0 hidden lg:inline-flex"
              >
                {collapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
              </button>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="p-3 flex flex-col gap-1 overflow-y-auto flex-1" aria-label={workspaceLabel}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              const badgeCount = item.id === 'notifications' ? unreadCount : item.badge;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={isNarrow ? item.label : undefined}
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full flex items-center ${isNarrow ? 'justify-center px-0' : 'justify-between px-3.5'} gap-2 py-2.5 rounded-full transition-colors duration-state-change text-left ${
                    isActive
                      ? 'bg-primary text-on-primary font-label text-label-lg'
                      : 'text-on-surface hover:bg-primary-container hover:text-primary font-body text-body-md'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-5 h-5 shrink-0" />
                    {!isNarrow && <span className="truncate">{item.label}</span>}
                  </span>
                  {!isNarrow && Boolean(badgeCount && badgeCount > 0) && (
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold ${
                        isActive ? 'bg-on-primary text-primary' : 'bg-primary text-on-primary'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Role Switcher (multi-role faculty) & Logout */}
        <div className="p-3 border-t border-outline-subtle flex flex-col gap-2">
          {session && session.authorizedRoles.length > 1 && (
            <div className={`flex flex-col gap-1.5 ${isNarrow ? 'items-center' : 'px-1 pb-1'}`}>
              {!isNarrow && (
                <span className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted px-2">
                  Switch Workspace
                </span>
              )}
              <div className={`flex ${isNarrow ? 'flex-col gap-1' : 'gap-1.5'}`}>
                {session.authorizedRoles.map((r) => {
                  const active = session.user.role === r;
                  const short = r === 'coordinator' ? 'Coord' : r === 'reviewer' ? 'Rev' : r.slice(0, 3);
                  return (
                    <button
                      key={r}
                      type="button"
                      title={`Switch to ${r} workspace`}
                      onClick={() => switchActiveRole(r)}
                      className={`${isNarrow ? 'px-2 py-1 text-[10px]' : 'flex-1 px-2.5 py-1.5 text-[11px]'} rounded-full font-label font-bold capitalize transition-colors ${
                        active
                          ? 'bg-primary text-on-primary shadow-sm'
                          : 'bg-primary-container/50 text-primary hover:bg-primary-container'
                      }`}
                    >
                      {isNarrow ? short : r}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className={`w-full flex items-center ${isNarrow ? 'justify-center px-0' : 'px-3.5'} gap-3 py-2.5 rounded-full text-error hover:bg-error-container font-label text-label-lg transition-colors duration-state-change`}
          >
            <LogOut className="w-5 h-5 shrink-0" />
            {!isNarrow && <span>Logout</span>}
          </button>
          {!isNarrow && (
            <p className="text-center font-body text-[10px] text-on-surface-muted pt-1">
              Powered by <span className="font-bold text-primary tracking-wide">ZENTRO NETWORKS</span>
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex bg-surface-canvas text-on-surface">
      {/* Desktop Fixed Sidebar (~285px matching Stitch) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-surface border-r border-outline-subtle h-screen transition-all duration-surface-enter ${
          collapsed ? 'w-[84px]' : 'w-[285px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-on-surface/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[285px] max-w-[85vw] bg-surface h-full shadow-xl z-10">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Right Workspace Shell */}
      <div className="flex-1 min-w-0 flex flex-col pt-16 lg:pt-0 lg:h-screen lg:overflow-y-auto">
        <header className="h-16 bg-surface border-b border-outline-subtle px-3.5 lg:px-6 flex items-center justify-between gap-2.5 fixed top-0 inset-x-0 lg:sticky lg:top-0 z-30">
          <div className="flex items-center gap-2.5 flex-1 max-w-md min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-md text-on-surface hover:bg-primary-container hover:text-primary shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden min-w-0">
              <img src="/rec-mini-logo.png" alt="REC" className="w-7 h-7 object-contain shrink-0" />
              <span className="font-headline text-title-md text-on-surface truncate">{workspaceLabel}</span>
            </div>
            <div className="relative w-full hidden lg:block">
              <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={quickJump}
                onChange={(e) => handleQuickJump(e.target.value)}
                placeholder="Quick jump to page..."
                className="w-full pl-9 pr-3 py-1.5 bg-surface-canvas border border-outline-subtle rounded-md font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((s) => !s)}
              aria-label="Quick jump"
              className="lg:hidden w-9 h-9 rounded-full bg-surface-canvas border border-outline-subtle flex items-center justify-center text-on-surface hover:bg-primary-container hover:text-primary transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectView('notifications')}
              aria-label="Notifications"
              className="relative w-9 h-9 lg:w-10 lg:h-10 rounded-full bg-surface-canvas border border-outline-subtle flex items-center justify-center text-on-surface hover:bg-primary-container hover:text-primary transition-colors"
            >
              <Bell className="w-4 h-4 lg:w-5 lg:h-5" />
              {unreadCount > 0 && (
                <span className="w-2.5 h-2.5 rounded-full bg-primary ring-2 ring-surface absolute top-1.5 right-1.5" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((o) => !o)}
                className="flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-surface border border-outline-subtle hover:bg-surface-canvas transition-colors"
              >
                <span className="w-8 h-8 rounded-full bg-primary text-on-primary font-label text-label-sm flex items-center justify-center shrink-0">
                  {getInitials(session?.user.full_name ?? 'User')}
                </span>
                <span className="font-label text-label-lg text-on-surface hidden sm:inline max-w-[160px] truncate">
                  {session?.user.full_name}
                </span>
                <ChevronDown className="w-4 h-4 text-on-surface-muted hidden sm:inline" />
              </button>

              {profileMenuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setProfileMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-60 bg-surface border border-outline-subtle rounded-md shadow-lg p-1.5 z-30">
                    <div className="px-3 py-2 border-b border-outline-subtle mb-1">
                      <p className="font-label text-label-lg text-on-surface truncate">{session?.user.full_name}</p>
                      <p className="font-mono text-[11px] text-primary truncate">{session?.user.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectView('profile');
                        setProfileMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-sm font-body text-body-md text-on-surface hover:bg-primary-container text-left"
                    >
                      <User className="w-4 h-4" />
                      <span>Profile &amp; Account</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-sm font-body text-body-md text-error hover:bg-error-container text-left"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Logout</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {mobileSearchOpen && (
          <div className="lg:hidden bg-surface border-b border-outline-subtle px-3.5 py-2.5">
            <div className="relative w-full">
              <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={quickJump}
                onChange={(e) => handleQuickJump(e.target.value)}
                placeholder="Quick jump to page..."
                className="w-full pl-9 pr-3 py-1.5 bg-surface-canvas border border-outline-subtle rounded-md font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
              />
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0 overflow-x-hidden p-3 sm:p-5 pb-20 lg:pb-5 flex flex-col gap-4 max-w-[1440px] w-full mx-auto">
          {children}
          <div className="pt-2 pb-1 flex justify-end">
            <p className="font-body text-[11px] text-on-surface-muted">
              Powered by <span className="font-bold text-primary tracking-wide">ZENTRO NETWORKS</span>
            </p>
          </div>
        </main>

        {/* Mobile Bottom Navigation Bar (matching Images 4-11) */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-outline-subtle px-2 py-1.5 grid grid-cols-4 gap-1"
        >
          {bottomNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md transition-colors ${
                  isActive ? 'text-primary font-label font-bold' : 'text-on-surface-muted font-body'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-tight truncate max-w-full">
                  {item.shortLabel ?? item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
