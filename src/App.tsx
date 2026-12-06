import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { DashboardShell } from './components/DashboardShell';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { FacultyDashboardPage } from './pages/FacultyDashboardPage';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { EventManagementPage } from './pages/EventManagementPage';
import { StudentManagementPage } from './pages/StudentManagementPage';
import { EventRegistrationPage } from './pages/EventRegistrationPage';
import { QrAttendancePage } from './pages/QrAttendancePage';
import { ManualAttendancePage } from './pages/ManualAttendancePage';
import { AttendanceReportsPage } from './pages/AttendanceReportsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import {
  fetchAttendance,
  fetchCollegeSettings,
  fetchEvents,
  fetchFaculty,
  fetchNotificationsForUser,
  fetchRegistrations,
  fetchStudents,
} from './services/firestoreService';
import {
  AttendanceRecord,
  CollegeEvent,
  CollegeSettings,
  EventRegistration,
  FacultyRecord,
  NotificationItem,
  PageRoute,
  StudentRecord,
} from './types';

const DEFAULT_SETTINGS: CollegeSettings = {
  collegeName: 'G H Raisoni International Skill Tech University Pune',
  academicSession: '2026-27',
  contactEmail: 'events@campus-attendance.edu.in',
  contactPhone: '+91 20 6728 4900',
  campusAddress: 'Academic Innovation Block, University Campus Road, Pune 411045',
  enableQrAttendance: true,
  enableCodeAttendance: true,
};

function AppContent() {
  const { profile, activeRole, authReady, loading } = useAuth();

  const [currentPage, setCurrentPage] = useState<PageRoute>('landing');
  const [selectedEventContext, setSelectedEventContext] = useState<string | null>(null);

  const [settings, setSettings] = useState<CollegeSettings>(DEFAULT_SETTINGS);
  const [events, setEvents] = useState<CollegeEvent[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [faculty, setFaculty] = useState<FacultyRecord[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [notifications, setNotifications] = useState<(NotificationItem & { readByUser: boolean })[]>(
    []
  );
  const [loadingPublic, setLoadingPublic] = useState(true);

  const loadPublicData = useCallback(async () => {
    setLoadingPublic(true);
    try {
      const [evts, cfg] = await Promise.all([fetchEvents(), fetchCollegeSettings()]);
      setEvents(evts);
      setSettings(cfg);
    } catch (err) {
      console.error('Error loading public catalog:', err);
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  const loadAuthenticatedData = useCallback(async () => {
    if (!authReady || !profile) return;
    const isStaff = profile.role === 'admin' || profile.role === 'faculty';
    try {
      const [evts, cfg, regs, atts, notifs] = await Promise.all([
        fetchEvents(),
        fetchCollegeSettings(),
        fetchRegistrations(isStaff ? undefined : profile.uid),
        fetchAttendance(isStaff ? undefined : profile.uid),
        fetchNotificationsForUser(profile.uid, activeRole),
      ]);
      setEvents(evts);
      setSettings(cfg);
      setRegistrations(regs);
      setAttendance(atts);
      setNotifications(notifs);

      if (isStaff) {
        const [stus, facs] = await Promise.all([fetchStudents(), fetchFaculty()]);
        setStudents(stus);
        setFaculty(facs);
      } else {
        setStudents([]);
        setFaculty([]);
      }
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    }
  }, [authReady, profile, activeRole]);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    if (authReady && profile) {
      void loadAuthenticatedData();
    } else if (authReady && !profile) {
      setRegistrations([]);
      setAttendance([]);
      setNotifications([]);
      setStudents([]);
      setFaculty([]);
    }
  }, [authReady, profile, loadAuthenticatedData]);

  // Redirect authenticated users off auth screens automatically
  useEffect(() => {
    if (authReady && profile && (currentPage === 'login' || currentPage === 'register')) {
      if (activeRole === 'admin') setCurrentPage('admin-dashboard');
      else if (activeRole === 'faculty') setCurrentPage('faculty-dashboard');
      else setCurrentPage('student-dashboard');
    }
  }, [authReady, profile, activeRole, currentPage]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.readByUser).length,
    [notifications]
  );

  const navigate = (page: PageRoute) => {
    const publicPages: PageRoute[] = ['landing', 'login', 'register'];
    if (!publicPages.includes(page) && !profile) {
      setCurrentPage('login');
      return;
    }

    // Role authorization guard
    if (profile) {
      const isStaff = activeRole === 'admin' || activeRole === 'faculty';
      if (
        (page === 'admin-dashboard' && activeRole !== 'admin') ||
        ((page === 'event-management' ||
          page === 'student-management' ||
          page === 'manual-attendance' ||
          page === 'attendance-reports') &&
          !isStaff)
      ) {
        if (activeRole === 'faculty') setCurrentPage('faculty-dashboard');
        else setCurrentPage('student-dashboard');
        return;
      }
    }
    setCurrentPage(page);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 rounded-full border-2 border-blue-600 border-t-transparent animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Loading AttendX...</p>
        </div>
      </div>
    );
  }

  if (currentPage === 'landing') {
    return (
      <LandingPage
        events={events}
        settings={settings}
        loadingEvents={loadingPublic}
        onNavigate={navigate}
        onSelectEventForRegister={(eventId) => {
          setSelectedEventContext(eventId);
          if (profile) navigate('event-registration');
          else navigate('login');
        }}
      />
    );
  }

  if (currentPage === 'login') {
    return <LoginPage onNavigate={navigate} />;
  }

  if (currentPage === 'register') {
    return <RegisterPage onNavigate={navigate} />;
  }

  if (!profile) {
    return <LoginPage onNavigate={navigate} />;
  }

  return (
    <DashboardShell
      currentPage={currentPage}
      onNavigate={navigate}
      unreadNotifications={unreadCount}
      collegeName={settings.collegeName}
    >
      {currentPage === 'admin-dashboard' && (
        <AdminDashboardPage
          events={events}
          students={students}
          faculty={faculty}
          registrations={registrations}
          attendance={attendance}
          onRefresh={loadAuthenticatedData}
          onNavigate={navigate}
        />
      )}

      {currentPage === 'faculty-dashboard' && (
        <FacultyDashboardPage
          events={events}
          registrations={registrations}
          notifications={notifications}
          onNavigate={navigate}
          onSelectEventContext={(id) => setSelectedEventContext(id)}
        />
      )}

      {currentPage === 'student-dashboard' && (
        <StudentDashboardPage
          events={events}
          registrations={registrations}
          attendance={attendance}
          notifications={notifications}
          settings={settings}
          onRefresh={loadAuthenticatedData}
          onNavigate={navigate}
        />
      )}

      {currentPage === 'event-management' && (
        <EventManagementPage
          events={events}
          faculty={faculty}
          onRefresh={loadAuthenticatedData}
        />
      )}

      {currentPage === 'student-management' && (
        <StudentManagementPage
          students={students}
          registrations={registrations}
          attendance={attendance}
          onRefresh={loadAuthenticatedData}
        />
      )}

      {currentPage === 'event-registration' && (
        <EventRegistrationPage
          events={events}
          registrations={registrations}
          initialEventId={selectedEventContext}
          onRefresh={loadAuthenticatedData}
        />
      )}

      {currentPage === 'qr-attendance' && (
        <QrAttendancePage
          events={events}
          registrations={registrations}
          attendance={attendance}
          students={students}
          settings={settings}
          initialEventId={selectedEventContext}
          onRefresh={loadAuthenticatedData}
        />
      )}

      {currentPage === 'manual-attendance' && (
        <ManualAttendancePage
          events={events}
          students={students}
          registrations={registrations}
          attendance={attendance}
          initialEventId={selectedEventContext}
          onRefresh={loadAuthenticatedData}
        />
      )}

      {currentPage === 'attendance-reports' && (
        <AttendanceReportsPage
          events={events}
          students={students}
          registrations={registrations}
          attendance={attendance}
          settings={settings}
          initialEventId={selectedEventContext}
        />
      )}

      {currentPage === 'notifications' && (
        <NotificationsPage
          events={events}
          notifications={notifications}
          onRefresh={loadAuthenticatedData}
        />
      )}

      {currentPage === 'profile' && (
        <ProfilePage
          registrations={registrations}
          attendance={attendance}
          onRefresh={loadAuthenticatedData}
        />
      )}

      {currentPage === 'settings' && (
        <SettingsPage settings={settings} onRefresh={loadAuthenticatedData} />
      )}
    </DashboardShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
