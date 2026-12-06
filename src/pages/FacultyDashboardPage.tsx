import React, { useMemo, useState } from 'react';
import { Bell, CheckSquare, FileBarChart2, QrCode, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  CollegeEvent,
  EventRegistration,
  NotificationItem,
  PageRoute,
} from '../types';

interface FacultyDashboardPageProps {
  events: CollegeEvent[];
  registrations: EventRegistration[];
  notifications: (NotificationItem & { readByUser: boolean })[];
  onNavigate: (page: PageRoute) => void;
  onSelectEventContext: (eventId: string) => void;
}

export function FacultyDashboardPage({
  events,
  registrations,
  notifications,
  onNavigate,
  onSelectEventContext,
}: FacultyDashboardPageProps) {
  const { profile } = useAuth();
  const [scope, setScope] = useState<'assigned' | 'all'>('all');
  const [viewingEventRegs, setViewingEventRegs] = useState<CollegeEvent | null>(null);

  const displayedEvents = useMemo(() => {
    if (scope === 'all') return events;
    return events.filter(
      (e) =>
        e.coordinatorId === profile?.uid ||
        e.createdBy === profile?.uid ||
        e.coordinatorName.toLowerCase() === (profile?.name || '').toLowerCase()
    );
  }, [events, scope, profile]);

  const metrics = useMemo(() => {
    const totalReg = displayedEvents.reduce((acc, e) => acc + e.registeredCount, 0);
    const totalPresent = displayedEvents.reduce((acc, e) => acc + e.presentCount, 0);
    const avgTurnout = totalReg > 0 ? Math.round((totalPresent / totalReg) * 100) : 0;
    return {
      eventCount: displayedEvents.length,
      totalReg,
      totalPresent,
      avgTurnout,
    };
  }, [displayedEvents]);

  const modalRegistrations = useMemo(() => {
    if (!viewingEventRegs) return [];
    return registrations.filter(
      (r) => r.eventId === viewingEventRegs.id && r.status === 'registered'
    );
  }, [viewingEventRegs, registrations]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Faculty Coordinator Portal
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage event check-ins, inspect registered rosters, and export attendance sheets.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setScope('assigned')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              scope === 'assigned' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Assigned Events
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              scope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            All Campus Events
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Active Events</p>
          <p className="mt-2 text-2xl font-display font-bold text-slate-900 tabular-nums">
            {metrics.eventCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Registered Students</p>
          <p className="mt-2 text-2xl font-display font-bold text-blue-600 tabular-nums">
            {metrics.totalReg}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Verified Present</p>
          <p className="mt-2 text-2xl font-display font-bold text-violet-600 tabular-nums">
            {metrics.totalPresent}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Average Turnout</p>
          <p className="mt-2 text-2xl font-display font-bold text-emerald-700 tabular-nums">
            {metrics.avgTurnout}%
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Assigned Events List */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              {scope === 'assigned' ? 'Your Assigned Events' : 'Campus Events Queue'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('event-management')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Manage Events
            </button>
          </div>

          {displayedEvents.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600">
                No events assigned directly to your profile yet.
              </p>
              <button
                type="button"
                onClick={() => setScope('all')}
                className="mt-3 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
              >
                Show All Campus Events
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {displayedEvents.map((ev) => (
                <div key={ev.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-violet-700">{ev.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{ev.date} ({ev.startTime})</span>
                      <span aria-hidden="true">·</span>
                      <span>{ev.venue}</span>
                    </div>
                    <h3 className="font-display font-bold text-slate-900 text-base mt-1 truncate">
                      {ev.title}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 tabular-nums">
                      Registered: {ev.registeredCount}/{ev.maxCapacity} · Present: {ev.presentCount} · Coordinator: {ev.coordinatorName}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectEventContext(ev.id);
                        onNavigate('qr-attendance');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Run Session
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewingEventRegs(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5" />
                      Roster
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectEventContext(ev.id);
                        onNavigate('manual-attendance');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 whitespace-nowrap"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectEventContext(ev.id);
                        onNavigate('attendance-reports');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <FileBarChart2 className="w-3.5 h-3.5" />
                      Report
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notifications Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-violet-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Faculty Notifications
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
            <p className="text-xs text-slate-500 py-8 text-center">No recent notifications.</p>
          ) : (
            <div className="space-y-3">
              {notifications.slice(0, 5).map((n) => (
                <div key={n.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Registered Students Modal */}
      {viewingEventRegs && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Registered Students
                </h3>
                <p className="text-xs text-slate-500">
                  {viewingEventRegs.title} · {modalRegistrations.length} confirmed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEventRegs(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              {modalRegistrations.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">
                  No students have registered for this event yet.
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="py-2 pr-3">ISTU No.</th>
                      <th className="py-2 px-2">Student Name</th>
                      <th className="py-2 px-2">Division</th>
                      <th className="py-2 px-2">Department</th>
                      <th className="py-2 pl-2">Year</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {modalRegistrations.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-mono text-slate-800">{r.rollNumber}</td>
                        <td className="py-2.5 px-2 font-medium text-slate-900">{r.studentName}</td>
                        <td className="py-2.5 px-2 font-mono text-slate-700">{r.division || '—'}</td>
                        <td className="py-2.5 px-2 text-slate-600">{r.department}</td>
                        <td className="py-2.5 pl-2 text-slate-600">{r.academicYear || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
