import React, { useMemo } from 'react';
import { Bell, Calendar, CheckCircle2, ClipboardCheck, Download, QrCode, UserPen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { cancelRegistration } from '../services/firestoreService';
import {
  AttendanceRecord,
  CollegeEvent,
  CollegeSettings,
  EventRegistration,
  NotificationItem,
  PageRoute,
} from '../types';
import { downloadAttendanceSlipPdf } from '../utils/attendancePass';
import { formatDateTime } from '../utils/crypto';
import { OFFICIAL_COLLEGE_NAME } from '../utils/validation';

interface StudentDashboardPageProps {
  events: CollegeEvent[];
  registrations: EventRegistration[];
  attendance: AttendanceRecord[];
  notifications: (NotificationItem & { readByUser: boolean })[];
  settings?: CollegeSettings;
  onRefresh: () => Promise<void>;
  onNavigate: (page: PageRoute) => void;
}

export function StudentDashboardPage({
  events,
  registrations,
  attendance,
  notifications,
  settings,
  onRefresh,
  onNavigate,
}: StudentDashboardPageProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const myRegistrations = useMemo(
    () => registrations.filter((r) => r.studentUid === profile?.uid && r.status === 'registered'),
    [registrations, profile?.uid]
  );

  const myAttendance = useMemo(() => {
    const profileIstu = (profile?.rollNumber || '').trim().toUpperCase();
    return attendance.filter(
      (a) =>
        a.studentUid === profile?.uid ||
        (profileIstu.length > 0 && a.rollNumber.trim().toUpperCase() === profileIstu)
    );
  }, [attendance, profile?.uid, profile?.rollNumber]);

  const presentCount = useMemo(
    () => myAttendance.filter((a) => a.status === 'present').length,
    [myAttendance]
  );

  const attendanceRate =
    myRegistrations.length > 0 ? Math.round((presentCount / myRegistrations.length) * 100) : 0;

  const upcomingEvents = useMemo(
    () => events.filter((e) => e.status === 'upcoming' || e.status === 'ongoing').slice(0, 4),
    [events]
  );

  const eventVenueMap = useMemo(() => {
    const map = new Map<string, string>();
    events.forEach((e) => map.set(e.id, e.venue));
    return map;
  }, [events]);

  const handleDownloadSlip = (record: AttendanceRecord) => {
    const regMatch = myRegistrations.find((r) => r.eventId === record.eventId);
    downloadAttendanceSlipPdf({
      record,
      studentName: profile?.name || record.studentName,
      division: profile?.division || regMatch?.division || '—',
      venue: eventVenueMap.get(record.eventId) || regMatch?.eventVenue,
      collegeName: settings?.collegeName || OFFICIAL_COLLEGE_NAME,
      academicSession: settings?.academicSession,
    });
    showToast('Verified attendance slip downloaded', 'success');
  };

  const handleCancel = async (reg: EventRegistration) => {
    if (!profile) return;
    try {
      await cancelRegistration(reg, profile.uid);
      showToast('Registration cancelled', 'info');
      await onRefresh();
    } catch (err) {
      showToast('Unable to cancel', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Welcome, {profile?.name}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {profile?.rollNumber} · {profile?.department} · {profile?.academicYear}
            {profile?.division ? ` · Div ${profile.division}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
          >
            <UserPen className="w-4 h-4" />
            Edit Profile
          </button>
          <button
            type="button"
            onClick={() => onNavigate('event-registration')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
          >
            <ClipboardCheck className="w-4 h-4" />
            Browse Events
          </button>
          <button
            type="button"
            onClick={() => onNavigate('qr-attendance')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-semibold hover:from-blue-700 hover:to-violet-700 whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            3-Step Check-In &amp; Pass
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Registered Events</p>
          <p className="mt-2 text-2xl font-display font-bold text-blue-600 tabular-nums">
            {myRegistrations.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Events Attended</p>
          <p className="mt-2 text-2xl font-display font-bold text-violet-600 tabular-nums">
            {presentCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
          <p className="mt-2 text-2xl font-display font-bold text-emerald-700 tabular-nums">
            {attendanceRate}%
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Upcoming on Campus</p>
          <p className="mt-2 text-2xl font-display font-bold text-slate-900 tabular-nums">
            {upcomingEvents.length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Registered Events */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Your Registered Events
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('event-registration')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Find More Events
            </button>
          </div>
          {myRegistrations.length === 0 ? (
            <div className="py-10 text-center">
              <Calendar className="w-9 h-9 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600">You have not registered for any events yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('event-registration')}
                className="mt-3 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
              >
                Explore Upcoming Events
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {myRegistrations.map((reg) => {
                const attended = myAttendance.find(
                  (a) => a.eventId === reg.eventId && a.status === 'present'
                );
                const markedAbsent = myAttendance.find(
                  (a) => a.eventId === reg.eventId && a.status === 'absent'
                );
                return (
                  <div
                    key={reg.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs text-slate-500">
                        {reg.eventCategory} · <span className="tabular-nums">{reg.eventDate}</span> · {reg.eventVenue}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">
                        {reg.eventTitle}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {attended ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            Present ({attended.method.toUpperCase()})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDownloadSlip(attended)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Slip
                          </button>
                        </>
                      ) : markedAbsent ? (
                        <span className="text-xs font-semibold text-red-600">
                          Marked Absent
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onNavigate('qr-attendance')}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap"
                          >
                            Check In
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancel(reg)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Recent Notifications
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View All
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No notifications yet.</p>
          ) : (
            <div className="space-y-3">
              {notifications.slice(0, 4).map((n) => (
                <div key={n.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Attendance History & Verified Slips */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Personal Attendance History &amp; Passes
            </h2>
            <p className="text-xs text-slate-500">
              Download an official verified attendance slip (PDF) for any seminar or workshop you attended.
            </p>
          </div>
        </div>
        {myAttendance.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            Your verified attendance records will appear here after you check in at events.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-2.5 pr-3">Event &amp; Event ID</th>
                  <th className="py-2.5 px-2">Date</th>
                  <th className="py-2.5 px-2">Method</th>
                  <th className="py-2.5 px-2">Status</th>
                  <th className="py-2.5 px-2">Verification Details</th>
                  <th className="py-2.5 px-2">Recorded Time</th>
                  <th className="py-2.5 pl-2 text-right">Pass</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myAttendance.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 pr-3">
                      <span className="font-semibold text-slate-900 block">{a.eventTitle}</span>
                      <span className="text-[11px] font-mono text-slate-500">{a.eventId}</span>
                    </td>
                    <td className="py-3 px-2 text-slate-600 tabular-nums whitespace-nowrap">{a.eventDate}</td>
                    <td className="py-3 px-2 font-mono uppercase text-slate-700">{a.method}</td>
                    <td className="py-3 px-2">
                      <span
                        className={`font-semibold ${
                          a.status === 'present' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {a.status === 'present' ? 'Present' : 'Absent'}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-slate-600">
                      {a.verifiedDistanceMeters !== undefined
                        ? `${a.verifiedDistanceMeters}m · `
                        : ''}
                      {a.verificationNote || '—'}
                    </td>
                    <td className="py-3 px-2 text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(a.markedAt)}
                    </td>
                    <td className="py-3 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownloadSlip(a)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Slip PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

