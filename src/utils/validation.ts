export const OFFICIAL_COLLEGE_NAME = 'G H Raisoni International Skill Tech University Pune';
export const COLLEGE_EMAIL_DOMAIN = '@ghristu.edu.in';
export const ISTU_NUMBER_LENGTH = 15;
export const ISTU_NUMBER_REGEX = /^ISTU\d{11}$/;
export const DIVISION_MAX_LENGTH = 20;

export function isValidCollegeEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return /^[^\s@]+@ghristu\.edu\.in$/.test(normalized);
}

export function isValidIstuNumber(value: string): boolean {
  const normalized = value.trim().toUpperCase();
  return (
    normalized.length === ISTU_NUMBER_LENGTH &&
    ISTU_NUMBER_REGEX.test(normalized) &&
    normalized !== 'ISTU00000000000'
  );
}

export function formatIstuInput(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ISTU_NUMBER_LENGTH);
}

export function formatDivisionInput(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, DIVISION_MAX_LENGTH);
}
