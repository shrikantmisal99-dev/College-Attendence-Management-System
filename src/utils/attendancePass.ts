import jsPDF from 'jspdf';
import {
  AttendanceRecord,
  CollegeEvent,
  EventRegistration,
  StudentRecord,
} from '../types';
import { formatDateTime } from './crypto';
import { clampGeofenceRadius } from './presenceGates';

export interface FriendlyGateReason {
  title: string;
  detail: string;
  category: 'gps_range' | 'gps_denied' | 'code_rotated' | 'closed' | 'eligibility' | 'other';
}

export function resolveStudentDivision(
  studentUid: string,
  rollNumber: string,
  registrations: EventRegistration[],
  students: StudentRecord[],
  fallbackDivision?: string
): string {
  const regMatch = registrations.find(
    (r) =>
      r.studentUid === studentUid ||
      (rollNumber && r.rollNumber.toUpperCase() === rollNumber.toUpperCase())
  );
  if (regMatch?.division?.trim()) {
    return regMatch.division.trim().toUpperCase();
  }

  const stuMatch = students.find(
    (s) =>
      s.userId === studentUid ||
      s.id === studentUid ||
      (rollNumber && s.rollNumber.toUpperCase() === rollNumber.toUpperCase())
  );
  if (stuMatch?.division?.trim()) {
    return stuMatch.division.trim().toUpperCase();
  }

  return fallbackDivision?.trim() ? fallbackDivision.trim().toUpperCase() : '—';
}

export function getFlagReason(record: AttendanceRecord, event?: CollegeEvent): string | null {
  if (record.status === 'absent') {
    return 'Marked Absent';
  }
  if (record.method === 'manual' && record.status === 'present') {
    return 'Manual Coordinator Override';
  }
  if (record.method !== 'manual' && record.verifiedDistanceMeters === undefined) {
    return 'Missing GPS Distance Telemetry';
  }
  if (
    event &&
    record.verifiedDistanceMeters !== undefined &&
    record.verifiedDistanceMeters > clampGeofenceRadius(event.geofenceRadiusMeters)
  ) {
    return `Recorded Beyond Hall Pin (${record.verifiedDistanceMeters}m)`;
  }
  return null;
}

export function isAttendanceFlagged(record: AttendanceRecord, event?: CollegeEvent): boolean {
  return getFlagReason(record, event) !== null;
}

export function formatFriendlyGateReason(rawMessage: string): FriendlyGateReason {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  // Outside geofence distance match
  const distMatch = msg.match(/(\d+)\s*m\s*away/i);
  const limitMatch = msg.match(/(?:allowed radius|limit):\s*(\d+)\s*m/i);
  if (lower.includes('outside') && (lower.includes('geofence') || lower.includes('zone'))) {
    const dist = distMatch ? `${distMatch[1]}m` : 'outside';
    const limit = limitMatch ? `${limitMatch[1]}m` : 'configured';
    return {
      title: 'Outside Seminar Hall Zone',
      detail: `Outside the seminar hall zone (${dist} away; ${limit} limit). Move inside the hall and try again.`,
      category: 'gps_range',
    };
  }

  // GPS accuracy / permission / timeout / mocked
  if (
    lower.includes('permission denied') ||
    lower.includes('gps') ||
    lower.includes('location') ||
    lower.includes('coordinates')
  ) {
    return {
      title: 'Hall GPS Lock Required',
      detail: msg,
      category: 'gps_denied',
    };
  }

  // Expired, rotated, or invalid code
  if (
    lower.includes('expired') ||
    lower.includes('rotated') ||
    lower.includes('invalid') ||
    lower.includes('static attendance codes')
  ) {
    return {
      title: 'QR / Code Rotated or Expired',
      detail:
        'QR code rotated or is invalid — scan or enter the live code currently displayed on the hall screen.',
      category: 'code_rotated',
    };
  }

  // Already marked present
  if (lower.includes('already been marked') || lower.includes('already been recorded')) {
    return {
      title: 'Attendance Already Recorded',
      detail: msg,
      category: 'other',
    };
  }

  // Check-in closed
  if (lower.includes('closed') || lower.includes('finalized') || lower.includes('locked')) {
    return {
      title: 'Check-In Closed & Locked',
      detail:
        'Check-in has closed for this session. Contact your faculty coordinator if you are present in person.',
      category: 'closed',
    };
  }

  // Eligibility / registration
  if (
    lower.includes('@ghristu.edu.in') ||
    lower.includes('istu') ||
    lower.includes('registration') ||
    lower.includes('eligible')
  ) {
    return {
      title: 'Registration or Eligibility Check Failed',
      detail: msg,
      category: 'eligibility',
    };
  }

  return {
    title: 'Check-In Verification Blocked',
    detail: msg || 'Unable to verify attendance. Please confirm you are inside the venue with the live code.',
    category: 'other',
  };
}

export function downloadAttendanceSlipPdf(params: {
  record: AttendanceRecord;
  studentName?: string;
  division?: string;
  venue?: string;
  collegeName: string;
  academicSession?: string;
}): void {
  const { record, studentName, division, venue, collegeName, academicSession } = params;
  const docPdf = new jsPDF({ unit: 'mm', format: 'a4' });

  // Institutional Header Band
  docPdf.setFillColor(15, 23, 42);
  docPdf.rect(0, 0, 210, 34, 'F');

  docPdf.setTextColor(255, 255, 255);
  docPdf.setFontSize(14);
  docPdf.setFont('helvetica', 'bold');
  docPdf.text(collegeName, 16, 15);

  docPdf.setFontSize(9.5);
  docPdf.setFont('helvetica', 'normal');
  docPdf.setTextColor(203, 213, 225);
  docPdf.text(
    `AttendX Verified Event Attendance Slip${academicSession ? ` · Session ${academicSession}` : ''}`,
    16,
    23
  );

  // Status Banner
  const isPresent = record.status === 'present';
  docPdf.setFillColor(isPresent ? 236 : 254, isPresent ? 253 : 242, isPresent ? 245 : 242);
  docPdf.setDrawColor(isPresent ? 16 : 220, isPresent ? 185 : 38, isPresent ? 129 : 38);
  docPdf.roundedRect(16, 42, 178, 22, 3, 3, 'FD');

  docPdf.setTextColor(isPresent ? 6 : 153, isPresent ? 95 : 27, isPresent ? 70 : 27);
  docPdf.setFontSize(13);
  docPdf.setFont('helvetica', 'bold');
  docPdf.text(
    isPresent ? 'STATUS: PRESENT (VERIFIED)' : 'STATUS: ABSENT',
    22,
    52
  );

  docPdf.setFontSize(9.5);
  docPdf.setFont('helvetica', 'normal');
  docPdf.text(
    `Recorded ${formatDateTime(record.markedAt)} via ${record.method.toUpperCase()}`,
    22,
    59
  );

  // Student & Event Detail Card
  docPdf.setDrawColor(226, 232, 240);
  docPdf.setFillColor(248, 250, 252);
  docPdf.roundedRect(16, 72, 178, 92, 3, 3, 'FD');

  const rows: [string, string][] = [
    ['Student Name', studentName || record.studentName],
    ['ISTU Roll No.', record.rollNumber],
    ['Division', division && division !== '—' ? division : 'Not specified'],
    ['Department', record.department],
    ['Event Title', record.eventTitle],
    ['Event ID', record.eventId],
    ['Event Date', record.eventDate],
    ['Venue', venue || 'Campus Venue'],
    [
      'Verification Summary',
      record.verifiedDistanceMeters !== undefined
        ? `${record.verifiedDistanceMeters}m GPS verified · ${record.verificationNote || ''}`
        : record.verificationNote || `${record.method.toUpperCase()} verification`,
    ],
  ];

  let y = 83;
  rows.forEach(([label, value]) => {
    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(9.5);
    docPdf.setTextColor(100, 116, 139);
    docPdf.text(label, 22, y);

    docPdf.setFont('helvetica', 'normal');
    docPdf.setTextColor(15, 23, 42);
    const wrapped = docPdf.splitTextToSize(value || '—', 115);
    docPdf.text(wrapped, 72, y);
    y += Math.max(8.5, wrapped.length * 5.2);
  });

  // Footer
  docPdf.setDrawColor(226, 232, 240);
  docPdf.line(16, 176, 194, 176);
  docPdf.setFontSize(8.5);
  docPdf.setTextColor(100, 116, 139);
  docPdf.text(`Verification Record ID: ${record.id}`, 16, 183);
  docPdf.text(
    `Issued electronically by AttendX (${collegeName}) · ${new Date().toLocaleString()}`,
    16,
    189
  );

  docPdf.save(`AttendX_Slip_${record.rollNumber}_${record.eventId}.pdf`);
}
