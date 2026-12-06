import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import {
  AcademicYear,
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatus,
  CollegeEvent,
  CollegeSettings,
  DEFAULT_POSTERS,
  EventCategory,
  EventCodeSecret,
  EventRegistration,
  EventStatus,
  FacultyRecord,
  NotificationItem,
  NotificationType,
  StudentRecord,
  UserProfile,
  UserRole,
} from '../types';
import { generateAttendanceCode, hashAttendanceCode } from '../utils/crypto';
import {
  clampGeofenceRadius,
  DEFAULT_CAMPUS_COORDS,
  isValidGeoCoordinates,
} from '../utils/presenceGates';
import { isValidCollegeEmail, isValidIstuNumber } from '../utils/validation';

const LEGACY_DEFAULT_COLLEGE_NAME = 'GH Raisoni Institute of Engineering & Technology';
export const OFFICIAL_COLLEGE_NAME = 'G H Raisoni International Skill Tech University Pune';

const DEFAULT_SETTINGS: CollegeSettings = {
  collegeName: OFFICIAL_COLLEGE_NAME,
  academicSession: '2026-27',
  contactEmail: 'events@campus-attendance.edu.in',
  contactPhone: '+91 20 6728 4900',
  campusAddress: 'Academic Innovation Block, University Campus Road, Pune 411045',
  enableQrAttendance: true,
  enableCodeAttendance: true,
};

function clampStr(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

export function buildAttendanceDocId(eventId: string, istuNo: string): string {
  const cleanEventId = clampStr(eventId, 128).replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanIstu = clampStr(istuNo, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return `${cleanEventId}_${cleanIstu}`;
}

export async function fetchCollegeSettings(): Promise<CollegeSettings> {
  const path = 'settings/collegeConfig';
  try {
    const snap = await getDoc(doc(db, 'settings', 'collegeConfig'));
    if (snap.exists()) {
      const data = snap.data() as CollegeSettings;
      if (!data.collegeName || data.collegeName === LEGACY_DEFAULT_COLLEGE_NAME) {
        return { ...data, collegeName: OFFICIAL_COLLEGE_NAME };
      }
      return data;
    }
    return DEFAULT_SETTINGS;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCollegeSettings(settings: CollegeSettings): Promise<void> {
  const path = 'settings/collegeConfig';
  try {
    await setDoc(doc(db, 'settings', 'collegeConfig'), {
      collegeName: clampStr(settings.collegeName, 160),
      academicSession: clampStr(settings.academicSession, 40),
      contactEmail: clampStr(settings.contactEmail, 200),
      contactPhone: clampStr(settings.contactPhone, 40),
      campusAddress: clampStr(settings.campusAddress, 300),
      enableQrAttendance: Boolean(settings.enableQrAttendance),
      enableCodeAttendance: Boolean(settings.enableCodeAttendance),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchEvents(): Promise<CollegeEvent[]> {
  const path = 'events';
  try {
    const q = query(collection(db, path), orderBy('date', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CollegeEvent, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchEventById(eventId: string): Promise<CollegeEvent | null> {
  const path = `events/${eventId}`;
  try {
    const snap = await getDoc(doc(db, 'events', eventId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<CollegeEvent, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function uploadEventPoster(file: File, eventId: string): Promise<string> {
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageRef = ref(storage, `event-posters/${eventId}_${Date.now()}_${cleanName}`);
  await uploadBytes(storageRef, file);
  return getDownloadURL(storageRef);
}

export interface SaveEventInput {
  id?: string;
  title: string;
  category: EventCategory;
  description: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  posterUrl?: string;
  maxCapacity: number;
  coordinatorId: string;
  coordinatorName: string;
  coordinatorDepartment?: string;
  status: EventStatus;
  featured: boolean;
  attendanceCode?: string;
  requireGeofence?: boolean;
  venueLat?: number;
  venueLng?: number;
  geofenceRadiusMeters?: number;
  autoRotateSeconds?: number;
  attendanceClosed?: boolean;
}

export async function saveEvent(
  input: SaveEventInput,
  actorUid: string,
  announce = true
): Promise<{ eventId: string; attendanceCode: string }> {
  const isNew = !input.id;
  const eventRef = isNew ? doc(collection(db, 'events')) : doc(db, 'events', input.id!);
  const eventId = eventRef.id;
  const code = (input.attendanceCode?.trim().toUpperCase() || generateAttendanceCode(input.category)).replace(
    /[^A-Z0-9-]/g,
    ''
  );
  const finalCode = code.length >= 4 ? code.slice(0, 20) : generateAttendanceCode('EVT');
  const attendanceCodeHash = await hashAttendanceCode(eventId, finalCode);
  const posterUrl = clampStr(input.posterUrl || DEFAULT_POSTERS[input.category], 2048);

  const autoRotateSeconds = Math.max(15, Math.min(3600, Number(input.autoRotateSeconds) || 60));
  const codeExpiresAt = Date.now() + autoRotateSeconds * 1000;
  const lat = input.venueLat ?? DEFAULT_CAMPUS_COORDS.lat;
  const lng = input.venueLng ?? DEFAULT_CAMPUS_COORDS.lng;
  if (!isValidGeoCoordinates(lat, lng)) {
    throw new Error('Venue GPS latitude and longitude must be valid non-zero coordinates.');
  }
  const gateFields: Record<string, unknown> = {
    requireGeofence: true,
    venueLat: Number(lat),
    venueLng: Number(lng),
    geofenceRadiusMeters: clampGeofenceRadius(input.geofenceRadiusMeters),
    autoRotateSeconds,
  };

  try {
    const batch = writeBatch(db);
    if (isNew) {
      batch.set(eventRef, {
        title: clampStr(input.title, 160),
        category: input.category,
        description: clampStr(input.description, 4000),
        date: clampStr(input.date, 10),
        startTime: clampStr(input.startTime, 20),
        endTime: clampStr(input.endTime, 20),
        venue: clampStr(input.venue, 160),
        posterUrl,
        maxCapacity: Math.max(1, Math.min(100000, Number(input.maxCapacity) || 100)),
        registeredCount: 0,
        presentCount: 0,
        coordinatorId: clampStr(input.coordinatorId, 128),
        coordinatorName: clampStr(input.coordinatorName, 120),
        coordinatorDepartment: clampStr(input.coordinatorDepartment || 'General', 100),
        status: input.status,
        attendanceCodeHash,
        featured: Boolean(input.featured),
        ...gateFields,
        codeExpiresAt,
        attendanceClosed: false,
        finalized: false,
        locked: false,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'eventCodes', eventId), {
        eventId,
        attendanceCode: finalCode,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      if (announce) {
        await createNotification({
          recipientUid: 'broadcast',
          targetRole: 'all',
          title: `New Event: ${clampStr(input.title, 100)}`,
          message: `${input.category} scheduled on ${input.date} at ${input.venue}. Registrations are now open.`,
          type: 'announcement',
          eventId,
          createdBy: actorUid,
        });
      }
    } else {
      const updatePayload: Record<string, unknown> = {
        title: clampStr(input.title, 160),
        category: input.category,
        description: clampStr(input.description, 4000),
        date: clampStr(input.date, 10),
        startTime: clampStr(input.startTime, 20),
        endTime: clampStr(input.endTime, 20),
        venue: clampStr(input.venue, 160),
        posterUrl,
        maxCapacity: Math.max(1, Math.min(100000, Number(input.maxCapacity) || 100)),
        coordinatorId: clampStr(input.coordinatorId, 128),
        coordinatorName: clampStr(input.coordinatorName, 120),
        coordinatorDepartment: clampStr(input.coordinatorDepartment || 'General', 100),
        status: input.status,
        featured: Boolean(input.featured),
        ...gateFields,
        updatedAt: serverTimestamp(),
      };
      if (input.attendanceCode) {
        updatePayload.attendanceCodeHash = attendanceCodeHash;
        updatePayload.codeExpiresAt = codeExpiresAt;
        batch.set(doc(db, 'eventCodes', eventId), {
          eventId,
          attendanceCode: finalCode,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(eventRef, updatePayload);
      await batch.commit();

      if (input.status === 'cancelled' && announce) {
        await createNotification({
          recipientUid: 'broadcast',
          targetRole: 'all',
          title: `Event Cancelled: ${clampStr(input.title, 100)}`,
          message: `The event scheduled on ${input.date} at ${input.venue} has been cancelled.`,
          type: 'cancellation',
          eventId,
          createdBy: actorUid,
        });
      }
    }
    return { eventId, attendanceCode: finalCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `events/${eventId}`);
  }
}

export async function deleteEvent(eventId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'events', eventId));
    batch.delete(doc(db, 'eventCodes', eventId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `events/${eventId}`);
  }
}

export async function fetchEventCode(eventId: string): Promise<EventCodeSecret | null> {
  const path = `eventCodes/${eventId}`;
  try {
    const snap = await getDoc(doc(db, 'eventCodes', eventId));
    if (!snap.exists()) return null;
    return snap.data() as EventCodeSecret;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function regenerateEventCode(
  eventId: string,
  actorUid: string,
  prefix = 'EVT',
  windowSeconds = 60
): Promise<{ code: string; codeExpiresAt: number }> {
  const newCode = generateAttendanceCode(prefix);
  const newHash = await hashAttendanceCode(eventId, newCode);
  const safeWindow = Math.max(15, Math.min(3600, Number(windowSeconds) || 60));
  const codeExpiresAt = Date.now() + safeWindow * 1000;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'events', eventId), {
      attendanceCodeHash: newHash,
      autoRotateSeconds: safeWindow,
      codeExpiresAt,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'eventCodes', eventId), {
      eventId,
      attendanceCode: newCode,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { code: newCode, codeExpiresAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `eventCodes/${eventId}`);
  }
}

export async function fetchStudents(): Promise<StudentRecord[]> {
  const path = 'students';
  try {
    const q = query(collection(db, path), orderBy('rollNumber', 'asc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveStudent(
  student: Omit<StudentRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const isNew = !student.id;
  const studentRef = isNew ? doc(collection(db, 'students')) : doc(db, 'students', student.id!);
  const payload = {
    name: clampStr(student.name, 120),
    rollNumber: clampStr(student.rollNumber, 40).replace(/[^a-zA-Z0-9_-]/g, ''),
    email: clampStr(student.email.toLowerCase(), 200),
    mobile: clampStr(student.mobile, 24),
    department: clampStr(student.department, 100),
    academicYear: student.academicYear as AcademicYear,
    division: clampStr(student.division, 20).toUpperCase(),
    ...(student.userId ? { userId: clampStr(student.userId, 128) } : {}),
    updatedAt: serverTimestamp(),
  };
  try {
    if (isNew) {
      await setDoc(studentRef, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(studentRef, payload);
    }
    return studentRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `students/${studentRef.id}`);
  }
}

export async function deleteStudent(studentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'students', studentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `students/${studentId}`);
  }
}

export async function fetchFaculty(): Promise<FacultyRecord[]> {
  const path = 'faculty';
  try {
    const q = query(collection(db, path), orderBy('name', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FacultyRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFaculty(
  faculty: Omit<FacultyRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const isNew = !faculty.id;
  const facultyRef = isNew ? doc(collection(db, 'faculty')) : doc(db, 'faculty', faculty.id!);
  const payload = {
    name: clampStr(faculty.name, 120),
    employeeId: clampStr(faculty.employeeId, 40).replace(/[^a-zA-Z0-9_-]/g, ''),
    email: clampStr(faculty.email.toLowerCase(), 200),
    mobile: clampStr(faculty.mobile || '', 24),
    department: clampStr(faculty.department, 100),
    designation: clampStr(faculty.designation, 80),
    ...(faculty.userId ? { userId: clampStr(faculty.userId, 128) } : {}),
    updatedAt: serverTimestamp(),
  };
  try {
    if (isNew) {
      await setDoc(facultyRef, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(facultyRef, payload);
    }
    return facultyRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `faculty/${facultyRef.id}`);
  }
}

export async function deleteFaculty(facultyId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'faculty', facultyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `faculty/${facultyId}`);
  }
}

export async function fetchRegistrations(studentUid?: string): Promise<EventRegistration[]> {
  const path = 'registrations';
  try {
    const q = studentUid
      ? query(collection(db, path), where('studentUid', '==', studentUid), limit(200))
      : query(collection(db, path), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventRegistration, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function registerForEvent(
  event: CollegeEvent,
  user: UserProfile
): Promise<void> {
  if (!isValidCollegeEmail(user.email)) {
    throw new Error('Only @ghristu.edu.in college email accounts can register for events.');
  }
  const normalizedIstu = (user.rollNumber || '').trim().toUpperCase();
  if (!isValidIstuNumber(normalizedIstu)) {
    throw new Error(
      'A valid 15-character ISTU No. (e.g. ISTU24010010073) is required in your profile before registering.'
    );
  }
  const regId = `${event.id}_${user.uid}`;
  const regRef = doc(db, 'registrations', regId);
  const eventRef = doc(db, 'events', event.id);
  let confirmedEventTitle = event.title;
  let confirmedEventDate = event.date;
  let confirmedStartTime = event.startTime;
  let confirmedVenue = event.venue;

  try {
    await runTransaction(db, async (tx) => {
      const [eventSnap, existingSnap] = await Promise.all([tx.get(eventRef), tx.get(regRef)]);
      if (!eventSnap.exists()) {
        throw new Error('Event record could not be found.');
      }
      const freshEvent = { id: eventSnap.id, ...(eventSnap.data() as Omit<CollegeEvent, 'id'>) };
      confirmedEventTitle = freshEvent.title;
      confirmedEventDate = freshEvent.date;
      confirmedStartTime = freshEvent.startTime;
      confirmedVenue = freshEvent.venue;

      if (freshEvent.status !== 'upcoming' && freshEvent.status !== 'ongoing') {
        throw new Error('Registrations are closed for this event.');
      }
      if (freshEvent.registeredCount >= freshEvent.maxCapacity) {
        throw new Error('This event has reached maximum capacity.');
      }

      if (existingSnap.exists()) {
        const currentStatus = existingSnap.data()?.status;
        if (currentStatus === 'registered') {
          throw new Error('You are already registered for this event.');
        }
        tx.update(regRef, {
          studentName: clampStr(user.name, 120),
          studentEmail: clampStr(user.email.trim().toLowerCase(), 200),
          rollNumber: clampStr(normalizedIstu, 40),
          department: clampStr(user.department || 'General', 100),
          academicYear: clampStr(user.academicYear || 'First Year', 30),
          division: clampStr(user.division || '', 20).toUpperCase(),
          status: 'registered',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(regRef, {
          eventId: freshEvent.id,
          eventTitle: clampStr(freshEvent.title, 160),
          eventDate: clampStr(freshEvent.date, 10),
          eventVenue: clampStr(freshEvent.venue, 160),
          eventCategory: clampStr(freshEvent.category, 60),
          studentUid: user.uid,
          studentName: clampStr(user.name, 120),
          studentEmail: clampStr(user.email.trim().toLowerCase(), 200),
          rollNumber: clampStr(normalizedIstu, 40),
          department: clampStr(user.department || 'General', 100),
          academicYear: clampStr(user.academicYear || 'First Year', 30),
          division: clampStr(user.division || '', 20).toUpperCase(),
          status: 'registered',
          registeredAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(eventRef, {
        registeredCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    });

    await createNotification({
      recipientUid: user.uid,
      targetRole: 'user',
      title: `Registration Confirmed: ${clampStr(confirmedEventTitle, 90)}`,
      message: `Your seat is confirmed for ${confirmedEventDate} (${confirmedStartTime}) at ${confirmedVenue}.`,
      type: 'registration',
      eventId: event.id,
      createdBy: user.uid,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already registered') ||
        error.message.includes('capacity') ||
        error.message.includes('Registrations are closed') ||
        error.message.includes('Event record') ||
        error.message.includes('ISTU') ||
        error.message.includes('@ghristu.edu.in'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `registrations/${regId}`);
  }
}

export async function cancelRegistration(
  registration: EventRegistration,
  actorUid: string
): Promise<void> {
  const regRef = doc(db, 'registrations', registration.id);
  const eventRef = doc(db, 'events', registration.eventId);
  try {
    await runTransaction(db, async (tx) => {
      const regSnap = await tx.get(regRef);
      if (!regSnap.exists() || regSnap.data()?.status !== 'registered') {
        throw new Error('This registration is already cancelled.');
      }
      tx.update(regRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      tx.update(eventRef, {
        registeredCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    });

    await createNotification({
      recipientUid: actorUid,
      targetRole: 'user',
      title: `Registration Cancelled: ${clampStr(registration.eventTitle, 90)}`,
      message: `Your registration for ${registration.eventDate} has been cancelled and your seat released.`,
      type: 'cancellation',
      eventId: registration.eventId,
      createdBy: actorUid,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already cancelled')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `registrations/${registration.id}`);
  }
}

export async function fetchAttendance(studentUid?: string): Promise<AttendanceRecord[]> {
  const path = 'attendance';
  try {
    const q = studentUid
      ? query(collection(db, path), where('studentUid', '==', studentUid), limit(200))
      : query(collection(db, path), limit(400));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function markSelfAttendance(
  event: CollegeEvent,
  user: UserProfile,
  submittedCode: string,
  method: 'qr' | 'code',
  audit: {
    verificationNote: string;
    verifiedDistanceMeters: number;
  }
): Promise<void> {
  if (!isValidCollegeEmail(user.email)) {
    throw new Error('Only signed-in @ghristu.edu.in student accounts are eligible to mark attendance.');
  }
  const userIstu = (user.rollNumber || '').trim().toUpperCase();
  if (!isValidIstuNumber(userIstu)) {
    throw new Error(
      'Eligibility check failed: your profile must have a valid 15-character ISTU No. (e.g. ISTU24010010073).'
    );
  }
  if (typeof audit?.verifiedDistanceMeters !== 'number' || !Number.isFinite(audit.verifiedDistanceMeters)) {
    throw new Error('GPS geofence verification is required before submitting attendance.');
  }

  const regId = `${event.id}_${user.uid}`;
  const attId = buildAttendanceDocId(event.id, userIstu);
  const legacyAttId = `${event.id}_${user.uid}`;
  const submittedHash = await hashAttendanceCode(event.id, submittedCode);
  let confirmedTitle = event.title;

  try {
    await runTransaction(db, async (tx) => {
      const eventRef = doc(db, 'events', event.id);
      const regRef = doc(db, 'registrations', regId);
      const attRef = doc(db, 'attendance', attId);
      const legacyAttRef = doc(db, 'attendance', legacyAttId);

      const [freshSnap, regSnap, attSnap, legacyAttSnap] = await Promise.all([
        tx.get(eventRef),
        tx.get(regRef),
        tx.get(attRef),
        tx.get(legacyAttRef),
      ]);

      if (!freshSnap.exists()) {
        throw new Error('Event record could not be found.');
      }
      const freshEvent = { id: freshSnap.id, ...(freshSnap.data() as Omit<CollegeEvent, 'id'>) };
      confirmedTitle = freshEvent.title;

      if (
        freshEvent.attendanceClosed ||
        freshEvent.finalized ||
        freshEvent.locked ||
        (freshEvent.status !== 'upcoming' && freshEvent.status !== 'ongoing')
      ) {
        throw new Error('Attendance check-in is closed and finalized for this event. Late remote check-ins are locked.');
      }
      if (
        !freshEvent.autoRotateSeconds ||
        freshEvent.autoRotateSeconds < 15 ||
        !freshEvent.codeExpiresAt ||
        freshEvent.codeExpiresAt <= 0
      ) {
        throw new Error(
          'Static attendance codes are disabled. A live rotating QR / dynamic event code is required.'
        );
      }
      if (Date.now() > freshEvent.codeExpiresAt) {
        throw new Error(
          'This rotating attendance code has expired. Scan the current live QR code displayed inside the venue.'
        );
      }

      if (submittedHash !== freshEvent.attendanceCodeHash) {
        throw new Error('Invalid, stale, or rotated attendance code for this event.');
      }

      if (!regSnap.exists() || regSnap.data()?.status !== 'registered') {
        throw new Error('You must have an active registration on the event roster before marking attendance.');
      }

      const regData = regSnap.data();
      const rosterIstu = String(regData?.rollNumber || '').trim().toUpperCase();
      const rosterEmail = String(regData?.studentEmail || '').trim().toLowerCase();
      if (!isValidIstuNumber(rosterIstu) || rosterIstu !== userIstu) {
        throw new Error(
          `Eligibility mismatch: your signed-in ISTU No. (${userIstu}) does not match the event roster ISTU No.`
        );
      }
      if (rosterEmail && rosterEmail !== user.email.trim().toLowerCase()) {
        throw new Error('Eligibility mismatch: your @ghristu.edu.in email does not match the event roster.');
      }

      const existingRecord = attSnap.exists()
        ? attSnap.data()
        : legacyAttSnap.exists()
        ? legacyAttSnap.data()
        : null;

      if (existingRecord) {
        if (existingRecord.status === 'absent' || existingRecord.locked || existingRecord.finalized) {
          throw new Error('Attendance is locked as Absent because check-in for this session has closed.');
        }
        throw new Error('Attendance has already been marked Present for this event and ISTU No.');
      }

      tx.set(attRef, {
        eventId: freshEvent.id,
        eventTitle: clampStr(freshEvent.title, 160),
        eventDate: clampStr(freshEvent.date, 10),
        studentUid: user.uid,
        studentName: clampStr(user.name, 120),
        rollNumber: clampStr(rosterIstu, 40),
        department: clampStr(regData?.department || user.department || 'General', 100),
        academicYear: clampStr(regData?.academicYear || user.academicYear || 'First Year', 30),
        status: 'present',
        method,
        verificationNote: clampStr(audit.verificationNote, 200),
        verifiedDistanceMeters: Math.max(0, Math.min(50000, Math.round(audit.verifiedDistanceMeters))),
        locked: false,
        finalized: false,
        markedBy: user.uid,
        markedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(eventRef, {
        presentCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    });

    await createNotification({
      recipientUid: user.uid,
      targetRole: 'user',
      title: `Attendance Marked: ${clampStr(confirmedTitle, 90)}`,
      message: `Present recorded via ${method === 'qr' ? 'QR Scan' : 'Rotating Code'} (${Math.round(audit.verifiedDistanceMeters)}m from venue).`,
      type: 'attendance',
      eventId: event.id,
      createdBy: user.uid,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Invalid') ||
        error.message.includes('active registration') ||
        error.message.includes('already been marked') ||
        error.message.includes('locked as Absent') ||
        error.message.includes('expired') ||
        error.message.includes('Static attendance') ||
        error.message.includes('Eligibility') ||
        error.message.includes('closed') ||
        error.message.includes('Event record'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `attendance/${attId}`);
  }
}

export async function markManualAttendance(
  event: CollegeEvent,
  student: {
    studentUid: string;
    studentName: string;
    rollNumber: string;
    department: string;
    academicYear?: string;
  },
  status: AttendanceStatus,
  facultyUid: string
): Promise<void> {
  const normalizedRoll = clampStr(student.rollNumber, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!normalizedRoll) {
    throw new Error('A valid ISTU / Roll No. is required to mark manual attendance.');
  }
  const attId = buildAttendanceDocId(event.id, normalizedRoll);
  const primaryAttRef = doc(db, 'attendance', attId);
  const legacyAttRef = doc(db, 'attendance', `${event.id}_${student.studentUid}`);
  const eventRef = doc(db, 'events', event.id);
  const note =
    status === 'present'
      ? 'Visually verified on roster by faculty/admin'
      : 'Marked absent by faculty/admin';

  try {
    await runTransaction(db, async (tx) => {
      const [eventSnap, primarySnap, legacySnap] = await Promise.all([
        tx.get(eventRef),
        tx.get(primaryAttRef),
        tx.get(legacyAttRef),
      ]);

      const eventData = eventSnap.exists() ? (eventSnap.data() as Partial<CollegeEvent>) : event;
      const isClosed = Boolean(eventData.attendanceClosed || eventData.finalized || eventData.locked);
      const existingSnap = primarySnap.exists() ? primarySnap : legacySnap.exists() ? legacySnap : null;

      if (!existingSnap) {
        tx.set(primaryAttRef, {
          eventId: event.id,
          eventTitle: clampStr(event.title, 160),
          eventDate: clampStr(event.date, 10),
          studentUid: clampStr(student.studentUid, 128),
          studentName: clampStr(student.studentName, 120),
          rollNumber: normalizedRoll,
          department: clampStr(student.department, 100),
          academicYear: clampStr(student.academicYear || 'First Year', 30),
          status,
          method: 'manual' as AttendanceMethod,
          verificationNote: note,
          locked: isClosed,
          finalized: isClosed,
          markedBy: facultyUid,
          markedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (status === 'present') {
          tx.update(eventRef, {
            presentCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const prevStatus = existingSnap.data()?.status as AttendanceStatus;
        tx.update(existingSnap.ref, {
          status,
          method: 'manual',
          verificationNote: note,
          locked: isClosed,
          finalized: isClosed,
          markedBy: facultyUid,
          updatedAt: serverTimestamp(),
        });
        if (prevStatus !== status) {
          tx.update(eventRef, {
            presentCount: increment(status === 'present' ? 1 : -1),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendance/${attId}`);
  }
}

export async function finalizeEventAttendance(
  event: CollegeEvent,
  actorUid: string
): Promise<{ absentCount: number }> {
  try {
    await updateDoc(doc(db, 'events', event.id), {
      attendanceClosed: true,
      finalized: true,
      locked: true,
      updatedAt: serverTimestamp(),
    });

    const regSnap = await getDocs(
      query(collection(db, 'registrations'), where('eventId', '==', event.id), limit(500))
    );

    const eligibleRegistrations = regSnap.docs
      .map((d) => d.data() as Omit<EventRegistration, 'id'>)
      .filter((reg) => {
        const cleanRoll = clampStr(reg.rollNumber, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        return reg.status === 'registered' && cleanRoll.length > 0;
      });

    let newlyMarkedAbsent = 0;
    const chunkSize = 150;

    for (let i = 0; i < eligibleRegistrations.length; i += chunkSize) {
      const chunk = eligibleRegistrations.slice(i, i + chunkSize);
      const chunkAbsentCount = await runTransaction(db, async (tx) => {
        const targets = chunk.map((reg) => {
          const istu = clampStr(reg.rollNumber, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
          return {
            reg,
            istu,
            primaryRef: doc(db, 'attendance', buildAttendanceDocId(event.id, istu)),
            legacyRef: doc(db, 'attendance', `${event.id}_${reg.studentUid}`),
          };
        });

        const snapshots = await Promise.all(
          targets.map(async (item) => {
            const [primarySnap, legacySnap] = await Promise.all([
              tx.get(item.primaryRef),
              tx.get(item.legacyRef),
            ]);
            return { ...item, primarySnap, legacySnap };
          })
        );

        let absentWrites = 0;
        for (const item of snapshots) {
          const existingSnap = item.primarySnap.exists()
            ? item.primarySnap
            : item.legacySnap.exists()
            ? item.legacySnap
            : null;

          if (existingSnap) {
            const existingData = existingSnap.data();
            if (existingData?.status === 'present') {
              continue;
            }
            if (!existingData?.locked || !existingData?.finalized) {
              tx.update(existingSnap.ref, {
                locked: true,
                finalized: true,
                markedBy: actorUid,
                updatedAt: serverTimestamp(),
              });
            }
            continue;
          }

          tx.set(item.primaryRef, {
            eventId: event.id,
            eventTitle: clampStr(event.title, 160),
            eventDate: clampStr(event.date, 10),
            studentUid: clampStr(item.reg.studentUid, 128),
            studentName: clampStr(item.reg.studentName, 120),
            rollNumber: item.istu,
            department: clampStr(item.reg.department || 'General', 100),
            academicYear: clampStr(item.reg.academicYear || 'First Year', 30),
            status: 'absent',
            method: 'manual',
            verificationNote: 'Absent — did not complete verified in-hall check-in before close',
            locked: true,
            finalized: true,
            markedBy: actorUid,
            markedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          absentWrites += 1;
        }
        return absentWrites;
      });
      newlyMarkedAbsent += chunkAbsentCount;
    }

    return { absentCount: newlyMarkedAbsent };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `events/${event.id}`);
  }
}

export async function reopenEventAttendance(eventId: string): Promise<void> {
  const path = `events/${eventId}`;
  try {
    await updateDoc(doc(db, 'events', eventId), {
      attendanceClosed: false,
      finalized: false,
      locked: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createNotification(input: {
  recipientUid: string;
  targetRole: 'all' | 'student' | 'faculty' | 'admin' | 'user';
  title: string;
  message: string;
  type: NotificationType;
  eventId?: string;
  createdBy: string;
}): Promise<void> {
  const path = 'notifications';
  try {
    await addDoc(collection(db, path), {
      recipientUid: clampStr(input.recipientUid, 128),
      targetRole: input.targetRole,
      title: clampStr(input.title, 160),
      message: clampStr(input.message, 1000),
      type: input.type,
      ...(input.eventId ? { eventId: clampStr(input.eventId, 128) } : {}),
      isRead: false,
      createdBy: clampStr(input.createdBy, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchNotificationsForUser(
  userUid: string,
  role: UserRole
): Promise<(NotificationItem & { readByUser: boolean })[]> {
  try {
    const personalQ = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', userUid),
      limit(50)
    );
    const broadcastQ = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', 'broadcast'),
      limit(50)
    );
    const readsQ = query(
      collection(db, 'notificationReads'),
      where('userUid', '==', userUid),
      limit(100)
    );

    const [personalSnap, broadcastSnap, readsSnap] = await Promise.all([
      getDocs(personalQ),
      getDocs(broadcastQ),
      getDocs(readsQ),
    ]);

    const readReceiptSet = new Set(readsSnap.docs.map((d) => d.data().notificationId as string));
    const items: (NotificationItem & { readByUser: boolean })[] = [];

    personalSnap.docs.forEach((d) => {
      const data = d.data() as Omit<NotificationItem, 'id'>;
      items.push({ id: d.id, ...data, readByUser: Boolean(data.isRead) });
    });

    broadcastSnap.docs.forEach((d) => {
      const data = d.data() as Omit<NotificationItem, 'id'>;
      if (data.targetRole === 'all' || data.targetRole === role) {
        items.push({
          id: d.id,
          ...data,
          readByUser: readReceiptSet.has(d.id),
        });
      }
    });

    items.sort((a, b) => {
      const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
      const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
      return bSec - aSec;
    });

    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(
  notification: NotificationItem,
  userUid: string
): Promise<void> {
  try {
    if (notification.recipientUid === userUid) {
      await updateDoc(doc(db, 'notifications', notification.id), { isRead: true });
    } else {
      const receiptId = `${notification.id}_${userUid}`;
      await setDoc(doc(db, 'notificationReads', receiptId), {
        notificationId: notification.id,
        userUid,
        readAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `notifications/${notification.id}`);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRole(targetUid: string, role: UserRole): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncOwnStudentDetails(
  uid: string,
  email: string,
  details: {
    department?: string;
    academicYear?: string;
    division?: string;
    mobile?: string;
  }
): Promise<void> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const [regSnap, stuSnap] = await Promise.all([
      getDocs(query(collection(db, 'registrations'), where('studentUid', '==', uid), limit(200))),
      getDocs(query(collection(db, 'students'), where('email', '==', cleanEmail), limit(5))),
    ]);

    const batch = writeBatch(db);
    let writeCount = 0;

    for (const regDoc of regSnap.docs) {
      const regData = regDoc.data();
      const regUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      let changed = false;

      if (details.department && regData.department !== details.department) {
        regUpdates.department = clampStr(details.department, 100);
        changed = true;
      }
      if (details.academicYear && regData.academicYear !== details.academicYear) {
        regUpdates.academicYear = clampStr(details.academicYear, 30);
        changed = true;
      }
      if (typeof details.division === 'string') {
        const nextDiv = clampStr(details.division, 20).toUpperCase();
        if (regData.division !== nextDiv) {
          regUpdates.division = nextDiv;
          changed = true;
        }
      }

      if (changed && writeCount < 450) {
        batch.update(regDoc.ref, regUpdates);
        writeCount += 1;
      }
    }

    for (const stuDoc of stuSnap.docs) {
      const stuData = stuDoc.data();
      const stuUpdates: Record<string, unknown> = {
        userId: uid,
        updatedAt: serverTimestamp(),
      };
      let changed = stuData.userId !== uid;

      if (details.mobile && details.mobile.trim().length >= 7 && stuData.mobile !== details.mobile.trim()) {
        stuUpdates.mobile = clampStr(details.mobile, 24);
        changed = true;
      }
      if (details.department && details.department.trim().length >= 2 && stuData.department !== details.department) {
        stuUpdates.department = clampStr(details.department, 100);
        changed = true;
      }
      if (
        details.academicYear &&
        ['First Year', 'Second Year', 'Third Year', 'Final Year'].includes(details.academicYear) &&
        stuData.academicYear !== details.academicYear
      ) {
        stuUpdates.academicYear = details.academicYear;
        changed = true;
      }
      if (details.division && details.division.trim().length >= 1) {
        const nextDiv = clampStr(details.division, 20).toUpperCase();
        if (stuData.division !== nextDiv) {
          stuUpdates.division = nextDiv;
          changed = true;
        }
      }

      if (changed && writeCount < 450) {
        batch.update(stuDoc.ref, stuUpdates);
        writeCount += 1;
      }
    }

    if (writeCount > 0) {
      await batch.commit();
    }
  } catch {
    // Non-blocking secondary sync; primary users/{uid} document is already updated
  }
}

export async function seedSampleDataset(adminUser: UserProfile): Promise<{ created: boolean; message: string }> {
  try {
    const existingEvents = await getDocs(query(collection(db, 'events'), limit(1)));
    if (!existingEvents.empty) {
      return {
        created: false,
        message: 'Sample dataset is already present in Firestore.',
      };
    }

    const facultySeeds = [
      {
        id: 'fac_dr_patil',
        name: 'Dr. Ananya Deshmukh',
        employeeId: 'FAC-CE-104',
        email: 'ananya.deshmukh@campus.edu.in',
        mobile: '+91 98220 45110',
        department: 'Computer Engineering',
        designation: 'Associate Professor',
      },
      {
        id: 'fac_prof_kulkarni',
        name: 'Prof. Rajesh Kulkarni',
        employeeId: 'FAC-AI-208',
        email: 'rajesh.kulkarni@campus.edu.in',
        mobile: '+91 98230 88219',
        department: 'Artificial Intelligence & Data Science',
        designation: 'Assistant Professor',
      },
      {
        id: 'fac_dr_mehta',
        name: 'Dr. Priya Nair',
        employeeId: 'FAC-ET-119',
        email: 'priya.nair@campus.edu.in',
        mobile: '+91 97654 22014',
        department: 'Electronics & Telecommunication',
        designation: 'Head of Cultural Affairs',
      },
    ];

    const studentSeeds: (Omit<StudentRecord, 'createdAt' | 'updatedAt'>)[] = [
      {
        id: 'stu_cs_01',
        name: 'Aarav Sharma',
        rollNumber: 'ISTU24010010001',
        email: 'aarav.sharma.ce@ghristu.edu.in',
        mobile: '+91 98901 11201',
        department: 'Computer Engineering',
        academicYear: 'Third Year',
        division: 'TB1',
      },
      {
        id: 'stu_cs_02',
        name: 'Diya Joshi',
        rollNumber: 'ISTU24010010002',
        email: 'diya.joshi.ce@ghristu.edu.in',
        mobile: '+91 98901 11202',
        department: 'Computer Engineering',
        academicYear: 'Third Year',
        division: 'TB1',
      },
      {
        id: 'stu_ai_03',
        name: 'Rohan Verma',
        rollNumber: 'ISTU24010010003',
        email: 'rohan.verma.ai@ghristu.edu.in',
        mobile: '+91 98901 11203',
        department: 'Artificial Intelligence & Data Science',
        academicYear: 'Second Year',
        division: 'TB2',
      },
      {
        id: 'stu_it_04',
        name: 'Sneha Patel',
        rollNumber: 'ISTU24010010004',
        email: 'sneha.patel.it@ghristu.edu.in',
        mobile: '+91 98901 11204',
        department: 'Information Technology',
        academicYear: 'Final Year',
        division: 'TA1',
      },
      {
        id: 'stu_et_05',
        name: 'Kabir Malhotra',
        rollNumber: 'ISTU24010010005',
        email: 'kabir.malhotra.et@ghristu.edu.in',
        mobile: '+91 98901 11205',
        department: 'Electronics & Telecommunication',
        academicYear: 'Second Year',
        division: 'TA2',
      },
      {
        id: 'stu_me_06',
        name: 'Meera Iyer',
        rollNumber: 'ISTU24010010006',
        email: 'meera.iyer.me@ghristu.edu.in',
        mobile: '+91 98901 11206',
        department: 'Mechanical Engineering',
        academicYear: 'First Year',
        division: 'TC1',
      },
    ];

    const eventSeeds = [
      {
        id: 'evt_hackathon_2026',
        title: 'National AI & Cloud Hackathon 2026',
        category: 'Hackathons' as EventCategory,
        description:
          'A 24-hour inter-collegiate software engineering sprint focused on civic infrastructure, sustainability, and campus automation.',
        date: '2026-12-18',
        startTime: '09:00',
        endTime: '18:00',
        venue: 'Innovation Center Glass Atrium',
        posterUrl: DEFAULT_POSTERS['Hackathons'],
        maxCapacity: 240,
        registeredCount: 3,
        presentCount: 2,
        coordinatorId: 'fac_dr_patil',
        coordinatorName: 'Dr. Ananya Deshmukh',
        coordinatorDepartment: 'Computer Engineering',
        status: 'upcoming' as EventStatus,
        code: 'HACK-2026',
        featured: true,
      },
      {
        id: 'evt_robotics_workshop',
        title: 'Autonomous Robotics & ROS2 Workshop',
        category: 'Workshops' as EventCategory,
        description:
          'Hands-on hardware laboratory session covering sensor fusion, PID control, and embedded Linux deployment on autonomous rovers.',
        date: '2026-12-22',
        startTime: '10:30',
        endTime: '16:00',
        venue: 'Mechatronics Lab 302',
        posterUrl: DEFAULT_POSTERS['Workshops'],
        maxCapacity: 80,
        registeredCount: 2,
        presentCount: 1,
        coordinatorId: 'fac_prof_kulkarni',
        coordinatorName: 'Prof. Rajesh Kulkarni',
        coordinatorDepartment: 'Artificial Intelligence & Data Science',
        status: 'upcoming' as EventStatus,
        code: 'ROBO-302',
        featured: true,
      },
      {
        id: 'evt_cultural_fest',
        title: 'Antarang Annual Cultural Festival',
        category: 'College Festivals' as EventCategory,
        description:
          'Flagship campus music, performing arts, and drama evening hosted at the main university open-air amphitheater.',
        date: '2026-12-28',
        startTime: '17:00',
        endTime: '21:30',
        venue: 'Central Amphitheater',
        posterUrl: DEFAULT_POSTERS['College Festivals'],
        maxCapacity: 600,
        registeredCount: 1,
        presentCount: 0,
        coordinatorId: 'fac_dr_mehta',
        coordinatorName: 'Dr. Priya Nair',
        coordinatorDepartment: 'Electronics & Telecommunication',
        status: 'upcoming' as EventStatus,
        code: 'FEST-2026',
        featured: true,
      },
      {
        id: 'evt_athletics_meet',
        title: 'Inter-Department Track & Field Meet',
        category: 'Sports Events' as EventCategory,
        description:
          'Annual collegiate track championships featuring 100m, 400m relay, long jump, and departmental trophy qualifiers.',
        date: '2026-11-20',
        startTime: '07:30',
        endTime: '13:30',
        venue: 'University Athletics Stadium',
        posterUrl: DEFAULT_POSTERS['Sports Events'],
        maxCapacity: 300,
        registeredCount: 3,
        presentCount: 3,
        coordinatorId: 'fac_dr_mehta',
        coordinatorName: 'Dr. Priya Nair',
        coordinatorDepartment: 'Electronics & Telecommunication',
        status: 'completed' as EventStatus,
        code: 'SPRT-100',
        featured: false,
      },
    ];

    const batch1 = writeBatch(db);

    for (const f of facultySeeds) {
      batch1.set(doc(db, 'faculty', f.id), {
        name: f.name,
        employeeId: f.employeeId,
        email: f.email,
        mobile: f.mobile,
        department: f.department,
        designation: f.designation,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const s of studentSeeds) {
      batch1.set(doc(db, 'students', s.id), {
        name: s.name,
        rollNumber: s.rollNumber,
        email: s.email,
        mobile: s.mobile,
        department: s.department,
        academicYear: s.academicYear,
        division: s.division,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const e of eventSeeds) {
      const codeHash = await hashAttendanceCode(e.id, e.code);
      batch1.set(doc(db, 'events', e.id), {
        title: e.title,
        category: e.category,
        description: e.description,
        date: e.date,
        startTime: e.startTime,
        endTime: e.endTime,
        venue: e.venue,
        posterUrl: e.posterUrl,
        maxCapacity: e.maxCapacity,
        registeredCount: e.registeredCount,
        presentCount: e.presentCount,
        coordinatorId: e.coordinatorId,
        coordinatorName: e.coordinatorName,
        coordinatorDepartment: e.coordinatorDepartment,
        status: e.status,
        attendanceCodeHash: codeHash,
        featured: e.featured,
        requireGeofence: true,
        venueLat: DEFAULT_CAMPUS_COORDS.lat,
        venueLng: DEFAULT_CAMPUS_COORDS.lng,
        geofenceRadiusMeters: 25,
        autoRotateSeconds: 60,
        codeExpiresAt: Date.now() + 60000,
        attendanceClosed: e.status === 'completed',
        finalized: e.status === 'completed',
        locked: e.status === 'completed',
        createdBy: adminUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1.set(doc(db, 'eventCodes', e.id), {
        eventId: e.id,
        attendanceCode: e.code,
        updatedBy: adminUser.uid,
        updatedAt: serverTimestamp(),
      });
    }

    batch1.set(doc(db, 'settings', 'collegeConfig'), {
      ...DEFAULT_SETTINGS,
      updatedAt: serverTimestamp(),
    });

    await batch1.commit();

    const batch2 = writeBatch(db);
    const regPairs = [
      { event: eventSeeds[0], student: studentSeeds[0], present: true, method: 'qr' as AttendanceMethod },
      { event: eventSeeds[0], student: studentSeeds[1], present: true, method: 'code' as AttendanceMethod },
      { event: eventSeeds[0], student: studentSeeds[2], present: false, method: 'manual' as AttendanceMethod },
      { event: eventSeeds[1], student: studentSeeds[2], present: true, method: 'manual' as AttendanceMethod },
      { event: eventSeeds[1], student: studentSeeds[3], present: false, method: 'manual' as AttendanceMethod },
      { event: eventSeeds[2], student: studentSeeds[4], present: false, method: 'manual' as AttendanceMethod },
      { event: eventSeeds[3], student: studentSeeds[0], present: true, method: 'qr' as AttendanceMethod },
      { event: eventSeeds[3], student: studentSeeds[3], present: true, method: 'manual' as AttendanceMethod },
      { event: eventSeeds[3], student: studentSeeds[5], present: true, method: 'code' as AttendanceMethod },
    ];

    for (const pair of regPairs) {
      const key = `${pair.event.id}_${pair.student.id}`;
      batch2.set(doc(db, 'registrations', key), {
        eventId: pair.event.id,
        eventTitle: pair.event.title,
        eventDate: pair.event.date,
        eventVenue: pair.event.venue,
        eventCategory: pair.event.category,
        studentUid: pair.student.id,
        studentName: pair.student.name,
        studentEmail: pair.student.email,
        rollNumber: pair.student.rollNumber,
        department: pair.student.department,
        academicYear: pair.student.academicYear,
        division: pair.student.division,
        status: 'registered',
        registeredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (pair.present || pair.event.status === 'completed') {
        const attKey = buildAttendanceDocId(pair.event.id, pair.student.rollNumber);
        batch2.set(doc(db, 'attendance', attKey), {
          eventId: pair.event.id,
          eventTitle: pair.event.title,
          eventDate: pair.event.date,
          studentUid: pair.student.id,
          studentName: pair.student.name,
          rollNumber: pair.student.rollNumber,
          department: pair.student.department,
          academicYear: pair.student.academicYear,
          status: pair.present ? 'present' : 'absent',
          method: pair.method,
          locked: pair.event.status === 'completed',
          finalized: pair.event.status === 'completed',
          markedBy: adminUser.uid,
          markedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch2.set(doc(db, 'notifications', 'notif_welcome_hackathon'), {
      recipientUid: 'broadcast',
      targetRole: 'all',
      title: 'Registrations Open: National AI & Cloud Hackathon 2026',
      message: 'Check-in will support both QR codes and unique event codes at the Innovation Center Atrium.',
      type: 'announcement',
      eventId: 'evt_hackathon_2026',
      isRead: false,
      createdBy: adminUser.uid,
      createdAt: serverTimestamp(),
    });

    await batch2.commit();
    return {
      created: true,
      message: 'Sample college dataset (events, faculty, students, registrations & attendance) loaded into Firestore.',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedSampleDataset');
  }
}
