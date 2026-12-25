import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  Calendar,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Download,
  GitBranch,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  PanelLeft,
  PartyPopper,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Store,
  Upload,
  UserCheck,
  Users,
  X,
  LogOut,
} from 'lucide-react';
import type { ApiRole } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useOps } from '../context/OpsContext';
import { MONTH_LIST, MONTHS } from '../data/seedData';
import { formatLeaveDates } from '../utils/dates';

const ROLE_LABEL: Record<ApiRole, string> = {
  VIEWER: 'Viewer (read only)',
  PLANNER: 'Roster Planner',
  MANAGER: 'Operations Manager',
};
import { MonthKey, NavRoute } from '../types/roster';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    state,
    activeRoute,
    setActiveRoute,
    globalSearch,
    setGlobalSearch,
    activeMonthMeta,
    unresolvedConflicts,
    setActiveMonth,
    regenerateRoster,
    publishRoster,
    exportActiveCsv,
    toast,
    dismissToast,
  } = useOps();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'monthly-roster', label: 'Monthly Roster', icon: CalendarDays },
    { id: 'employees', label: 'Employees', icon: Users },
    { id: 'brands', label: 'Brands', icon: Store },
    { id: 'processes', label: 'Processes', icon: GitBranch },
    { id: 'pods', label: 'Operational Pods', icon: Boxes },
    { id: 'assignments', label: 'Assignments', icon: UserCheck },
    { id: 'leave-management', label: 'Leave Management', icon: CalendarOff },
    { id: 'holidays', label: 'Holidays', icon: PartyPopper },
    { id: 'coverage-rules', label: 'Coverage Rules', icon: SlidersHorizontal },
    {
      id: 'conflict-center',
      label: 'Conflict Center',
      icon: AlertTriangle,
      badge: unresolvedConflicts.length,
    },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleNav = (id: NavRoute) => {
    setActiveRoute(id);
    setMobileOpen(false);
  };

  const auth = useAuth();
  const signedIn = auth?.auth.status === 'signed-in' ? auth.auth.user : null;
  const userName = signedIn?.display_name ?? state.settings.managerName;
  const userRole = signedIn ? ROLE_LABEL[signedIn.role] : state.settings.managerRole;
  const initials = userName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const searchPlaceholder =
    activeRoute === 'monthly-roster'
      ? 'Filter employee by name or ID...'
      : 'Search employees, brands, pods...';

  const pendingLeaves = state.leaves.filter((lv) => lv.status === 'Pending');

  return (
    <div className="min-h-screen flex bg-surface">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-sidebar/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Collapsible Dark Slate Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 lg:sticky lg:top-0 lg:h-screen shrink-0 bg-sidebar text-on-sidebar border-r border-sidebar-border flex flex-col transition-all duration-200 ease-out ${
          mobileOpen ? 'translate-x-0 w-[240px]' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'lg:w-[68px]' : 'lg:w-[240px]'}`}
      >
        {/* Brand Header */}
        <div className="h-16 px-gutter-lg flex items-center justify-between border-b border-sidebar-border shrink-0">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            title={`ShiftNest – Smart Workforce Management (${state.settings.organizationName})`}
            className="flex items-center gap-gutter-sm overflow-hidden text-left cursor-pointer"
          >
            <div className="w-8 h-8 rounded bg-primary-container flex items-center justify-center shrink-0">
              <LayoutGrid className="w-[18px] h-[18px] text-on-primary" />
            </div>
            {(!collapsed || mobileOpen) && (
              <div className="flex flex-col whitespace-nowrap">
                <span className="font-title text-title-md text-on-sidebar leading-tight">ShiftNest</span>
                <span className="font-label text-label-sm text-sidebar-muted">Smart Workforce Management</span>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex w-7 h-7 rounded items-center justify-center text-sidebar-muted hover:text-on-sidebar hover:bg-sidebar-active transition-colors cursor-pointer shrink-0"
          >
            <PanelLeft className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="flex lg:hidden w-7 h-7 rounded items-center justify-center text-sidebar-muted hover:text-on-sidebar hover:bg-sidebar-active transition-colors cursor-pointer"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Primary Navigation"
          className="flex-1 py-gutter-md px-gutter-sm flex flex-col gap-1 overflow-y-auto"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            const showLabel = !collapsed || mobileOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                title={collapsed && !mobileOpen ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center ${
                  showLabel ? 'justify-between px-gutter-md' : 'justify-center px-2'
                } py-gutter-sm rounded transition-colors duration-120 cursor-pointer relative ${
                  isActive
                    ? 'bg-primary-container text-on-primary'
                    : 'text-sidebar-muted hover:text-on-sidebar hover:bg-sidebar-active'
                }`}
              >
                <div className="flex items-center gap-gutter-md min-w-0">
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  {showLabel && (
                    <span className="font-label text-label-lg whitespace-nowrap truncate">
                      {item.label}
                    </span>
                  )}
                </div>
                {showLabel && typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-error text-on-error font-label text-label-sm tabular-nums shrink-0">
                    {item.badge}
                  </span>
                )}
                {!showLabel && typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-error" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-gutter-md border-t border-sidebar-border shrink-0">
          <div className={`flex items-center gap-gutter-sm ${collapsed && !mobileOpen ? 'justify-center' : ''}`}>
            <div className="w-8 h-8 rounded-full bg-sidebar-active flex items-center justify-center text-on-sidebar font-label text-label-md shrink-0">
              {initials}
            </div>
            {(!collapsed || mobileOpen) && (
              <div className="flex flex-col overflow-hidden whitespace-nowrap">
                <span className="font-label text-label-md text-on-sidebar truncate">
                  {userName}
                </span>
                <span className="font-label text-label-sm text-sidebar-muted truncate">
                  {userRole}
                </span>
              </div>
            )}
            {signedIn && (!collapsed || mobileOpen) && (
              <button
                type="button"
                onClick={() => void auth?.logout()}
                title="Sign out"
                aria-label="Sign out"
                className="ml-auto p-1.5 rounded text-sidebar-muted hover:text-on-sidebar hover:bg-sidebar-active cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 bg-surface">
        {/* Sticky Top Header */}
        <header className="h-16 px-4 lg:px-page-margin bg-surface border-b border-outline-variant flex items-center justify-between gap-gutter-md lg:gap-gutter-lg sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-gutter-sm min-w-0 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-outline-variant text-on-surface-variant hover:bg-surface-container-low cursor-pointer shrink-0"
            >
              <Menu className="w-[18px] h-[18px]" />
            </button>

            <div className="relative flex items-center w-full max-w-80">
              <Search
                aria-hidden="true"
                className="w-[16px] h-[16px] text-outline absolute left-3 pointer-events-none"
              />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label="Global search"
                className="w-full pl-9 pr-gutter-md py-gutter-sm rounded border border-outline-variant bg-surface-container-low text-on-surface font-body text-body-md placeholder:text-outline focus:bg-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-gutter-sm lg:gap-gutter-md shrink-0">
            {/* Month Selector */}
            <div className="hidden sm:flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface-container-low h-9">
              <Calendar className="w-[15px] h-[15px] text-on-surface-variant shrink-0" />
              <select
                value={state.activeMonth}
                onChange={(e) => setActiveMonth(e.target.value as MonthKey)}
                aria-label="Current month"
                className="bg-transparent border-0 p-0 pr-1 font-label text-label-md text-on-surface focus:ring-0 focus:outline-none cursor-pointer"
              >
                {MONTH_LIST.map((key) => (
                  <option key={key} value={key}>
                    {MONTHS[key].label}
                  </option>
                ))}
              </select>
            </div>

            {/* Contextual Monthly Roster buttons */}
            {activeRoute === 'monthly-roster' && (
              <>
                <button
                  type="button"
                  onClick={exportActiveCsv}
                  className="hidden md:inline-flex items-center gap-1.5 px-gutter-md h-9 rounded bg-surface border border-outline-variant text-on-surface font-label text-label-md hover:bg-surface-container-low transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-[15px] h-[15px]" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => publishRoster()}
                  className="hidden sm:inline-flex items-center gap-1.5 px-gutter-md h-9 rounded bg-surface border border-outline-variant text-on-surface font-label text-label-md hover:bg-surface-container-low transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Upload className="w-[15px] h-[15px] text-success" />
                  <span>Publish Roster</span>
                </button>
              </>
            )}

            {/* Notifications (shown on non-roster or compactly) */}
            {activeRoute !== 'monthly-roster' && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label="Notifications"
                  className="relative inline-flex items-center justify-center w-9 h-9 rounded bg-surface border border-outline-variant text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors cursor-pointer shrink-0"
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {(unresolvedConflicts.length > 0 || pendingLeaves.length > 0) && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-error" />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-surface border border-outline-variant rounded-md shadow-lg overflow-hidden z-50">
                    <div className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
                      <span className="font-title text-title-md text-on-surface">
                        Operations Alerts
                      </span>
                      <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                        {unresolvedConflicts.length + pendingLeaves.length} open
                      </span>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-outline-variant">
                      {unresolvedConflicts.map((cf) => (
                        <button
                          key={cf.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            setActiveRoute('conflict-center');
                          }}
                          className="w-full text-left px-gutter-lg py-gutter-md hover:bg-surface-container-low transition-colors cursor-pointer"
                        >
                          <p className="font-label text-label-md text-error font-semibold">
                            {cf.brandName} · {cf.severity}
                          </p>
                          <p className="font-body text-body-md text-on-surface-variant mt-0.5 line-clamp-2">
                            {cf.reason}
                          </p>
                        </button>
                      ))}
                      {pendingLeaves.map((lv) => {
                        const emp = state.employees.find((e) => e.id === lv.employeeId);
                        return (
                          <button
                            key={lv.id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              setActiveRoute('leave-management');
                            }}
                            className="w-full text-left px-gutter-lg py-gutter-md hover:bg-surface-container-low transition-colors cursor-pointer"
                          >
                            <p className="font-label text-label-md text-warning font-semibold">
                              Pending Leave · {emp?.name || lv.employeeId}
                            </p>
                            <p className="font-body text-body-md text-on-surface-variant mt-0.5">
                              {formatLeaveDates(lv)} — {lv.reason}
                            </p>
                          </button>
                        );
                      })}
                      {unresolvedConflicts.length === 0 && pendingLeaves.length === 0 && (
                        <div className="px-gutter-lg py-6 text-center">
                          <CheckCircle2 className="w-6 h-6 text-success mx-auto mb-1.5" />
                          <p className="font-body text-body-md text-on-surface-variant">
                            All caught up for {activeMonthMeta.label}.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Primary CTA */}
            {activeRoute === 'monthly-roster' ? (
              <button
                type="button"
                onClick={() => regenerateRoster()}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg h-9 rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-[16px] h-[16px]" />
                <span className="hidden sm:inline">Generate Monthly Roster</span>
                <span className="sm:hidden">Generate</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveRoute('monthly-roster')}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg h-9 rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-[16px] h-[16px]" />
                <span className="hidden sm:inline">Generate Roster</span>
                <span className="sm:hidden">Roster</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 flex flex-col min-w-0">{children}</main>
      </div>

      {/* Transient Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-md border shadow-lg max-w-sm ${
            toast.tone === 'error'
              ? 'bg-error-container border-error/20 text-on-error-container'
              : toast.tone === 'warning'
              ? 'bg-warning-container border-warning/20 text-on-warning-container'
              : toast.tone === 'info'
              ? 'bg-info-container border-info/20 text-on-info-container'
              : 'bg-sidebar border-sidebar-border text-on-sidebar'
          }`}
        >
          <span className="font-label text-label-md">{toast.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
