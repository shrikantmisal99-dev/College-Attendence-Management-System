import React, { useState } from 'react';
import {
  Bell,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  FileBarChart2,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Settings,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PageRoute, UserRole } from '../types';

interface DashboardShellProps {
  currentPage: PageRoute;
  onNavigate: (page: PageRoute) => void;
  unreadNotifications: number;
  collegeName: string;
  children: React.ReactNode;
}

interface NavItem {
  id: PageRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'admin-dashboard', label: 'Admin Dashboard', icon: LayoutDashboard, roles: ['admin'] },
  { id: 'faculty-dashboard', label: 'Faculty Dashboard', icon: LayoutDashboard, roles: ['faculty'] },
  { id: 'student-dashboard', label: 'Student Dashboard', icon: LayoutDashboard, roles: ['student'] },
  { id: 'event-management', label: 'Event Management', icon: CalendarDays, roles: ['admin', 'faculty'] },
  { id: 'student-management', label: 'Student Directory', icon: Users, roles: ['admin', 'faculty'] },
  { id: 'event-registration', label: 'Explore & Register', icon: ClipboardCheck, roles: ['student', 'admin'] },
  { id: 'qr-attendance', label: 'QR & Code Check-In', icon: QrCode, roles: ['admin', 'faculty', 'student'] },
  { id: 'manual-attendance', label: 'Manual Attendance', icon: CheckSquare, roles: ['admin', 'faculty'] },
  { id: 'attendance-reports', label: 'Attendance Reports', icon: FileBarChart2, roles: ['admin', 'faculty'] },
  { id: 'notifications', label: 'Notifications', icon: Bell, roles: ['admin', 'faculty', 'student'] },
  { id: 'profile', label: 'My Profile', icon: UserCircle, roles: ['admin', 'faculty', 'student'] },
  { id: 'settings', label: 'Settings', icon: Settings, roles: ['admin', 'faculty', 'student'] },
];

const PAGE_TITLES: Record<PageRoute, string> = {
  landing: 'Home',
  login: 'Sign In',
  register: 'Register',
  'admin-dashboard': 'Admin Dashboard',
  'faculty-dashboard': 'Faculty Dashboard',
  'student-dashboard': 'Student Dashboard',
  'event-management': 'Event Management',
  'student-management': 'Student Directory',
  'event-registration': 'Event Registration',
  'qr-attendance': 'QR & Code Attendance',
  'manual-attendance': 'Manual Attendance',
  'attendance-reports': 'Attendance Reports',
  notifications: 'Notifications',
  profile: 'User Profile',
  settings: 'Settings',
};

export function DashboardShell({
  currentPage,
  onNavigate,
  unreadNotifications,
  collegeName,
  children,
}: DashboardShellProps) {
  const { profile, activeRole, setActiveRole, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(activeRole));

  const handleRoleSwitch = (role: UserRole) => {
    setActiveRole(role);
    if (role === 'admin') onNavigate('admin-dashboard');
    else if (role === 'faculty') onNavigate('faculty-dashboard');
    else onNavigate('student-dashboard');
    setSidebarOpen(false);
  };

  const handleNavClick = (page: PageRoute) => {
    onNavigate(page);
    setSidebarOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100">
      <div className="px-5 py-5 border-b border-slate-800/80 flex items-center justify-between">
        <button
          type="button"
          onClick={() => handleNavClick('landing')}
          className="flex items-center gap-3 text-left group"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center text-white shadow-sm shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="font-display font-bold text-sm tracking-tight text-white block truncate">
              AttendX
            </span>
            <span className="text-[11px] text-slate-400 block truncate">
              Event & Attendance Portal
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {profile?.role === 'admin' && (
        <div className="px-4 pt-4 pb-2">
          <div className="text-[11px] font-medium text-slate-400 mb-2 px-1">
            Role Workspace View
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
            {(['admin', 'faculty', 'student'] as UserRole[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleRoleSwitch(r)}
                className={`py-1.5 px-2 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  activeRole === r
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'notifications' && unreadNotifications > 0 && (
                <span className="ml-2 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-violet-500/30 text-violet-100 tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 space-y-2">
        <button
          type="button"
          onClick={() => handleNavClick('landing')}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
        >
          <Home className="w-4 h-4 shrink-0" />
          Public Landing Page
        </button>
        <div className="flex items-center gap-2 px-2 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
          <button
            type="button"
            onClick={() => handleNavClick('profile')}
            className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-lg hover:bg-slate-800/70 p-1 transition-colors"
            title="Modify account details"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-300 flex items-center justify-center text-xs font-bold shrink-0">
              {profile?.name?.slice(0, 2).toUpperCase() || 'CU'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{profile?.name}</p>
              <p className="text-[11px] text-slate-400 capitalize truncate">
                {profile?.role} · Edit details
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => void logout().then(() => onNavigate('landing'))}
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="truncate max-w-[160px] sm:max-w-md lg:max-w-lg">{collegeName}</span>
                <span aria-hidden="true">/</span>
                <span className="text-slate-900 font-medium whitespace-nowrap">
                  {PAGE_TITLES[currentPage]}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('notifications')}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              aria-label="Open notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-violet-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('qr-attendance')}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4" />
              <span className="hidden sm:inline">
                {activeRole === 'student' ? 'Check In' : 'Run Session'}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
