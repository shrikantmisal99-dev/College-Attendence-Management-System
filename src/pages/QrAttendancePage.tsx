import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Lock,
  MapPin,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  StopCircle,
  Timer,
  Unlock,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import {
  fetchEventById,
  fetchEventCode,
  finalizeEventAttendance,
  markSelfAttendance,
  regenerateEventCode,
  reopenEventAttendance,
} from '../services/firestoreService';
import {
  AttendanceRecord,
  CollegeEvent,
  CollegeSettings,
  EventRegistration,
  StudentRecord,
} from '../types';
import { formatDateTime } from '../utils/crypto';
import {
  downloadAttendanceSlipPdf,
  formatFriendlyGateReason,
  FriendlyGateReason,
  resolveStudentDivision,
} from '../utils/attendancePass';
import {
  clampGeofenceRadius,
  verifyDeviceGeofence,
  verifyPhysicalPresenceGates,
} from '../utils/presenceGates';
import { isValidCollegeEmail, isValidIstuNumber } from '../utils/validation';

interface QrAttendancePageProps {
  events: CollegeEvent[];
  registrations: EventRegistration[];
  attendance: AttendanceRecord[];
  students?: StudentRecord[];
  settings: CollegeSettings;
  initialEventId?: string | null;
  onRefresh: () => Promise<void>;
}

export function QrAttendancePage({
  events,
  registrations,
  attendance,
  students = [],
  settings,
  initialEventId,
  onRefresh,
}: QrAttendancePageProps) {
  const { profile, activeRole } = useAuth();
  const { showToast } = useToast();

  const isStaff = activeRole === 'admin' || activeRole === 'faculty';
  const activeEvents = useMemo(
    () => events.filter((e) => e.status === 'upcoming' || e.status === 'ongoing'),
    [events]
  );

  const [selectedEventId, setSelectedEventId] = useState<string>(() => {
    if (initialEventId && events.some((e) => e.id === initialEventId)) {
      return initialEventId;
    }
    return activeEvents[0]?.id || events[0]?.id || '';
  });

  const [modeTab, setModeTab] = useState<'projector' | 'checkin'>(() =>
    isStaff ? 'projector' : 'checkin'
  );
  const [eventCode, setEventCode] = useState<string>('');
  const [loadingCode, setLoadingCode] = useState(false);

  // Rotating QR / dynamic window state (Projector)
  const [rotateIntervalSec, setRotateIntervalSec] = useState<number>(60);
  const [autoRotatePaused, setAutoRotatePaused] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);

  // Live Faculty Run-Session Roster search/filter
  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionDivisionFilter, setSessionDivisionFilter] = useState('');
  const [sessionStatusFilter, setSessionStatusFilter] = useState<'all' | 'present' | 'pending' | 'absent'>('all');

  // Student Check-in states
  const [manualCodeInput, setManualCodeInput] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);
  const [gateCheckStatus, setGateCheckStatus] = useState<string>('');
  const [gpsLockInfo, setGpsLockInfo] = useState<{
    passed: boolean;
    summary: string;
  } | null>(null);
  const [blockedReason, setBlockedReason] = useState<FriendlyGateReason | null>(null);
  const [checkingPreflight, setCheckingPreflight] = useState(false);
  const [finalizingEvent, setFinalizingEvent] = useState(false);
  const [scannerActive, setScannerActive] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const autoRefreshKeyRef = useRef<string>('');

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId]
  );

  const isEventCheckInLocked = Boolean(
    selectedEvent &&
      (selectedEvent.attendanceClosed ||
        selectedEvent.finalized ||
        selectedEvent.locked ||
        (selectedEvent.status !== 'upcoming' && selectedEvent.status !== 'ongoing'))
  );

  useEffect(() => {
    if (!selectedEventId && activeEvents.length > 0) {
      setSelectedEventId(activeEvents[0].id);
    }
  }, [activeEvents, selectedEventId]);

  useEffect(() => {
    if (selectedEvent) {
      const configured =
        selectedEvent.autoRotateSeconds && selectedEvent.autoRotateSeconds >= 15
          ? selectedEvent.autoRotateSeconds
          : 60;
      setRotateIntervalSec(configured);
      const remaining =
        selectedEvent.codeExpiresAt && selectedEvent.codeExpiresAt > Date.now()
          ? Math.max(1, Math.ceil((selectedEvent.codeExpiresAt - Date.now()) / 1000))
          : configured;
      setSecondsRemaining(remaining);
      setGpsLockInfo(null);
      setBlockedReason(null);
    }
  }, [selectedEventId, selectedEvent?.autoRotateSeconds, selectedEvent?.codeExpiresAt]);

  useEffect(() => {
    let active = true;
    if (!isStaff || !selectedEventId) {
      setEventCode('');
      return;
    }
    setLoadingCode(true);
    fetchEventCode(selectedEventId)
      .then((secret) => {
        if (active) setEventCode(secret?.attendanceCode || 'NOT-SET');
      })
      .catch(() => {
        if (active) setEventCode('');
      })
      .finally(() => {
        if (active) setLoadingCode(false);
      });
    return () => {
      active = false;
    };
  }, [isStaff, selectedEventId]);

  useEffect(() => {
    return () => {
      if (scannerRef.current && scannerRef.current.isScanning) {
        void scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const stopScanner = useCallback(async () => {
    if (scannerRef.current && scannerRef.current.isScanning) {
      await scannerRef.current.stop().catch(() => {});
    }
    setScannerActive(false);
  }, []);

  const handleRegenerate = useCallback(
    async (silent = false, windowOverride?: number) => {
      if (!profile || !selectedEvent) return;
      const winSec = windowOverride !== undefined ? windowOverride : rotateIntervalSec;
      try {
        const res = await regenerateEventCode(
          selectedEvent.id,
          profile.uid,
          selectedEvent.category,
          winSec
        );
        setEventCode(res.code);
        setSecondsRemaining(winSec);
        if (!silent) {
          showToast(
            'Rotating attendance code updated',
            'success',
            `New code: ${res.code} (valid ${Math.max(15, winSec)}s)`
          );
        }
        await onRefresh();
      } catch (err) {
        if (!silent) {
          showToast(
            'Failed to rotate code',
            'error',
            err instanceof Error ? err.message : undefined
          );
        }
      }
    },
    [profile, selectedEvent, rotateIntervalSec, showToast, onRefresh]
  );

  // Auto-generate an active rotating code on projector open if stored code is static/expired
  useEffect(() => {
    if (
      !isStaff ||
      modeTab !== 'projector' ||
      !selectedEvent ||
      selectedEvent.attendanceClosed ||
      selectedEvent.finalized ||
      selectedEvent.locked ||
      (selectedEvent.status !== 'upcoming' && selectedEvent.status !== 'ongoing')
    ) {
      return;
    }

    const isMissingOrExpired =
      !selectedEvent.autoRotateSeconds ||
      selectedEvent.autoRotateSeconds < 15 ||
      !selectedEvent.codeExpiresAt ||
      selectedEvent.codeExpiresAt <= Date.now();

    const key = `${selectedEvent.id}_${selectedEvent.codeExpiresAt || 0}`;
    if (isMissingOrExpired && autoRefreshKeyRef.current !== key) {
      autoRefreshKeyRef.current = key;
      void handleRegenerate(true, rotateIntervalSec >= 15 ? rotateIntervalSec : 60);
    }
  }, [isStaff, modeTab, selectedEvent, rotateIntervalSec, handleRegenerate]);

  // Live auto-rotation countdown while Projector mode is open
  useEffect(() => {
    if (
      !isStaff ||
      modeTab !== 'projector' ||
      !selectedEvent ||
      selectedEvent.attendanceClosed ||
      selectedEvent.finalized ||
      selectedEvent.locked ||
      rotateIntervalSec < 15 ||
      autoRotatePaused
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          void handleRegenerate(true, rotateIntervalSec);
          return rotateIntervalSec;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isStaff, modeTab, selectedEvent, rotateIntervalSec, autoRotatePaused, handleRegenerate]);

  const qrPayload = useMemo(() => {
    if (!selectedEvent || !eventCode) return '';
    return JSON.stringify({ eventId: selectedEvent.id, code: eventCode });
  }, [selectedEvent, eventCode]);

  const myRegisteredEvents = useMemo(() => {
    if (!profile) return [];
    const regEventIds = new Set(
      registrations
        .filter((r) => r.studentUid === profile.uid && r.status === 'registered')
        .map((r) => r.eventId)
    );
    return activeEvents.filter((e) => regEventIds.has(e.id));
  }, [activeEvents, registrations, profile]);

  const alreadyMarked = useMemo(() => {
    if (!profile || !selectedEventId) return null;
    const profileIstu = (profile.rollNumber || '').trim().toUpperCase();
    return (
      attendance.find(
        (a) =>
          a.eventId === selectedEventId &&
          (a.studentUid === profile.uid ||
            (profileIstu.length > 0 && a.rollNumber.trim().toUpperCase() === profileIstu))
      ) || null
    );
  }, [attendance, profile, selectedEventId]);

  const studentEligibilityError = useMemo(() => {
    if (!profile) return 'Sign in with your college email to check in.';
    if (!isValidCollegeEmail(profile.email)) {
      return 'Only verified @ghristu.edu.in college email accounts are eligible for attendance check-in.';
    }
    if (!isValidIstuNumber(profile.rollNumber || '')) {
      return 'A valid 15-character ISTU Roll No. (e.g. ISTU24010010073) is required in your profile before checking in.';
    }
    return null;
  }, [profile]);

  const myDivision = useMemo(() => {
    if (!profile) return '—';
    return resolveStudentDivision(
      profile.uid,
      profile.rollNumber || '',
      registrations,
      students,
      profile.division
    );
  }, [profile, registrations, students]);

  // Faculty Run Session live roster metrics & rows
  const sessionRoster = useMemo(() => {
    if (!selectedEvent) {
      return {
        registered: 0,
        present: 0,
        pending: 0,
        absent: 0,
        rows: [] as {
          studentUid: string;
          studentName: string;
          rollNumber: string;
          division: string;
          department: string;
          status: 'present' | 'absent' | 'pending';
          record?: AttendanceRecord;
        }[],
      };
    }

    const eventRegs = registrations.filter(
      (r) => r.eventId === selectedEvent.id && r.status === 'registered'
    );
    const eventAttByUid = new Map<string, AttendanceRecord>();
    const eventAttByRoll = new Map<string, AttendanceRecord>();
    attendance
      .filter((a) => a.eventId === selectedEvent.id)
      .forEach((a) => {
        eventAttByUid.set(a.studentUid, a);
        if (a.rollNumber) {
          eventAttByRoll.set(a.rollNumber.trim().toUpperCase(), a);
        }
      });

    const combinedRows = eventRegs.map((reg) => {
      const rec =
        eventAttByRoll.get(reg.rollNumber.trim().toUpperCase()) ||
        eventAttByUid.get(reg.studentUid);
      const status: 'present' | 'absent' | 'pending' = rec
        ? rec.status
        : 'pending';
      const division = resolveStudentDivision(
        reg.studentUid,
        reg.rollNumber,
        registrations,
        students,
        reg.division
      );
      return {
        studentUid: reg.studentUid,
        studentName: reg.studentName,
        rollNumber: reg.rollNumber,
        division,
        department: reg.department,
        status,
        record: rec,
      };
    });

    const present = combinedRows.filter((r) => r.status === 'present').length;
    const absent = combinedRows.filter((r) => r.status === 'absent').length;
    const pending = combinedRows.filter((r) => r.status === 'pending').length;

    const q = sessionSearch.trim().toLowerCase();
    const divQ = sessionDivisionFilter.trim().toUpperCase();

    const filtered = combinedRows.filter((row) => {
      const matchesSearch =
        !q ||
        row.studentName.toLowerCase().includes(q) ||
        row.rollNumber.toLowerCase().includes(q) ||
        row.division.toLowerCase().includes(q);
      const matchesDiv = !divQ || row.division.toUpperCase().includes(divQ);
      const matchesStatus =
        sessionStatusFilter === 'all' || row.status === sessionStatusFilter;
      return matchesSearch && matchesDiv && matchesStatus;
    });

    return {
      registered: combinedRows.length,
      present,
      pending,
      absent,
      rows: filtered,
    };
  }, [
    selectedEvent,
    registrations,
    attendance,
    students,
    sessionSearch,
    sessionDivisionFilter,
    sessionStatusFilter,
  ]);

  const handleCopyCode = async () => {
    if (!eventCode) return;
    try {
      await navigator.clipboard.writeText(eventCode);
      showToast('Code copied to clipboard', 'success');
    } catch {
      showToast('Copy failed', 'error');
    }
  };

  const handleRunPreflightCheck = async () => {
    if (!selectedEvent) return;
    setCheckingPreflight(true);
    setBlockedReason(null);
    try {
      const freshEvent = (await fetchEventById(selectedEvent.id)) || selectedEvent;
      try {
        const geo = await verifyDeviceGeofence(freshEvent);
        setGpsLockInfo({
          passed: true,
          summary: `${geo.distanceMeters}m from hall pin (${geo.radiusMeters}m limit · ±${geo.accuracyMeters}m)`,
        });
        showToast('Hall GPS Locked', 'success', `${geo.distanceMeters}m from venue`);
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'GPS verification failed';
        setGpsLockInfo({ passed: false, summary: 'Location check blocked' });
        setBlockedReason(formatFriendlyGateReason(raw));
      }
    } finally {
      setCheckingPreflight(false);
    }
  };

  const processQrText = async (decodedText: string) => {
    if (!profile) return;
    setBlockedReason(null);
    if (studentEligibilityError) {
      setBlockedReason(formatFriendlyGateReason(studentEligibilityError));
      showToast('Eligibility required', 'error', studentEligibilityError);
      return;
    }

    let parsedEventId = selectedEventId;
    let parsedCode = decodedText.trim();

    try {
      const json = JSON.parse(decodedText);
      if (json && typeof json.eventId === 'string' && typeof json.code === 'string') {
        parsedEventId = json.eventId;
        parsedCode = json.code;
      }
    } catch {
      // Raw code fallback
    }

    if (!parsedEventId) {
      setBlockedReason(formatFriendlyGateReason('Unrecognized event QR code.'));
      showToast('Unrecognized event QR code', 'error');
      return;
    }

    const profileIstu = (profile.rollNumber || '').trim().toUpperCase();
    const existingForParsedEvent = attendance.find(
      (a) =>
        a.eventId === parsedEventId &&
        (a.studentUid === profile.uid ||
          (profileIstu.length > 0 && a.rollNumber.trim().toUpperCase() === profileIstu))
    );
    if (existingForParsedEvent) {
      const msg =
        existingForParsedEvent.status === 'absent' ||
        existingForParsedEvent.locked ||
        existingForParsedEvent.finalized
          ? 'Attendance is locked as Absent because check-in for this session has closed.'
          : 'Attendance has already been marked Present for this event and ISTU No.';
      setBlockedReason(formatFriendlyGateReason(msg));
      showToast('Check-in blocked', 'error', msg);
      return;
    }

    try {
      setGateCheckStatus('Checking live rotating QR window & hall GPS lock...');
      const freshEvent = await fetchEventById(parsedEventId);
      if (!freshEvent) {
        setBlockedReason(formatFriendlyGateReason('Unrecognized event QR code.'));
        showToast('Unrecognized event QR code', 'error');
        return;
      }
      const audit = await verifyPhysicalPresenceGates(freshEvent, setGateCheckStatus);
      await markSelfAttendance(freshEvent, profile, parsedCode, 'qr', audit);
      setGpsLockInfo({
        passed: true,
        summary: `${audit.verifiedDistanceMeters}m verified`,
      });
      setBlockedReason(null);
      showToast(
        'QR Attendance Recorded!',
        'success',
        `${freshEvent.title} · ${audit.verificationNote}`
      );
      await stopScanner();
      await onRefresh();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to verify QR check-in.';
      setBlockedReason(formatFriendlyGateReason(raw));
      showToast('Check-in blocked', 'error', raw);
    } finally {
      setGateCheckStatus('');
    }
  };

  const startCameraScanner = async () => {
    if (!settings.enableQrAttendance) {
      showToast('QR attendance is disabled by administration.', 'error');
      return;
    }
    try {
      const scanner = new Html5Qrcode('qr-reader-region');
      scannerRef.current = scanner;
      setScannerActive(true);
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decoded) => {
          void processQrText(decoded);
        },
        () => {}
      );
    } catch {
      setScannerActive(false);
      showToast(
        'Camera unavailable',
        'info',
        'Allow camera permission or upload a QR screenshot / enter the rotating code instead.'
      );
    }
  };

  const handleQrFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const html5Qr = new Html5Qrcode('qr-file-temp');
      const result = await html5Qr.scanFile(file, true);
      await processQrText(result);
    } catch {
      setBlockedReason(
        formatFriendlyGateReason('Could not detect a valid QR code in that image.')
      );
      showToast('Could not detect a valid QR code in that image.', 'error');
    }
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBlockedReason(null);
    if (!profile || !selectedEvent) {
      showToast('Select an event first.', 'error');
      return;
    }
    if (studentEligibilityError) {
      setBlockedReason(formatFriendlyGateReason(studentEligibilityError));
      showToast('Eligibility required', 'error', studentEligibilityError);
      return;
    }
    if (!settings.enableCodeAttendance) {
      showToast('Unique attendance code check-in is disabled by administration.', 'error');
      return;
    }
    if (alreadyMarked) {
      const msg =
        alreadyMarked.status === 'absent' || alreadyMarked.locked || alreadyMarked.finalized
          ? 'Attendance is locked as Absent because check-in for this session has closed.'
          : 'Attendance has already been marked Present for this event and ISTU No.';
      setBlockedReason(formatFriendlyGateReason(msg));
      showToast('Check-in blocked', 'error', msg);
      return;
    }
    if (!manualCodeInput.trim()) {
      showToast('Please enter the rotating event attendance code.', 'error');
      return;
    }
    setSubmittingCode(true);
    try {
      setGateCheckStatus('Checking live rotating code window & hall GPS lock...');
      const freshEvent = (await fetchEventById(selectedEvent.id)) || selectedEvent;
      const audit = await verifyPhysicalPresenceGates(freshEvent, setGateCheckStatus);
      await markSelfAttendance(freshEvent, profile, manualCodeInput, 'code', audit);
      setManualCodeInput('');
      setGpsLockInfo({
        passed: true,
        summary: `${audit.verifiedDistanceMeters}m verified`,
      });
      setBlockedReason(null);
      showToast(
        'Attendance Confirmed!',
        'success',
        `${freshEvent.title} · ${audit.verificationNote}`
      );
      await onRefresh();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to verify attendance.';
      setBlockedReason(formatFriendlyGateReason(raw));
      showToast('Check-in blocked', 'error', raw);
    } finally {
      setSubmittingCode(false);
      setGateCheckStatus('');
    }
  };

  const handleCloseCheckInAndMarkAbsent = async () => {
    if (!profile || !selectedEvent) return;
    setFinalizingEvent(true);
    try {
      const res = await finalizeEventAttendance(selectedEvent, profile.uid);
      showToast(
        'Check-In Closed & Roster Finalized',
        'success',
        res.absentCount > 0
          ? `Marked ${res.absentCount} unchecked registered student(s) Absent and locked late remote check-ins.`
          : 'All registered students already had attendance marked; late remote check-ins are locked.'
      );
      await onRefresh();
    } catch (err) {
      showToast('Unable to finalize check-in', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setFinalizingEvent(false);
    }
  };

  const handleReopenCheckIn = async () => {
    if (!selectedEvent) return;
    setFinalizingEvent(true);
    try {
      await reopenEventAttendance(selectedEvent.id);
      showToast('Check-in reopened', 'info');
      await onRefresh();
    } catch (err) {
      showToast('Unable to reopen check-in', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setFinalizingEvent(false);
    }
  };

  const handleDownloadMySlip = () => {
    if (!alreadyMarked || !profile) return;
    downloadAttendanceSlipPdf({
      record: alreadyMarked,
      studentName: profile.name,
      division: myDivision,
      venue: selectedEvent?.venue,
      collegeName: settings.collegeName,
      academicSession: settings.academicSession,
    });
    showToast('Attendance slip PDF downloaded', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {isStaff && modeTab === 'projector'
              ? 'Live Seminar & Event Command'
              : '3-Step Check-In & My Pass'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isStaff && modeTab === 'projector'
              ? 'Project the live rotating QR code, monitor real-time check-ins, and finalize the hall roster.'
              : 'Verify your college identity, lock hall GPS, and scan or enter the live rotating code.'}
          </p>
        </div>

        {isStaff && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                void stopScanner();
                setModeTab('projector');
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                modeTab === 'projector' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Run Session (Projector)
            </button>
            <button
              type="button"
              onClick={() => {
                void stopScanner();
                setModeTab('checkin');
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                modeTab === 'checkin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Student Check-In View
            </button>
          </div>
        )}
      </div>

      {/* FACULTY RUN SESSION VIEW */}
      {isStaff && modeTab === 'projector' && (
        <div className="space-y-6">
          {/* Top Command Strip: Event Select + Finalize Action + Live Counters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Active Event Session
                </label>
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.date} · {ev.venue})
                    </option>
                  ))}
                </select>
              </div>

              {selectedEvent && (
                <div className="shrink-0">
                  {selectedEvent.attendanceClosed || selectedEvent.finalized || selectedEvent.locked ? (
                    <button
                      type="button"
                      disabled={finalizingEvent}
                      onClick={() => void handleReopenCheckIn()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs font-semibold hover:bg-amber-100 whitespace-nowrap"
                    >
                      <Unlock className="w-4 h-4" />
                      {finalizingEvent ? 'Reopening...' : 'Check-In Locked · Reopen'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={finalizingEvent}
                      onClick={() => void handleCloseCheckInAndMarkAbsent()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Lock className="w-4 h-4" />
                      {finalizingEvent
                        ? 'Finalizing Roster...'
                        : 'Close Check-In & Mark Remaining Absent'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {selectedEvent && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] font-medium text-slate-500">Registered Roster</p>
                  <p className="mt-1 text-2xl font-display font-bold text-slate-900 tabular-nums">
                    {sessionRoster.registered}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <p className="text-[11px] font-medium text-emerald-800">Present in Hall</p>
                  <p className="mt-1 text-2xl font-display font-bold text-emerald-700 tabular-nums">
                    {sessionRoster.present}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200">
                  <p className="text-[11px] font-medium text-blue-800">Pending Check-In</p>
                  <p className="mt-1 text-2xl font-display font-bold text-blue-700 tabular-nums">
                    {sessionRoster.pending}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-200">
                  <p className="text-[11px] font-medium text-red-800">Marked Absent</p>
                  <p className="mt-1 text-2xl font-display font-bold text-red-700 tabular-nums">
                    {sessionRoster.absent}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Projector Stage */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              {selectedEvent && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Hall Verification Settings</span>
                  </div>
                  <p className="text-slate-600">
                    Hall Pin: <span className="font-semibold text-slate-900">{clampGeofenceRadius(selectedEvent.geofenceRadiusMeters)}m radius</span> ·{' '}
                    Window: <span className="font-semibold text-slate-900">{rotateIntervalSec}s rotation</span>
                  </p>
                  <p className="text-slate-500">
                    {selectedEvent.date} · {selectedEvent.startTime} – {selectedEvent.endTime} · {selectedEvent.venue}
                  </p>
                </div>
              )}

              <div className="p-6 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 text-white space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-blue-100">
                    Live Rotating Hall Code
                  </span>
                  <button
                    type="button"
                    disabled={isEventCheckInLocked}
                    onClick={() => void handleRegenerate(false)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-white hover:text-blue-100 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Rotate Now
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <p className="font-mono text-3xl sm:text-4xl font-bold tracking-wider">
                    {loadingCode ? '••••••' : eventCode || '—'}
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="p-2.5 rounded-xl bg-white/15 hover:bg-white/25 transition-colors shrink-0"
                    title="Copy attendance code"
                    aria-label="Copy attendance code"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>

                {/* Big Countdown Strip */}
                <div className="pt-3 border-t border-white/15 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={rotateIntervalSec}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        setRotateIntervalSec(next);
                        setSecondsRemaining(next);
                        void handleRegenerate(true, next);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white/15 text-white border border-white/20 text-xs"
                    >
                      <option value={15} className="text-slate-900">Rotate: 15s</option>
                      <option value={30} className="text-slate-900">Rotate: 30s</option>
                      <option value={60} className="text-slate-900">Rotate: 60s</option>
                      <option value={120} className="text-slate-900">Rotate: 2m</option>
                      <option value={300} className="text-slate-900">Rotate: 5m</option>
                    </select>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-lg font-bold tabular-nums">
                        {autoRotatePaused ? 'Paused' : `${secondsRemaining}s`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAutoRotatePaused((p) => !p)}
                        className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                        title={autoRotatePaused ? 'Resume rotation' : 'Pause rotation'}
                      >
                        {autoRotatePaused ? (
                          <Play className="w-4 h-4" />
                        ) : (
                          <Pause className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="h-2 w-full rounded-full bg-white/20 overflow-hidden">
                    <div
                      className="h-full bg-white transition-all duration-1000"
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(100, Math.round((secondsRemaining / Math.max(1, rotateIntervalSec)) * 100))
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-blue-100 leading-relaxed">
                  Project this screen inside the hall. Students outside the hall cannot see the rotating code and are blocked by the {selectedEvent ? clampGeofenceRadius(selectedEvent.geofenceRadiusMeters) : 25}m GPS pin.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center">
              {!selectedEvent || !qrPayload ? (
                <div className="py-12">
                  <QrCode className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-slate-500">
                    Select an event to project its live venue QR code.
                  </p>
                </div>
              ) : selectedEvent.attendanceClosed || selectedEvent.finalized || selectedEvent.locked ? (
                <div className="py-12 max-w-md space-y-2.5">
                  <Lock className="w-12 h-12 text-amber-600 mx-auto" />
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Check-In Closed &amp; Roster Finalized
                  </h2>
                  <p className="text-xs text-slate-600">
                    In-hall check-in for {selectedEvent.title} is locked. {sessionRoster.absent} registered student(s) without verified check-in are marked Absent.
                  </p>
                </div>
              ) : (
                <>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-violet-700 mb-2 tabular-nums">
                    <Timer className="w-4 h-4" />
                    {autoRotatePaused
                      ? 'Auto-rotation paused · Click Rotate Now to refresh'
                      : `Live Venue QR · Rotates in ${secondsRemaining}s`}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 mb-5">
                    {selectedEvent.title}
                  </h2>
                  <div className="p-6 rounded-2xl bg-white border-2 border-slate-200 shadow-xs">
                    <QRCodeSVG value={qrPayload} size={248} level="M" includeMargin />
                  </div>
                  <p className="mt-5 text-sm text-slate-600 max-w-md">
                    Scan with AttendX inside {selectedEvent.venue} or enter code{' '}
                    <span className="font-mono font-bold text-slate-900 text-base">{eventCode}</span>.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Live Session Roster Search (ISTU No. & Division) */}
          {selectedEvent && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Live Session Roster Lookup
                  </h2>
                  <p className="text-xs text-slate-500">
                    Search checked-in or pending students by ISTU No., name, or division (e.g. TB1).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
                  {(
                    [
                      { id: 'all', label: `All (${sessionRoster.registered})` },
                      { id: 'present', label: `Present (${sessionRoster.present})` },
                      { id: 'pending', label: `Pending (${sessionRoster.pending})` },
                      { id: 'absent', label: `Absent (${sessionRoster.absent})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSessionStatusFilter(t.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors tabular-nums whitespace-nowrap ${
                        sessionStatusFilter === t.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative sm:col-span-2">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={sessionSearch}
                    onChange={(e) => setSessionSearch(e.target.value)}
                    placeholder="Search ISTU No. or student name..."
                    className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <input
                  type="text"
                  value={sessionDivisionFilter}
                  onChange={(e) => setSessionDivisionFilter(e.target.value.toUpperCase())}
                  placeholder="Filter Division (e.g. TB1)"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="py-2.5 pr-3">ISTU No.</th>
                      <th className="py-2.5 px-2">Student Name</th>
                      <th className="py-2.5 px-2">Division</th>
                      <th className="py-2.5 px-2">Department</th>
                      <th className="py-2.5 px-2">Status</th>
                      <th className="py-2.5 pl-2">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sessionRoster.rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          No registered students match the current filter.
                        </td>
                      </tr>
                    ) : (
                      sessionRoster.rows.slice(0, 50).map((row) => (
                        <tr key={row.studentUid} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                            {row.rollNumber}
                          </td>
                          <td className="py-2.5 px-2 font-medium text-slate-900">
                            {row.studentName}
                          </td>
                          <td className="py-2.5 px-2 font-mono text-slate-700">
                            {row.division}
                          </td>
                          <td className="py-2.5 px-2 text-slate-600">{row.department}</td>
                          <td className="py-2.5 px-2">
                            <span
                              className={`font-semibold uppercase ${
                                row.status === 'present'
                                  ? 'text-emerald-700'
                                  : row.status === 'absent'
                                  ? 'text-red-600'
                                  : 'text-blue-700'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-2.5 pl-2 text-slate-600">
                            {row.record
                              ? row.record.verifiedDistanceMeters !== undefined
                                ? `${row.record.verifiedDistanceMeters}m · ${row.record.method.toUpperCase()}`
                                : row.record.verificationNote || row.record.method.toUpperCase()
                              : 'Awaiting in-hall check-in'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STUDENT 3-STEP CHECK-IN & MY PASS VIEW */}
      {(!isStaff || modeTab === 'checkin') && (
        <div className="space-y-6">
          {/* Focused Event Selector + 3-Step Check-In Checklist Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Event to Check In
                </label>
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {(myRegisteredEvents.length > 0 ? myRegisteredEvents : activeEvents).map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.date} · {ev.venue})
                    </option>
                  ))}
                </select>
                {myRegisteredEvents.length === 0 && (
                  <p className="text-[11px] text-amber-700 mt-1.5">
                    Register for an event first before submitting in-hall attendance.
                  </p>
                )}
              </div>

              {selectedEvent && (
                <button
                  type="button"
                  disabled={checkingPreflight}
                  onClick={handleRunPreflightCheck}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <MapPin className="w-4 h-4 text-blue-600" />
                  {checkingPreflight ? 'Locking Hall GPS...' : 'Verify Hall GPS Lock'}
                </button>
              )}
            </div>

            {/* 3-Step Live Verification Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              {/* Step 1 */}
              <div
                className={`p-3.5 rounded-xl border ${
                  !studentEligibilityError
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <BadgeCheck
                    className={`w-4 h-4 shrink-0 ${
                      !studentEligibilityError ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  />
                  <span>1. @ghristu.edu.in &amp; ISTU Verified</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-700 font-mono">
                  {!studentEligibilityError
                    ? `${profile?.rollNumber}${myDivision !== '—' ? ` · Div ${myDivision}` : ''}`
                    : 'Update institutional email / ISTU No.'}
                </p>
              </div>

              {/* Step 2 */}
              <div
                className={`p-3.5 rounded-xl border ${
                  alreadyMarked?.verifiedDistanceMeters !== undefined || gpsLockInfo?.passed
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : gpsLockInfo && !gpsLockInfo.passed
                    ? 'bg-red-50 border-red-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <MapPin
                    className={`w-4 h-4 shrink-0 ${
                      alreadyMarked?.verifiedDistanceMeters !== undefined || gpsLockInfo?.passed
                        ? 'text-emerald-600'
                        : gpsLockInfo && !gpsLockInfo.passed
                        ? 'text-red-600'
                        : 'text-blue-600'
                    }`}
                  />
                  <span>2. Hall GPS Lock</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-700">
                  {alreadyMarked?.verifiedDistanceMeters !== undefined
                    ? `Verified inside hall (${alreadyMarked.verifiedDistanceMeters}m)`
                    : gpsLockInfo
                    ? gpsLockInfo.summary
                    : selectedEvent
                    ? `Requires within ${clampGeofenceRadius(selectedEvent.geofenceRadiusMeters)}m of ${selectedEvent.venue}`
                    : 'Select an event'}
                </p>
              </div>

              {/* Step 3 */}
              <div
                className={`p-3.5 rounded-xl border ${
                  alreadyMarked?.status === 'present'
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : alreadyMarked?.status === 'absent' || isEventCheckInLocked
                    ? 'bg-red-50 border-red-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Timer
                    className={`w-4 h-4 shrink-0 ${
                      alreadyMarked?.status === 'present'
                        ? 'text-emerald-600'
                        : alreadyMarked?.status === 'absent' || isEventCheckInLocked
                        ? 'text-red-600'
                        : 'text-violet-600'
                    }`}
                  />
                  <span>3. Rotating Code / QR</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-700">
                  {alreadyMarked
                    ? `Recorded ${alreadyMarked.status.toUpperCase()} (${alreadyMarked.method.toUpperCase()})`
                    : isEventCheckInLocked
                    ? 'Session check-in closed'
                    : selectedEvent
                    ? `Active ${Math.max(15, selectedEvent.autoRotateSeconds || 60)}s in-hall code window`
                    : 'Awaiting live hall QR or code'}
                </p>
              </div>
            </div>
          </div>

          {/* Visual "Why Blocked" Reason Banner */}
          {blockedReason && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-red-900">{blockedReason.title}</p>
                  <p className="text-xs text-red-800 mt-0.5 leading-relaxed">
                    {blockedReason.detail}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                {(blockedReason.category === 'gps_range' ||
                  blockedReason.category === 'gps_denied') && (
                  <button
                    type="button"
                    onClick={handleRunPreflightCheck}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap"
                  >
                    Retry Hall GPS
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBlockedReason(null)}
                  className="px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-800 text-xs font-semibold hover:bg-red-100 whitespace-nowrap"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {studentEligibilityError && !blockedReason && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
              {studentEligibilityError}
            </div>
          )}

          {isEventCheckInLocked && !alreadyMarked && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs font-medium flex items-center gap-2">
              <Lock className="w-4 h-4 text-red-600 shrink-0" />
              <span>
                Attendance check-in is closed and finalized for {selectedEvent?.title}. Late remote check-ins are blocked.
              </span>
            </div>
          )}

          {gateCheckStatus && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-medium">
              {gateCheckStatus}
            </div>
          )}

          {/* Attendance Receipt / Digital Pass (shown when attendance is recorded) */}
          {alreadyMarked && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      alreadyMarked.status === 'present'
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-red-50 text-red-600'
                    }`}
                  >
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Digital Attendance Pass · {settings.collegeName}
                    </p>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      {alreadyMarked.eventTitle}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 self-start sm:self-auto">
                  <span
                    className={`px-3 py-1 rounded-lg text-xs font-bold uppercase ${
                      alreadyMarked.status === 'present'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {alreadyMarked.status}
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadMySlip}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Slip (PDF)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 block">Student Name</span>
                  <span className="font-semibold text-slate-900">{alreadyMarked.studentName}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">ISTU No. &amp; Division</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {alreadyMarked.rollNumber}
                    {myDivision !== '—' ? ` · ${myDivision}` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Recorded Timestamp</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatDateTime(alreadyMarked.markedAt)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Verification Summary</span>
                  <span className="font-semibold text-slate-900">
                    {alreadyMarked.verifiedDistanceMeters !== undefined
                      ? `${alreadyMarked.verifiedDistanceMeters}m GPS · ${alreadyMarked.method.toUpperCase()}`
                      : alreadyMarked.verificationNote || alreadyMarked.method.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Check-In Inputs (QR Scanner + Rotating Code Entry) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Method 1: QR Scanner */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Scan Hall QR Code
                  </h2>
                  <p className="text-xs text-slate-500">
                    Scan the live rotating QR projected inside the seminar hall.
                  </p>
                </div>
              </div>

              <div
                id="qr-reader-region"
                className="w-full min-h-[240px] rounded-2xl bg-slate-950/5 border border-dashed border-slate-300 flex items-center justify-center overflow-hidden"
              >
                {!scannerActive && (
                  <div className="text-center p-6">
                    <Camera className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                    <p className="text-xs text-slate-600">
                      Camera preview appears here while scanning.
                    </p>
                  </div>
                )}
              </div>
              <div id="qr-file-temp" className="hidden" />

              <div className="flex flex-wrap gap-3">
                {!scannerActive ? (
                  <button
                    type="button"
                    disabled={isEventCheckInLocked || Boolean(alreadyMarked)}
                    onClick={startCameraScanner}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4" />
                    Start Camera Scanner
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void stopScanner()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap"
                  >
                    <StopCircle className="w-4 h-4" />
                    Stop Scanner
                  </button>
                )}

                <label
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold whitespace-nowrap ${
                    isEventCheckInLocked || Boolean(alreadyMarked)
                      ? 'opacity-50 pointer-events-none'
                      : 'hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  Upload QR Image
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isEventCheckInLocked || Boolean(alreadyMarked)}
                    onChange={handleQrFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Method 2: Unique Attendance Code */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Enter Live Rotating Code
                  </h2>
                  <p className="text-xs text-slate-500">
                    Type the live code displayed on the hall screen before it rotates.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCodeSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Rotating Event Code
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isEventCheckInLocked || Boolean(alreadyMarked)}
                    value={manualCodeInput}
                    onChange={(e) => setManualCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. SEMI-8492"
                    className="w-full px-4 py-3 rounded-xl border border-slate-300 text-base font-mono uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-violet-600 disabled:bg-slate-50"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingCode || Boolean(alreadyMarked) || isEventCheckInLocked}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-semibold hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 transition-colors"
                >
                  {alreadyMarked
                    ? 'Attendance Pass Issued'
                    : isEventCheckInLocked
                    ? 'Check-In Closed & Locked'
                    : submittingCode
                    ? 'Verifying Hall GPS & Code...'
                    : 'Confirm In-Hall Attendance'}
                </button>
              </form>

              <p className="text-[11px] text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
                Both methods verify your @ghristu.edu.in registration, 15-character ISTU No., tight seminar hall GPS coordinates, and the active rotating code window.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
