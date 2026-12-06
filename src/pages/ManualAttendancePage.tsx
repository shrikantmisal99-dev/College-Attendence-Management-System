import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Search, Unlock, UserCheck, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import {
  finalizeEventAttendance,
  markManualAttendance,
  reopenEventAttendance,
} from '../services/firestoreService';
import {
  AttendanceRecord,
  AttendanceStatus,
  CollegeEvent,
  DEPARTMENTS,
  EventRegistration,
  StudentRecord,
} from '../types';
import { getFlagReason, resolveStudentDivision } from '../utils/attendancePass';

interface ManualAttendancePageProps {
  events: CollegeEvent[];
  students: StudentRecord[];
  registrations: EventRegistration[];
  attendance: AttendanceRecord[];
  initialEventId?: string | null;
  onRefresh: () => Promise<void>;
}

type StatusTab = 'all' | 'present' | 'absent' | 'flagged';

export function ManualAttendancePage({
  events,
  students,
  registrations,
  attendance,
  initialEventId,
  onRefresh,
}: ManualAttendancePageProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [selectedEventId, setSelectedEventId] = useState<string>(
    () => initialEventId || events[0]?.id || ''
  );
  const [rosterSource, setRosterSource] = useState<'registered' | 'directory'>('registered');
  const [statusTab, setStatusTab] = useState<StatusTab>('all');
  const [search, setSearch] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || events[0] || null,
    [events, selectedEventId]
  );

  const attendanceLookup = useMemo(() => {
    const byUid = new Map<string, AttendanceRecord>();
    const byRoll = new Map<string, AttendanceRecord>();
    if (!selectedEvent) return { byUid, byRoll };
    attendance
      .filter((a) => a.eventId === selectedEvent.id)
      .forEach((a) => {
        byUid.set(a.studentUid, a);
        if (a.rollNumber) {
          byRoll.set(a.rollNumber.trim().toUpperCase(), a);
        }
      });
    return { byUid, byRoll };
  }, [attendance, selectedEvent]);

  const findAttendance = (studentUid: string, rollNumber: string): AttendanceRecord | undefined => {
    const cleanRoll = rollNumber.trim().toUpperCase();
    return (
      (cleanRoll ? attendanceLookup.byRoll.get(cleanRoll) : undefined) ||
      attendanceLookup.byUid.get(studentUid)
    );
  };

  const baseRoster = useMemo(() => {
    if (!selectedEvent) return [];
    const rawList =
      rosterSource === 'registered'
        ? registrations
            .filter((r) => r.eventId === selectedEvent.id && r.status === 'registered')
            .map((r) => ({
              studentUid: r.studentUid,
              studentName: r.studentName,
              rollNumber: r.rollNumber,
              department: r.department,
              academicYear: r.academicYear || 'First Year',
              division: resolveStudentDivision(
                r.studentUid,
                r.rollNumber,
                registrations,
                students,
                r.division
              ),
            }))
        : students.map((s) => ({
            studentUid: s.userId || s.id,
            studentName: s.name,
            rollNumber: s.rollNumber,
            department: s.department,
            academicYear: s.academicYear,
            division: s.division ? s.division.toUpperCase() : '—',
          }));

    const q = search.trim().toLowerCase();
    const divQ = divisionFilter.trim().toUpperCase();

    return rawList.filter((item) => {
      const matchesQ =
        !q ||
        item.studentName.toLowerCase().includes(q) ||
        item.rollNumber.toLowerCase().includes(q);
      const matchesDiv = !divQ || item.division.toUpperCase().includes(divQ);
      const matchesDept = deptFilter === 'all' || item.department === deptFilter;
      return matchesQ && matchesDiv && matchesDept;
    });
  }, [selectedEvent, rosterSource, registrations, students, search, divisionFilter, deptFilter]);

  const statusCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let flagged = 0;
    baseRoster.forEach((item) => {
      const rec = findAttendance(item.studentUid, item.rollNumber);
      if (!rec) return;
      if (rec.status === 'present') present += 1;
      if (rec.status === 'absent') absent += 1;
      if (getFlagReason(rec, selectedEvent || undefined)) flagged += 1;
    });
    return { all: baseRoster.length, present, absent, flagged };
  }, [baseRoster, attendanceLookup, selectedEvent]);

  const rosterRows = useMemo(() => {
    if (statusTab === 'all') return baseRoster;
    return baseRoster.filter((item) => {
      const rec = findAttendance(item.studentUid, item.rollNumber);
      if (!rec) return false;
      if (statusTab === 'present') return rec.status === 'present';
      if (statusTab === 'absent') return rec.status === 'absent';
      return Boolean(getFlagReason(rec, selectedEvent || undefined));
    });
  }, [baseRoster, attendanceLookup, statusTab, selectedEvent]);

  const handleMark = async (
    row: {
      studentUid: string;
      studentName: string;
      rollNumber: string;
      department: string;
      academicYear: string;
    },
    status: AttendanceStatus
  ) => {
    if (!profile || !selectedEvent) return;
    setBusyKey(row.studentUid);
    try {
      await markManualAttendance(selectedEvent, row, status, profile.uid);
      showToast(`${row.studentName} marked ${status}`, status === 'present' ? 'success' : 'info');
      await onRefresh();
    } catch (err) {
      showToast('Unable to update attendance', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCloseAndMarkAbsent = async () => {
    if (!profile || !selectedEvent) return;
    setBusyKey('bulk');
    try {
      const result = await finalizeEventAttendance(selectedEvent, profile.uid);
      showToast(
        'Check-In Closed & Roster Finalized',
        'success',
        result.absentCount > 0
          ? `Marked ${result.absentCount} unchecked registered student(s) as Absent and locked late remote check-ins.`
          : 'All registered students already had attendance recorded; late remote check-ins are now locked.'
      );
      await onRefresh();
    } catch (err) {
      showToast('Finalization failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyKey(null);
    }
  };

  const handleReopenCheckIn = async () => {
    if (!selectedEvent) return;
    setBusyKey('reopen');
    try {
      await reopenEventAttendance(selectedEvent.id);
      showToast('Check-in reopened', 'info', 'Students inside the venue geofence can now check in again.');
      await onRefresh();
    } catch (err) {
      showToast('Unable to reopen check-in', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Manual Attendance Roster
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Verify physical hall presence on the roster, filter by division or status, or close check-in to mark remaining students Absent.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {selectedEvent?.attendanceClosed || selectedEvent?.finalized || selectedEvent?.locked ? (
            <button
              type="button"
              disabled={busyKey === 'reopen'}
              onClick={handleReopenCheckIn}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100 whitespace-nowrap"
            >
              <Unlock className="w-4 h-4" />
              {busyKey === 'reopen' ? 'Reopening...' : 'Reopen Check-In'}
            </button>
          ) : (
            <button
              type="button"
              disabled={busyKey === 'bulk' || !selectedEvent}
              onClick={handleCloseAndMarkAbsent}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <UserCheck className="w-4 h-4" />
              {busyKey === 'bulk' ? 'Finalizing...' : 'Close Check-In & Mark Remaining Absent'}
            </button>
          )}
        </div>
      </div>

      {(selectedEvent?.attendanceClosed || selectedEvent?.finalized || selectedEvent?.locked) && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <div>
            <span className="font-semibold">Check-In Closed &amp; Locked for {selectedEvent.title}.</span>{' '}
            Unchecked registered students have been recorded as Absent and late remote check-ins are blocked. Staff can still adjust individual rows below if needed.
          </div>
        </div>
      )}

      {/* Controls & Status Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Target Event
            </label>
            <select
              value={selectedEvent?.id || ''}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({ev.date})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Roster Source
            </label>
            <select
              value={rosterSource}
              onChange={(e) => setRosterSource(e.target.value as 'registered' | 'directory')}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="registered">Registered Roster</option>
              <option value="directory">Full Directory</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Search Name / ISTU No.
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student or ISTU..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Division (e.g. TB1)
            </label>
            <input
              type="text"
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value.toUpperCase())}
              placeholder="TB1"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Department
            </label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="all">All</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
          {(
            [
              { id: 'all', label: `All (${statusCounts.all})` },
              { id: 'present', label: `Present (${statusCounts.present})` },
              { id: 'absent', label: `Absent (${statusCounts.absent})` },
              { id: 'flagged', label: `Flagged (${statusCounts.flagged})` },
            ] as { id: StatusTab; label: string }[]
          ).map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setStatusTab(tabItem.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors tabular-nums whitespace-nowrap ${
                statusTab === tabItem.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {rosterRows.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-display text-base font-bold text-slate-900">
              No students match the selected roster filters
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Try switching status filter tabs, clearing division filter, or switching to &ldquo;Full Directory&rdquo;.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">ISTU No.</th>
                  <th className="py-3 px-3">Student &amp; Division</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Method &amp; Audit</th>
                  <th className="py-3 px-4 text-right">Mark Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rosterRows.map((row) => {
                  const rec = findAttendance(row.studentUid, row.rollNumber);
                  const flagReason = rec ? getFlagReason(rec, selectedEvent || undefined) : null;
                  const isBusy = busyKey === row.studentUid;
                  return (
                    <tr key={row.studentUid} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {row.rollNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-900 block">{row.studentName}</span>
                        <span className="text-[11px] font-mono text-slate-500">
                          Div {row.division} · {row.academicYear}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">{row.department}</td>
                      <td className="py-3 px-3">
                        {rec ? (
                          <span
                            className={`font-semibold ${
                              rec.status === 'present' ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {rec.status === 'present' ? 'Present' : 'Absent'}
                          </span>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono uppercase text-slate-600">
                        <div>{rec ? rec.method : '—'}</div>
                        {rec?.verificationNote && (
                          <div className="text-[11px] text-slate-500 font-sans normal-case mt-0.5">
                            {rec.verificationNote}
                          </div>
                        )}
                        {flagReason && (
                          <div className="text-[11px] text-amber-700 font-sans normal-case font-medium mt-0.5">
                            Flagged: {flagReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMark(row, 'present')}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                              rec?.status === 'present'
                                ? 'bg-emerald-600 text-white'
                                : 'border border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Present
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMark(row, 'absent')}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                              rec?.status === 'absent'
                                ? 'bg-red-600 text-white'
                                : 'border border-red-200 text-red-700 hover:bg-red-50'
                            }`}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Absent
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
