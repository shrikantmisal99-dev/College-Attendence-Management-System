import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, FileText, Printer, Search } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useToast } from '../components/Toast';
import {
  AttendanceRecord,
  CollegeEvent,
  CollegeSettings,
  DEPARTMENTS,
  EventRegistration,
  StudentRecord,
} from '../types';
import { getFlagReason, resolveStudentDivision } from '../utils/attendancePass';
import { formatDateTime } from '../utils/crypto';

interface AttendanceReportsPageProps {
  events: CollegeEvent[];
  students: StudentRecord[];
  registrations: EventRegistration[];
  attendance: AttendanceRecord[];
  settings: CollegeSettings;
  initialEventId?: string | null;
}

type ReportTab = 'event' | 'student' | 'department' | 'log';
type StatusFilter = 'all' | 'present' | 'absent' | 'flagged';

export function AttendanceReportsPage({
  events,
  students,
  registrations,
  attendance,
  settings,
  initialEventId,
}: AttendanceReportsPageProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<ReportTab>('event');
  const [eventFilter, setEventFilter] = useState<string>(initialEventId || 'all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [divisionFilter, setDivisionFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const eventMap = useMemo(() => {
    const map = new Map<string, CollegeEvent>();
    events.forEach((e) => map.set(e.id, e));
    return map;
  }, [events]);

  const divQ = divisionFilter.trim().toUpperCase();
  const q = searchQuery.trim().toLowerCase();

  const eventRows = useMemo(() => {
    return events
      .filter((e) => eventFilter === 'all' || e.id === eventFilter)
      .map((e) => {
        const eventRegs = registrations.filter((r) => {
          if (r.eventId !== e.id || r.status !== 'registered') return false;
          if (deptFilter !== 'all' && r.department !== deptFilter) return false;
          const div = resolveStudentDivision(r.studentUid, r.rollNumber, registrations, students, r.division);
          if (divQ && !div.toUpperCase().includes(divQ)) return false;
          return true;
        });
        const eventAtt = attendance.filter((a) => {
          if (a.eventId !== e.id) return false;
          if (deptFilter !== 'all' && a.department !== deptFilter) return false;
          const div = resolveStudentDivision(a.studentUid, a.rollNumber, registrations, students);
          if (divQ && !div.toUpperCase().includes(divQ)) return false;
          return true;
        });
        const present = eventAtt.filter((a) => a.status === 'present').length;
        const absent = Math.max(0, eventRegs.length - present);
        const pct = eventRegs.length > 0 ? Math.round((present / eventRegs.length) * 100) : 0;
        return {
          id: e.id,
          title: e.title,
          category: e.category,
          date: e.date,
          registered: eventRegs.length,
          present,
          absent,
          percentage: pct,
        };
      });
  }, [events, registrations, attendance, students, eventFilter, deptFilter, divQ]);

  const studentRows = useMemo(() => {
    const map = new Map<
      string,
      {
        rollNumber: string;
        name: string;
        division: string;
        department: string;
        registered: number;
        present: number;
      }
    >();

    students.forEach((s) => {
      if (deptFilter !== 'all' && s.department !== deptFilter) return;
      map.set(s.userId || s.id, {
        rollNumber: s.rollNumber,
        name: s.name,
        division: s.division ? s.division.toUpperCase() : '—',
        department: s.department,
        registered: 0,
        present: 0,
      });
    });

    registrations
      .filter(
        (r) =>
          r.status === 'registered' &&
          (eventFilter === 'all' || r.eventId === eventFilter) &&
          (deptFilter === 'all' || r.department === deptFilter)
      )
      .forEach((r) => {
        const div = resolveStudentDivision(
          r.studentUid,
          r.rollNumber,
          registrations,
          students,
          r.division
        );
        const entry = map.get(r.studentUid) || {
          rollNumber: r.rollNumber,
          name: r.studentName,
          division: div,
          department: r.department,
          registered: 0,
          present: 0,
        };
        if (entry.division === '—' && div !== '—') entry.division = div;
        entry.registered += 1;
        map.set(r.studentUid, entry);
      });

    attendance
      .filter(
        (a) =>
          a.status === 'present' &&
          (eventFilter === 'all' || a.eventId === eventFilter) &&
          (deptFilter === 'all' || a.department === deptFilter)
      )
      .forEach((a) => {
        const entry = map.get(a.studentUid);
        if (entry) entry.present += 1;
      });

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        absent: Math.max(0, row.registered - row.present),
        percentage: row.registered > 0 ? Math.round((row.present / row.registered) * 100) : 0,
      }))
      .filter((row) => {
        if (divQ && !row.division.toUpperCase().includes(divQ)) return false;
        if (
          q &&
          !row.name.toLowerCase().includes(q) &&
          !row.rollNumber.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [students, registrations, attendance, eventFilter, deptFilter, divQ, q]);

  const departmentRows = useMemo(() => {
    const map = new Map<string, { department: string; registered: number; present: number }>();
    DEPARTMENTS.forEach((d) => {
      if (deptFilter !== 'all' && d !== deptFilter) return;
      map.set(d, { department: d, registered: 0, present: 0 });
    });

    registrations
      .filter(
        (r) =>
          r.status === 'registered' &&
          (eventFilter === 'all' || r.eventId === eventFilter) &&
          (deptFilter === 'all' || r.department === deptFilter)
      )
      .forEach((r) => {
        const div = resolveStudentDivision(r.studentUid, r.rollNumber, registrations, students, r.division);
        if (divQ && !div.toUpperCase().includes(divQ)) return;
        const entry = map.get(r.department) || { department: r.department, registered: 0, present: 0 };
        entry.registered += 1;
        map.set(r.department, entry);
      });

    attendance
      .filter(
        (a) =>
          a.status === 'present' &&
          (eventFilter === 'all' || a.eventId === eventFilter) &&
          (deptFilter === 'all' || a.department === deptFilter)
      )
      .forEach((a) => {
        const div = resolveStudentDivision(a.studentUid, a.rollNumber, registrations, students);
        if (divQ && !div.toUpperCase().includes(divQ)) return;
        const entry = map.get(a.department) || { department: a.department, registered: 0, present: 0 };
        entry.present += 1;
        map.set(a.department, entry);
      });

    return Array.from(map.values()).map((d) => ({
      ...d,
      absent: Math.max(0, d.registered - d.present),
      percentage: d.registered > 0 ? Math.round((d.present / d.registered) * 100) : 0,
    }));
  }, [registrations, attendance, students, eventFilter, deptFilter, divQ]);

  const logBaseRows = useMemo(() => {
    return attendance
      .map((a) => ({
        record: a,
        division: resolveStudentDivision(a.studentUid, a.rollNumber, registrations, students),
        flagReason: getFlagReason(a, eventMap.get(a.eventId)),
      }))
      .filter(({ record, division }) => {
        if (eventFilter !== 'all' && record.eventId !== eventFilter) return false;
        if (deptFilter !== 'all' && record.department !== deptFilter) return false;
        if (divQ && !division.toUpperCase().includes(divQ)) return false;
        if (
          q &&
          !record.studentName.toLowerCase().includes(q) &&
          !record.rollNumber.toLowerCase().includes(q) &&
          !record.eventTitle.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const getMillis = (ts: unknown) =>
          ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function'
            ? (ts as { toMillis: () => number }).toMillis()
            : 0;
        return getMillis(b.record.markedAt) - getMillis(a.record.markedAt);
      });
  }, [attendance, registrations, students, eventMap, eventFilter, deptFilter, divQ, q]);

  const logStatusCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let flagged = 0;
    logBaseRows.forEach(({ record, flagReason }) => {
      if (record.status === 'present') present += 1;
      if (record.status === 'absent') absent += 1;
      if (flagReason) flagged += 1;
    });
    return { all: logBaseRows.length, present, absent, flagged };
  }, [logBaseRows]);

  const logRows = useMemo(() => {
    if (statusFilter === 'all') return logBaseRows;
    return logBaseRows.filter(({ record, flagReason }) => {
      if (statusFilter === 'present') return record.status === 'present';
      if (statusFilter === 'absent') return record.status === 'absent';
      return Boolean(flagReason);
    });
  }, [logBaseRows, statusFilter]);

  const summary = useMemo(() => {
    const totalReg = eventRows.reduce((s, r) => s + r.registered, 0);
    const totalPresent = eventRows.reduce((s, r) => s + r.present, 0);
    const totalAbsent = eventRows.reduce((s, r) => s + r.absent, 0);
    const rate = totalReg > 0 ? Math.round((totalPresent / totalReg) * 100) : 0;
    return { totalReg, totalPresent, totalAbsent, rate };
  }, [eventRows]);

  const buildExportRows = (): Record<string, string | number>[] => {
    if (tab === 'event') {
      return eventRows.map((r) => ({
        Event: r.title,
        Category: r.category,
        Date: r.date,
        Registered: r.registered,
        Present: r.present,
        Absent: r.absent,
        'Attendance %': `${r.percentage}%`,
      }));
    }
    if (tab === 'student') {
      return studentRows.map((r) => ({
        'ISTU No.': r.rollNumber,
        'Student Name': r.name,
        Division: r.division,
        Department: r.department,
        Registered: r.registered,
        Present: r.present,
        Absent: r.absent,
        'Attendance %': `${r.percentage}%`,
      }));
    }
    if (tab === 'department') {
      return departmentRows.map((r) => ({
        Department: r.department,
        Registered: r.registered,
        Present: r.present,
        Absent: r.absent,
        'Attendance %': `${r.percentage}%`,
      }));
    }
    return logRows.map(({ record, division, flagReason }) => ({
      'ISTU No.': record.rollNumber,
      'Student Name': record.studentName,
      Division: division,
      Department: record.department,
      'Event ID': record.eventId,
      Event: record.eventTitle,
      Timestamp: formatDateTime(record.markedAt),
      Method: record.method.toUpperCase(),
      Status: record.status.toUpperCase(),
      'Geofence Distance':
        record.verifiedDistanceMeters !== undefined ? `${record.verifiedDistanceMeters}m` : '—',
      'Audit / Flag': flagReason || 'Verified',
      'Verification Details': record.verificationNote || '—',
    }));
  };

  const handleExportCsv = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      showToast('No rows available to export for current filters', 'info');
      return;
    }
    const headers = Object.keys(rows[0]);
    const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.map(escape).join(','),
      ...rows.map((row) => headers.map((h) => escape(row[h])).join(',')),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AttendX_${tab}_attendance_report.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('CSV report downloaded', 'success');
  };

  const handleExportExcel = () => {
    const rows = buildExportRows();
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${tab.toUpperCase()}_Report`);
    XLSX.writeFile(wb, `AttendX_${tab}_attendance_report.xlsx`);
    showToast('Excel report downloaded', 'success');
  };

  const handleExportPdf = () => {
    const docPdf = new jsPDF();
    docPdf.setFontSize(15);
    docPdf.text(settings.collegeName, 14, 16);
    docPdf.setFontSize(11);
    docPdf.text(`Attendance Report (${tab.toUpperCase()} View) · Session ${settings.academicSession}`, 14, 23);

    if (tab === 'event') {
      autoTable(docPdf, {
        startY: 30,
        head: [['Event', 'Date', 'Registered', 'Present', 'Absent', 'Rate %']],
        body: eventRows.map((r) => [
          r.title,
          r.date,
          r.registered,
          r.present,
          r.absent,
          `${r.percentage}%`,
        ]),
      });
    } else if (tab === 'student') {
      autoTable(docPdf, {
        startY: 30,
        head: [['ISTU No.', 'Student Name', 'Div', 'Department', 'Reg.', 'Present', 'Rate %']],
        body: studentRows.map((r) => [
          r.rollNumber,
          r.name,
          r.division,
          r.department,
          r.registered,
          r.present,
          `${r.percentage}%`,
        ]),
      });
    } else if (tab === 'department') {
      autoTable(docPdf, {
        startY: 30,
        head: [['Department', 'Registered', 'Present', 'Absent', 'Rate %']],
        body: departmentRows.map((r) => [
          r.department,
          r.registered,
          r.present,
          r.absent,
          `${r.percentage}%`,
        ]),
      });
    } else {
      autoTable(docPdf, {
        startY: 30,
        head: [['ISTU No.', 'Student', 'Div', 'Event', 'Time', 'Method', 'Distance', 'Audit']],
        body: logRows.map(({ record, division, flagReason }) => [
          record.rollNumber,
          record.studentName,
          division,
          record.eventTitle,
          formatDateTime(record.markedAt),
          `${record.method.toUpperCase()} (${record.status})`,
          record.verifiedDistanceMeters !== undefined ? `${record.verifiedDistanceMeters}m` : '—',
          flagReason || record.verificationNote || 'Verified',
        ]),
      });
    }

    docPdf.save(`AttendX_${tab}_attendance_report.pdf`);
    showToast('PDF report downloaded', 'success');
  };

  const chartData = useMemo(() => {
    if (tab === 'department') {
      return departmentRows.map((d) => ({
        name: d.department.split(' ')[0],
        Present: d.present,
        Absent: d.absent,
      }));
    }
    return eventRows.slice(0, 8).map((e) => ({
      name: e.title.length > 16 ? `${e.title.slice(0, 16)}…` : e.title,
      Present: e.present,
      Absent: e.absent,
    }));
  }, [tab, departmentRows, eventRows]);

  return (
    <div className="space-y-6">
      <div className="print-only hidden mb-4 border-b border-slate-300 pb-3">
        <h1 className="text-xl font-bold">{settings.collegeName}</h1>
        <p className="text-sm">Official Event Attendance Sheet · Session {settings.academicSession}</p>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Attendance Analytics &amp; Reports
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Inspect event-wise, student-wise, division-filtered, and audit verification logs with one-click exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-slate-700" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Download Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print Sheet
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Registered</p>
          <p className="mt-1.5 text-2xl font-display font-bold text-slate-900 tabular-nums">
            {summary.totalReg}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Present Students</p>
          <p className="mt-1.5 text-2xl font-display font-bold text-emerald-700 tabular-nums">
            {summary.totalPresent}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Absent Students</p>
          <p className="mt-1.5 text-2xl font-display font-bold text-red-600 tabular-nums">
            {summary.totalAbsent}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Attendance Percentage</p>
          <p className="mt-1.5 text-2xl font-display font-bold text-blue-700 tabular-nums">
            {summary.rate}%
          </p>
        </div>
      </div>

      {/* Filters & Report Type Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
            {(
              [
                { id: 'event', label: 'Event-Wise' },
                { id: 'student', label: 'Student-Wise' },
                { id: 'department', label: 'Department-Wise' },
                { id: 'log', label: 'Verification Log' },
              ] as { id: ReportTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'log' && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
              {(
                [
                  { id: 'all', label: `All (${logStatusCounts.all})` },
                  { id: 'present', label: `Present (${logStatusCounts.present})` },
                  { id: 'absent', label: `Absent (${logStatusCounts.absent})` },
                  { id: 'flagged', label: `Flagged (${logStatusCounts.flagged})` },
                ] as { id: StatusFilter; label: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStatusFilter(s.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors tabular-nums whitespace-nowrap ${
                    statusFilter === s.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
          >
            <option value="all">All Events</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.title}</option>
            ))}
          </select>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
          >
            <option value="all">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <input
            type="text"
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value.toUpperCase())}
            placeholder="Division (e.g. TB1)"
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono uppercase"
          />

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ISTU No. or student..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 no-print">
        <h2 className="font-display text-base font-bold text-slate-900 mb-4">
          Present vs. Absent Breakdown
        </h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="Present" fill="#2563EB" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Absent" fill="#CBD5E1" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Report Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'event' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3 text-right">Registered</th>
                  <th className="py-3 px-3 text-right">Present</th>
                  <th className="py-3 px-3 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eventRows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4 font-semibold text-slate-900">{r.title}</td>
                    <td className="py-3 px-3 text-slate-600">{r.category}</td>
                    <td className="py-3 px-3 text-slate-600 tabular-nums whitespace-nowrap">{r.date}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{r.registered}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">{r.present}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-red-600">{r.absent}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-blue-700">{r.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'student' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">ISTU No.</th>
                  <th className="py-3 px-3">Student Name</th>
                  <th className="py-3 px-3">Division</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3 text-right">Registered</th>
                  <th className="py-3 px-3 text-right">Present</th>
                  <th className="py-3 px-3 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studentRows.map((r) => (
                  <tr key={r.rollNumber}>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">{r.rollNumber}</td>
                    <td className="py-3 px-3 font-semibold text-slate-900">{r.name}</td>
                    <td className="py-3 px-3 font-mono text-slate-700">{r.division}</td>
                    <td className="py-3 px-3 text-slate-600">{r.department}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{r.registered}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">{r.present}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-red-600">{r.absent}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-blue-700">{r.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'department' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-3 text-right">Registered</th>
                  <th className="py-3 px-3 text-right">Present</th>
                  <th className="py-3 px-3 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departmentRows.map((r) => (
                  <tr key={r.department}>
                    <td className="py-3 px-4 font-semibold text-slate-900">{r.department}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{r.registered}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">{r.present}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-red-600">{r.absent}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-blue-700">{r.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'log' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">ISTU No.</th>
                  <th className="py-3 px-3">Student &amp; Division</th>
                  <th className="py-3 px-3">Event &amp; Event ID</th>
                  <th className="py-3 px-3">Timestamp</th>
                  <th className="py-3 px-3">Method &amp; Status</th>
                  <th className="py-3 px-3">Geofence Distance</th>
                  <th className="py-3 px-4">Verification Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No recorded attendance entries match the selected filters.
                    </td>
                  </tr>
                ) : (
                  logRows.map(({ record: r, division, flagReason }) => (
                    <tr key={r.id}>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {r.rollNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-900 block">{r.studentName}</span>
                        <span className="text-[11px] text-slate-500">
                          Div {division} · {r.department}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-900 block">{r.eventTitle}</span>
                        <span className="text-[11px] font-mono text-slate-500">{r.eventId}</span>
                      </td>
                      <td className="py-3 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTime(r.markedAt)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="font-mono uppercase font-semibold text-slate-800">
                          {r.method}
                        </span>{' '}
                        ·{' '}
                        <span
                          className={`font-semibold uppercase ${
                            r.status === 'present' ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-800">
                        {r.verifiedDistanceMeters !== undefined
                          ? `${r.verifiedDistanceMeters}m`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <div>{r.verificationNote || '—'}</div>
                        {flagReason && (
                          <div className="text-[11px] font-medium text-amber-700 mt-0.5">
                            Flagged: {flagReason}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
