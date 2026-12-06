import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Users,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { saveFaculty, seedSampleDataset } from '../services/firestoreService';
import {
  AttendanceRecord,
  CollegeEvent,
  DEPARTMENTS,
  EventRegistration,
  FacultyRecord,
  PageRoute,
  StudentRecord,
} from '../types';
import { formatDateTime } from '../utils/crypto';
import {
  getFlagReason,
  isAttendanceFlagged,
  resolveStudentDivision,
} from '../utils/attendancePass';
import { OFFICIAL_COLLEGE_NAME } from '../utils/validation';

interface AdminDashboardPageProps {
  events: CollegeEvent[];
  students: StudentRecord[];
  faculty: FacultyRecord[];
  registrations: EventRegistration[];
  attendance: AttendanceRecord[];
  onRefresh: () => Promise<void>;
  onNavigate: (page: PageRoute) => void;
}

const CHART_COLORS = ['#2563EB', '#7C3AED', '#0EA5E9', '#6366F1', '#8B5CF6', '#3B82F6'];

export function AdminDashboardPage({
  events,
  students,
  faculty,
  registrations,
  attendance,
  onRefresh,
  onNavigate,
}: AdminDashboardPageProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [seeding, setSeeding] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showAddFaculty, setShowAddFaculty] = useState(false);
  const [facultyForm, setFacultyForm] = useState({
    name: '',
    employeeId: '',
    email: '',
    mobile: '',
    department: DEPARTMENTS[0],
    designation: 'Assistant Professor',
  });

  // Campus Overview & Roster Health quick filters
  const [rosterDept, setRosterDept] = useState('all');
  const [rosterDivision, setRosterDivision] = useState('');
  const [rosterEventId, setRosterEventId] = useState('all');

  const eventMap = useMemo(() => {
    const map = new Map<string, CollegeEvent>();
    events.forEach((e) => map.set(e.id, e));
    return map;
  }, [events]);

  const stats = useMemo(() => {
    const activeEvents = events.filter(
      (e) => e.status === 'upcoming' || e.status === 'ongoing'
    ).length;
    const activeRegs = registrations.filter((r) => r.status === 'registered');
    const presentAtt = attendance.filter((a) => a.status === 'present');
    const overallPct =
      activeRegs.length > 0 ? Math.round((presentAtt.length / activeRegs.length) * 100) : 0;
    const flaggedCount = attendance.filter((a) =>
      isAttendanceFlagged(a, eventMap.get(a.eventId))
    ).length;

    return {
      activeEvents,
      totalEvents: events.length,
      totalRegisteredStudents: activeRegs.length,
      totalStudentDirectory: students.length,
      totalFaculty: faculty.length,
      averageAttendancePct: Math.min(100, overallPct),
      presentCount: presentAtt.length,
      flaggedCheckIns: flaggedCount,
    };
  }, [events, students, faculty, registrations, attendance, eventMap]);

  const filteredRosterRows = useMemo(() => {
    const divQ = rosterDivision.trim().toUpperCase();
    return attendance
      .map((rec) => {
        const div = resolveStudentDivision(
          rec.studentUid,
          rec.rollNumber,
          registrations,
          students
        );
        const flagReason = getFlagReason(rec, eventMap.get(rec.eventId));
        return {
          record: rec,
          division: div,
          flagReason,
        };
      })
      .filter(({ record, division }) => {
        if (rosterEventId !== 'all' && record.eventId !== rosterEventId) return false;
        if (rosterDept !== 'all' && record.department !== rosterDept) return false;
        if (divQ && !division.toUpperCase().includes(divQ)) return false;
        return true;
      });
  }, [attendance, registrations, students, eventMap, rosterEventId, rosterDept, rosterDivision]);

  const handleQuickExportCsv = () => {
    const headers = [
      'ISTU No.',
      'Student Name',
      'Division',
      'Department',
      'Event',
      'Status',
      'Method',
      'GPS Distance (m)',
      'Timestamp',
      'Audit Note',
    ];
    const escape = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
    const csvLines = [
      headers.map(escape).join(','),
      ...filteredRosterRows.map(({ record, division, flagReason }) =>
        [
          record.rollNumber,
          record.studentName,
          division,
          record.department,
          record.eventTitle,
          record.status.toUpperCase(),
          record.method.toUpperCase(),
          record.verifiedDistanceMeters !== undefined ? String(record.verifiedDistanceMeters) : '—',
          formatDateTime(record.markedAt),
          flagReason || record.verificationNote || 'Verified',
        ]
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'AttendX_Campus_Roster.csv';
    link.click();
    URL.revokeObjectURL(url);
    showToast('CSV roster downloaded', 'success');
  };

  const handleQuickExportExcel = () => {
    const rows = filteredRosterRows.map(({ record, division, flagReason }) => ({
      'ISTU No.': record.rollNumber,
      'Student Name': record.studentName,
      Division: division,
      Department: record.department,
      Event: record.eventTitle,
      Status: record.status.toUpperCase(),
      Method: record.method.toUpperCase(),
      'GPS Distance':
        record.verifiedDistanceMeters !== undefined ? `${record.verifiedDistanceMeters}m` : '—',
      Timestamp: formatDateTime(record.markedAt),
      'Audit Note': flagReason || record.verificationNote || 'Verified',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Campus_Roster');
    XLSX.writeFile(wb, 'AttendX_Campus_Roster.xlsx');
    showToast('Excel roster downloaded', 'success');
  };

  const handleQuickExportPdf = () => {
    const docPdf = new jsPDF();
    docPdf.setFontSize(14);
    docPdf.text(OFFICIAL_COLLEGE_NAME, 14, 16);
    docPdf.setFontSize(10.5);
    docPdf.text('AttendX Campus Roster & Audit Summary', 14, 23);
    autoTable(docPdf, {
      startY: 30,
      head: [['ISTU No.', 'Student', 'Div', 'Department', 'Event', 'Status', 'Audit']],
      body: filteredRosterRows.map(({ record, division, flagReason }) => [
        record.rollNumber,
        record.studentName,
        division,
        record.department,
        record.eventTitle,
        `${record.status.toUpperCase()} (${record.method.toUpperCase()})`,
        flagReason || (record.verifiedDistanceMeters !== undefined ? `${record.verifiedDistanceMeters}m GPS` : 'OK'),
      ]),
    });
    docPdf.save('AttendX_Campus_Roster.pdf');
    showToast('PDF roster downloaded', 'success');
  };

  const eventChartData = useMemo(() => {
    return events.slice(0, 8).map((e) => ({
      name: e.title.length > 18 ? `${e.title.slice(0, 18)}…` : e.title,
      Registered: e.registeredCount,
      Present: e.presentCount,
    }));
  }, [events]);

  const departmentChartData = useMemo(() => {
    const map = new Map<string, number>();
    registrations
      .filter((r) => r.status === 'registered')
      .forEach((r) => {
        const key = r.department || 'General';
        map.set(key, (map.get(key) ?? 0) + 1);
      });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [registrations]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayIdx = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { day: number | null; dateStr: string | null }[] = [];

    for (let i = 0; i < firstDayIdx; i++) cells.push({ day: null, dateStr: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ day: d, dateStr: `${year}-${mm}-${dd}` });
    }
    return cells;
  }, [calendarMonth]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CollegeEvent[]>();
    events.forEach((e) => {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    });
    return map;
  }, [events]);

  const handleSeed = async () => {
    if (!profile) return;
    setSeeding(true);
    try {
      const res = await seedSampleDataset(profile);
      showToast(
        res.created ? 'Sample Dataset Loaded' : 'Dataset Already Exists',
        res.created ? 'success' : 'info',
        res.message
      );
      await onRefresh();
    } catch (err) {
      showToast('Failed loading sample dataset', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSeeding(false);
    }
  };

  const handleAddFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveFaculty(facultyForm);
      showToast('Faculty coordinator added', 'success');
      setShowAddFaculty(false);
      setFacultyForm({
        name: '',
        employeeId: '',
        email: '',
        mobile: '',
        department: DEPARTMENTS[0],
        designation: 'Assistant Professor',
      });
      await onRefresh();
    } catch (err) {
      showToast('Unable to add faculty', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Campus Overview &amp; Roster Health
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Monitor active events, registered turnout, flagged check-ins, and export department/division rosters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {events.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-violet-200 bg-violet-50 text-violet-700 text-xs font-semibold hover:bg-violet-100 transition-colors whitespace-nowrap"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'Loading Sample Data...' : 'Load Sample Dataset'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddFaculty(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Users className="w-4 h-4" />
            Add Faculty
          </button>
          <button
            type="button"
            onClick={() => onNavigate('event-management')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create Event
          </button>
        </div>
      </div>

      {/* 4 Scannable Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Active Events</p>
          <p className="mt-2 text-2xl font-display font-bold text-blue-700 tabular-nums">
            {stats.activeEvents}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {stats.totalEvents} total events · {stats.totalFaculty} faculty coordinators
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Registered Students</p>
          <p className="mt-2 text-2xl font-display font-bold text-violet-700 tabular-nums">
            {stats.totalRegisteredStudents}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {stats.totalStudentDirectory} verified in directory
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Average Attendance Rate</p>
          <p className="mt-2 text-2xl font-display font-bold text-emerald-700 tabular-nums">
            {stats.averageAttendancePct}%
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {stats.presentCount} verified present check-ins
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Flagged Check-Ins</p>
          <p
            className={`mt-2 text-2xl font-display font-bold tabular-nums ${
              stats.flaggedCheckIns > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {stats.flaggedCheckIns}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('attendance-reports')}
            className="mt-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
          >
            Review Verification Log
          </button>
        </div>
      </div>

      {/* Campus Roster Health Quick Filters & One-Click Exports */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Roster Health &amp; Instant Exports
            </h2>
            <p className="text-xs text-slate-500">
              Filter campus attendance by department, division (e.g. TB1), or event and export in one click.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleQuickExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-slate-700" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleQuickExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              Excel
            </button>
            <button
              type="button"
              onClick={handleQuickExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={rosterDept}
            onChange={(e) => setRosterDept(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
          >
            <option value="all">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <input
            type="text"
            value={rosterDivision}
            onChange={(e) => setRosterDivision(e.target.value.toUpperCase())}
            placeholder="Filter Division (e.g. TB1)"
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono uppercase"
          />

          <select
            value={rosterEventId}
            onChange={(e) => setRosterEventId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
          >
            <option value="all">All Events</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.title}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 pr-3">ISTU No.</th>
                <th className="py-2.5 px-2">Student</th>
                <th className="py-2.5 px-2">Div</th>
                <th className="py-2.5 px-2">Event</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 pl-2">Audit Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRosterRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No attendance records match the current department, division, or event filter.
                  </td>
                </tr>
              ) : (
                filteredRosterRows.slice(0, 8).map(({ record, division, flagReason }) => (
                  <tr key={record.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {record.rollNumber}
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="font-semibold text-slate-900 block">{record.studentName}</span>
                      <span className="text-[11px] text-slate-500">{record.department}</span>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-700">{division}</td>
                    <td className="py-2.5 px-2 text-slate-700">{record.eventTitle}</td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`font-semibold uppercase ${
                          record.status === 'present' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {record.status}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-slate-600">
                      {flagReason ? (
                        <span className="text-amber-700 font-medium">{flagReason}</span>
                      ) : record.verifiedDistanceMeters !== undefined ? (
                        `${record.verifiedDistanceMeters}m GPS · ${record.method.toUpperCase()}`
                      ) : (
                        record.verificationNote || record.method.toUpperCase()
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Event Registrations vs. Attendance
              </h2>
              <p className="text-xs text-slate-500">Comparing confirmed seats against verified attendees</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance-reports')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Full Reports
            </button>
          </div>
          {eventChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              No events available yet to chart.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={eventChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="Registered" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Present" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-base font-bold text-slate-900">
            Department Participation
          </h2>
          <p className="text-xs text-slate-500 mb-4">Share of active event registrations by department</p>
          {departmentChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              No student registrations recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full flex flex-col sm:flex-row items-center gap-4">
              <div className="w-full sm:w-1/2 h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={departmentChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {departmentChartData.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full sm:w-1/2 space-y-2 overflow-y-auto max-h-52">
                {departmentChartData.map((d, idx) => (
                  <div key={d.name} className="flex items-center justify-between text-xs gap-2">
                    <span className="flex items-center gap-2 truncate text-slate-700">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Event Calendar & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-blue-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Upcoming Event Calendar
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                }
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold text-slate-800 min-w-[110px] text-center">
                {calendarMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
              </span>
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                }
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 mb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell.day || !cell.dateStr) {
                return <div key={idx} className="h-10" />;
              }
              const dayEvents = eventsByDate.get(cell.dateStr) ?? [];
              const isSelected = selectedDay === cell.dateStr;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDay(cell.dateStr)}
                  className={`h-10 rounded-lg text-xs font-medium flex flex-col items-center justify-center transition-colors tabular-nums ${
                    isSelected
                      ? 'bg-blue-600 text-white'
                      : dayEvents.length > 0
                      ? 'bg-violet-50 text-violet-900 border border-violet-200 hover:bg-violet-100'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{cell.day}</span>
                  {dayEvents.length > 0 && (
                    <span className={`text-[9px] leading-none mt-0.5 ${isSelected ? 'text-blue-100' : 'text-violet-700'}`}>
                      {dayEvents.length} evt
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedDay && (
            <div className="mt-4 pt-4 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-800 mb-2 tabular-nums">
                Schedule for {selectedDay}
              </p>
              {(eventsByDate.get(selectedDay) ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">No events scheduled on this date.</p>
              ) : (
                <div className="space-y-2">
                  {(eventsByDate.get(selectedDay) ?? []).map((ev) => (
                    <div key={ev.id} className="text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{ev.title}</p>
                        <p className="text-slate-500">{ev.startTime} - {ev.endTime} · {ev.venue}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('event-management')}
                        className="text-blue-600 font-semibold shrink-0"
                      >
                        Manage
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Event-Wise Summary */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Event-Wise Attendance Summary
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('event-management')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Manage Events
            </button>
          </div>
          {events.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Create an event or load the sample dataset to view event activity.
            </p>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Event</th>
                    <th className="py-2.5 px-2">Date</th>
                    <th className="py-2.5 px-2 text-right">Reg.</th>
                    <th className="py-2.5 px-2 text-right">Present</th>
                    <th className="py-2.5 pl-2 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {events.slice(0, 6).map((ev) => {
                    const rate =
                      ev.registeredCount > 0
                        ? Math.round((ev.presentCount / ev.registeredCount) * 100)
                        : 0;
                    return (
                      <tr key={ev.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-slate-900 truncate max-w-[180px]">
                            {ev.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {ev.category} · {ev.coordinatorName}
                          </p>
                        </td>
                        <td className="py-3 px-2 text-slate-600 tabular-nums whitespace-nowrap">
                          {ev.date}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                          {ev.registeredCount}/{ev.maxCapacity}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-900 font-semibold">
                          {ev.presentCount}
                        </td>
                        <td className="py-3 pl-2 text-right font-mono tabular-nums font-semibold text-blue-700">
                          {rate}%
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

      {/* Add Faculty Modal */}
      {showAddFaculty && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 mb-4">
              Add Faculty Coordinator
            </h3>
            <form onSubmit={handleAddFaculty} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={facultyForm.name}
                  onChange={(e) => setFacultyForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Dr. Sanjay Kulkarni"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Employee ID</label>
                  <input
                    type="text"
                    required
                    value={facultyForm.employeeId}
                    onChange={(e) => setFacultyForm((p) => ({ ...p, employeeId: e.target.value }))}
                    placeholder="FAC-CE-301"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Designation</label>
                  <input
                    type="text"
                    required
                    value={facultyForm.designation}
                    onChange={(e) => setFacultyForm((p) => ({ ...p, designation: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Institutional Email</label>
                <input
                  type="email"
                  required
                  value={facultyForm.email}
                  onChange={(e) => setFacultyForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="faculty@ghristu.edu.in"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile</label>
                  <input
                    type="tel"
                    value={facultyForm.mobile}
                    onChange={(e) => setFacultyForm((p) => ({ ...p, mobile: e.target.value }))}
                    placeholder="+91 98220 00000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                  <select
                    value={facultyForm.department}
                    onChange={(e) => setFacultyForm((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddFaculty(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  Save Faculty
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
