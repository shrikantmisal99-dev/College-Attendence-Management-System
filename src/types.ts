export type UserRole = 'admin' | 'faculty' | 'student';

export type EventCategory =
  | 'Technical Events'
  | 'Cultural Events'
  | 'Sports Events'
  | 'Workshops'
  | 'Seminars'
  | 'Hackathons'
  | 'College Festivals';

export type EventStatus = 'upcoming' | 'ongoing' | 'completed' | 'cancelled';

export type AcademicYear = 'First Year' | 'Second Year' | 'Third Year' | 'Final Year';

export type AttendanceStatus = 'present' | 'absent';
export type AttendanceMethod = 'qr' | 'code' | 'manual';

export type NotificationType =
  | 'announcement'
  | 'registration'
  | 'reminder'
  | 'cancellation'
  | 'attendance';

export type PageRoute =
  | 'landing'
  | 'login'
  | 'register'
  | 'admin-dashboard'
  | 'faculty-dashboard'
  | 'student-dashboard'
  | 'event-management'
  | 'student-management'
  | 'event-registration'
  | 'qr-attendance'
  | 'manual-attendance'
  | 'attendance-reports'
  | 'notifications'
  | 'profile'
  | 'settings';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  mobile?: string;
  rollNumber?: string;
  academicYear?: AcademicYear | string;
  division?: string;
  designation?: string;
  avatarUrl?: string;
  emailNotifications?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentRecord {
  id: string;
  name: string;
  rollNumber: string;
  email: string;
  mobile: string;
  department: string;
  academicYear: AcademicYear;
  division: string;
  userId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FacultyRecord {
  id: string;
  name: string;
  employeeId: string;
  email: string;
  mobile?: string;
  department: string;
  designation: string;
  userId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CollegeEvent {
  id: string;
  title: string;
  category: EventCategory;
  description: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  posterUrl?: string;
  maxCapacity: number;
  registeredCount: number;
  presentCount: number;
  coordinatorId: string;
  coordinatorName: string;
  coordinatorDepartment?: string;
  status: EventStatus;
  attendanceCodeHash: string;
  featured: boolean;
  requireGeofence?: boolean;
  venueLat?: number;
  venueLng?: number;
  geofenceRadiusMeters?: number;
  autoRotateSeconds?: number;
  codeExpiresAt?: number;
  attendanceClosed?: boolean;
  finalized?: boolean;
  locked?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EventCodeSecret {
  eventId: string;
  attendanceCode: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface EventRegistration {
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventVenue: string;
  eventCategory: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  rollNumber: string;
  department: string;
  academicYear?: string;
  division?: string;
  status: 'registered' | 'cancelled';
  registeredAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  studentUid: string;
  studentName: string;
  rollNumber: string;
  department: string;
  academicYear?: string;
  status: AttendanceStatus;
  method: AttendanceMethod;
  verificationNote?: string;
  verifiedDistanceMeters?: number;
  locked?: boolean;
  finalized?: boolean;
  markedBy: string;
  markedAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  targetRole: 'all' | 'student' | 'faculty' | 'admin' | 'user';
  title: string;
  message: string;
  type: NotificationType;
  eventId?: string;
  isRead: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export interface CollegeSettings {
  collegeName: string;
  academicSession: string;
  contactEmail: string;
  contactPhone: string;
  campusAddress: string;
  enableQrAttendance: boolean;
  enableCodeAttendance: boolean;
  updatedAt?: unknown;
}

export const EVENT_CATEGORIES: EventCategory[] = [
  'Technical Events',
  'Cultural Events',
  'Sports Events',
  'Workshops',
  'Seminars',
  'Hackathons',
  'College Festivals',
];

export const DEPARTMENTS: string[] = [
  'Computer Engineering',
  'Information Technology',
  'Electronics & Telecommunication',
  'Mechanical Engineering',
  'Civil Engineering',
  'Artificial Intelligence & Data Science',
  'Management Studies',
];

export const ACADEMIC_YEARS: AcademicYear[] = [
  'First Year',
  'Second Year',
  'Third Year',
  'Final Year',
];

export const DEFAULT_POSTERS: Record<EventCategory, string> = {
  'Technical Events': '/src/assets/images/hero_campus_auditorium_1796470812990.jpg',
  'Hackathons': '/src/assets/images/event_hackathon_poster_1796470813128.jpg',
  'Cultural Events': '/src/assets/images/event_cultural_fest_1796470814997.jpg',
  'College Festivals': '/src/assets/images/event_cultural_fest_1796470814997.jpg',
  'Workshops': '/src/assets/images/event_robotics_workshop_1796470814031.jpg',
  'Seminars': '/src/assets/images/hero_campus_auditorium_1796470812990.jpg',
  'Sports Events': '/src/assets/images/event_sports_meet_1796470815460.jpg',
};
