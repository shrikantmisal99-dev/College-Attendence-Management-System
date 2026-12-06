import { CollegeEvent } from '../types';

export const DEFAULT_CAMPUS_COORDS = {
  lat: 18.559,
  lng: 73.8897,
  label: 'GHRISTU Pune Campus (Shastri Nagar, Yerawada)',
};

export const MIN_GEOFENCE_RADIUS_METERS = 15;
export const MAX_GEOFENCE_RADIUS_METERS = 250;
export const DEFAULT_SEMINAR_RADIUS_METERS = 25;

export function clampGeofenceRadius(value?: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return DEFAULT_SEMINAR_RADIUS_METERS;
  }
  return Math.max(MIN_GEOFENCE_RADIUS_METERS, Math.min(MAX_GEOFENCE_RADIUS_METERS, Math.round(num)));
}

export interface GeofenceCheckResult {
  distanceMeters: number;
  accuracyMeters: number;
  radiusMeters: number;
  lat: number;
  lng: number;
}

export interface PresenceVerificationResult {
  verificationNote: string;
  verifiedDistanceMeters: number;
}

export function isValidGeoCoordinates(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function getCurrentGpsPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(
        new Error(
          'GPS location is not supported on this browser/device. Enable location services to check in.'
        )
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location permission denied. Allow precise GPS access to verify you are inside the seminar hall/venue.'
            )
          );
        } else if (err.code === err.TIMEOUT) {
          reject(
            new Error(
              'GPS signal timed out. Move near a window or doorway inside the venue and try again.'
            )
          );
        } else {
          reject(new Error('Unable to acquire device GPS coordinates for venue verification.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  });
}

export async function verifyDeviceGeofence(event: CollegeEvent): Promise<GeofenceCheckResult> {
  if (!isValidGeoCoordinates(event.venueLat, event.venueLng)) {
    throw new Error('Venue GPS coordinates are invalid or not configured for this event.');
  }

  const venueLat = event.venueLat as number;
  const venueLng = event.venueLng as number;
  const maxRadius = clampGeofenceRadius(event.geofenceRadiusMeters);

  const pos = await getCurrentGpsPosition();
  const { latitude, longitude, accuracy } = pos.coords;

  if (!isValidGeoCoordinates(latitude, longitude)) {
    throw new Error('Invalid GPS coordinates reported by device.');
  }

  // Reject mocked 0m precision or coarse network/cell-tower drift that could bypass a tight hall pin
  if (!Number.isFinite(accuracy) || accuracy <= 0) {
    throw new Error(
      'Location verification rejected: mocked or invalid GPS precision detected.'
    );
  }
  const maxAllowedAccuracy =
    maxRadius <= 30 ? Math.max(40, maxRadius * 2) : Math.max(maxRadius * 2, 120);
  if (accuracy > maxAllowedAccuracy) {
    throw new Error(
      `GPS accuracy is too coarse (${Math.round(accuracy)}m) for a ${maxRadius}m hall geofence. Enable Precise Location and retry inside the hall.`
    );
  }

  const distanceMeters = calculateDistanceMeters(
    latitude,
    longitude,
    venueLat,
    venueLng
  );

  if (distanceMeters > maxRadius) {
    throw new Error(
      `Outside seminar/venue geofence: your device is ${distanceMeters}m away from ${event.venue} (allowed radius: ${maxRadius}m).`
    );
  }

  return {
    distanceMeters,
    accuracyMeters: Math.round(accuracy),
    radiusMeters: maxRadius,
    lat: latitude,
    lng: longitude,
  };
}

export async function verifyPhysicalPresenceGates(
  event: CollegeEvent,
  onProgress?: (stage: string) => void
): Promise<PresenceVerificationResult> {
  if (
    event.attendanceClosed ||
    event.finalized ||
    event.locked ||
    (event.status !== 'upcoming' && event.status !== 'ongoing')
  ) {
    throw new Error(
      'Attendance check-in is closed and finalized for this event. Late remote check-ins are locked.'
    );
  }

  if (!event.autoRotateSeconds || event.autoRotateSeconds < 15 || !event.codeExpiresAt || event.codeExpiresAt <= 0) {
    throw new Error(
      'Static attendance codes are disabled. A live rotating QR / dynamic event code is required for check-in.'
    );
  }

  if (Date.now() > event.codeExpiresAt) {
    throw new Error(
      'This rotating attendance code has expired. Scan the current live QR code displayed inside the venue.'
    );
  }

  onProgress?.('Verifying tight GPS distance to seminar hall/venue...');
  const geo = await verifyDeviceGeofence(event);

  return {
    verificationNote: `GPS ${geo.distanceMeters}m / ${geo.radiusMeters}m (±${geo.accuracyMeters}m) · Rotating ${event.autoRotateSeconds}s code`,
    verifiedDistanceMeters: geo.distanceMeters,
  };
}
