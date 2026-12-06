import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  Eye,
  MapPin,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import {
  deleteEvent,
  saveEvent,
  uploadEventPoster,
} from '../services/firestoreService';
import {
  CollegeEvent,
  DEFAULT_POSTERS,
  EVENT_CATEGORIES,
  EventCategory,
  EventStatus,
  FacultyRecord,
} from '../types';
import { generateAttendanceCode } from '../utils/crypto';
import {
  clampGeofenceRadius,
  DEFAULT_CAMPUS_COORDS,
  DEFAULT_SEMINAR_RADIUS_METERS,
  getCurrentGpsPosition,
  isValidGeoCoordinates,
} from '../utils/presenceGates';

interface EventManagementPageProps {
  events: CollegeEvent[];
  faculty: FacultyRecord[];
  onRefresh: () => Promise<void>;
}

const POSTER_PRESETS = [
  { label: 'Campus Auditorium', url: '/src/assets/images/hero_campus_auditorium_1796470812990.jpg' },
  { label: 'Hackathon Atrium', url: '/src/assets/images/event_hackathon_poster_1796470813128.jpg' },
  { label: 'Cultural Amphitheater', url: '/src/assets/images/event_cultural_fest_1796470814997.jpg' },
  { label: 'Robotics Lab', url: '/src/assets/images/event_robotics_workshop_1796470814031.jpg' },
  { label: 'Athletics Stadium', url: '/src/assets/images/event_sports_meet_1796470815460.jpg' },
];

export function EventManagementPage({
  events,
  faculty,
  onRefresh,
}: EventManagementPageProps) {
  const { profile, activeRole } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | EventCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | EventStatus>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<CollegeEvent | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPoster, setUploadingPoster] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: EVENT_CATEGORIES[0] as EventCategory,
    description: '',
    date: new Date().toISOString().slice(0, 10),
    startTime: '10:00',
    endTime: '16:00',
    venue: '',
    posterUrl: DEFAULT_POSTERS['Technical Events'],
    maxCapacity: 150,
    coordinatorId: '',
    coordinatorName: '',
    coordinatorDepartment: 'Computer Engineering',
    status: 'upcoming' as EventStatus,
    featured: true,
    attendanceCode: generateAttendanceCode('TECH'),
    requireGeofence: true,
    venueLat: DEFAULT_CAMPUS_COORDS.lat,
    venueLng: DEFAULT_CAMPUS_COORDS.lng,
    geofenceRadiusMeters: DEFAULT_SEMINAR_RADIUS_METERS,
    autoRotateSeconds: 60,
  });

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      const q = search.trim().toLowerCase();
      const matchesQ =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.venue.toLowerCase().includes(q) ||
        e.coordinatorName.toLowerCase().includes(q);
      const matchesCat = categoryFilter === 'all' || e.category === categoryFilter;
      const matchesStatus = statusFilter === 'all' || e.status === statusFilter;
      return matchesQ && matchesCat && matchesStatus;
    });
  }, [events, search, categoryFilter, statusFilter]);

  const openCreateModal = () => {
    const defaultCoord = faculty[0];
    setEditingId(null);
    setForm({
      title: '',
      category: EVENT_CATEGORIES[0],
      description: '',
      date: new Date().toISOString().slice(0, 10),
      startTime: '10:00',
      endTime: '16:00',
      venue: '',
      posterUrl: DEFAULT_POSTERS[EVENT_CATEGORIES[0]],
      maxCapacity: 150,
      coordinatorId: defaultCoord?.id || profile?.uid || 'coord_default',
      coordinatorName: defaultCoord?.name || profile?.name || 'Faculty Coordinator',
      coordinatorDepartment: defaultCoord?.department || profile?.department || 'Computer Engineering',
      status: 'upcoming',
      featured: true,
      attendanceCode: generateAttendanceCode('EVT'),
      requireGeofence: true,
      venueLat: DEFAULT_CAMPUS_COORDS.lat,
      venueLng: DEFAULT_CAMPUS_COORDS.lng,
      geofenceRadiusMeters: DEFAULT_SEMINAR_RADIUS_METERS,
      autoRotateSeconds: 60,
    });
    setModalOpen(true);
  };

  const openEditModal = (ev: CollegeEvent) => {
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      category: ev.category,
      description: ev.description,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      venue: ev.venue,
      posterUrl: ev.posterUrl || DEFAULT_POSTERS[ev.category],
      maxCapacity: ev.maxCapacity,
      coordinatorId: ev.coordinatorId,
      coordinatorName: ev.coordinatorName,
      coordinatorDepartment: ev.coordinatorDepartment || 'General',
      status: ev.status,
      featured: ev.featured,
      attendanceCode: '',
      requireGeofence: true,
      venueLat: ev.venueLat ?? DEFAULT_CAMPUS_COORDS.lat,
      venueLng: ev.venueLng ?? DEFAULT_CAMPUS_COORDS.lng,
      geofenceRadiusMeters: clampGeofenceRadius(ev.geofenceRadiusMeters),
      autoRotateSeconds: ev.autoRotateSeconds && ev.autoRotateSeconds >= 15 ? ev.autoRotateSeconds : 60,
    });
    setModalOpen(true);
  };

  const handleCaptureVenueGps = async () => {
    try {
      const pos = await getCurrentGpsPosition();
      setForm((p) => ({
        ...p,
        requireGeofence: true,
        venueLat: Number(pos.coords.latitude.toFixed(6)),
        venueLng: Number(pos.coords.longitude.toFixed(6)),
      }));
      showToast(
        'Venue GPS coordinates captured',
        'success',
        `Accuracy ±${Math.round(pos.coords.accuracy)}m`
      );
    } catch (err) {
      showToast('GPS capture failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handlePosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPoster(true);
    try {
      const url = await uploadEventPoster(file, editingId || `draft_${Date.now()}`);
      setForm((p) => ({ ...p, posterUrl: url }));
      showToast('Poster uploaded to Firebase Storage', 'success');
    } catch {
      showToast(
        'Firebase Storage upload unavailable',
        'info',
        'Using selected campus preset poster instead. You can also paste an image URL.'
      );
    } finally {
      setUploadingPoster(false);
    }
  };

  const handleCoordinatorChange = (coordId: string) => {
    const match = faculty.find((f) => f.id === coordId);
    if (match) {
      setForm((p) => ({
        ...p,
        coordinatorId: match.id,
        coordinatorName: match.name,
        coordinatorDepartment: match.department,
      }));
    } else if (profile) {
      setForm((p) => ({
        ...p,
        coordinatorId: profile.uid,
        coordinatorName: profile.name,
        coordinatorDepartment: profile.department,
      }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (form.title.trim().length < 3 || form.description.trim().length < 10) {
      showToast('Please provide a valid title and at least 10 characters of description.', 'error');
      return;
    }
    if (!isValidGeoCoordinates(form.venueLat, form.venueLng)) {
      showToast('Invalid venue GPS coordinates', 'error', 'Enter valid non-zero latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    setSaving(true);
    try {
      await saveEvent(
        {
          id: editingId || undefined,
          title: form.title,
          category: form.category,
          description: form.description,
          date: form.date,
          startTime: form.startTime,
          endTime: form.endTime,
          venue: form.venue,
          posterUrl: form.posterUrl,
          maxCapacity: form.maxCapacity,
          coordinatorId: form.coordinatorId || profile.uid,
          coordinatorName: form.coordinatorName || profile.name,
          coordinatorDepartment: form.coordinatorDepartment,
          status: form.status,
          featured: form.featured,
          attendanceCode: form.attendanceCode || undefined,
          requireGeofence: form.requireGeofence,
          venueLat: form.venueLat,
          venueLng: form.venueLng,
          geofenceRadiusMeters: form.geofenceRadiusMeters,
          autoRotateSeconds: form.autoRotateSeconds,
        },
        profile.uid
      );
      showToast(editingId ? 'Event updated successfully' : 'Event published & announced', 'success');
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      showToast('Failed to save event', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ev: CollegeEvent) => {
    try {
      await deleteEvent(ev.id);
      showToast(`Deleted "${ev.title}"`, 'info');
      await onRefresh();
    } catch (err) {
      showToast('Unable to delete event', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Event Management</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Create college events, assign faculty coordinators, upload posters, and manage capacity.
          </p>
        </div>

        {(activeRole === 'admin' || activeRole === 'faculty') && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-semibold hover:from-blue-700 hover:to-violet-700 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Create New Event
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by event title, venue, or coordinator..."
            className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | EventCategory)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Categories</option>
          {EVENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | EventStatus)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="upcoming">Upcoming</option>
          <option value="ongoing">Ongoing</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Event Grid */}
      {filteredEvents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
          <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="font-display text-base font-bold text-slate-900">No matching events found</h3>
          <p className="text-xs text-slate-500 mt-1">
            Adjust your filters or create a new event to get started.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredEvents.map((ev) => (
            <article
              key={ev.id}
              className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/9] bg-slate-100 relative overflow-hidden">
                <img
                  src={ev.posterUrl || DEFAULT_POSTERS[ev.category]}
                  alt={ev.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col">
                <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
                  <span className="font-semibold text-violet-700">{ev.category}</span>
                  <span className="capitalize font-medium text-slate-700">{ev.status}</span>
                </div>
                <h2 className="mt-1.5 font-display text-base font-bold text-slate-900">
                  {ev.title}
                </h2>
                <p className="mt-1 text-xs text-slate-600 line-clamp-2 flex-1">{ev.description}</p>

                <div className="mt-4 pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-600">
                  <p className="tabular-nums">
                    {ev.date} · {ev.startTime} – {ev.endTime}
                  </p>
                  <p className="truncate">{ev.venue} · {ev.coordinatorName}</p>
                  <p className="tabular-nums font-medium text-slate-800">
                    {ev.registeredCount}/{ev.maxCapacity} Registered · {ev.presentCount} Present
                    {ev.attendanceClosed || ev.finalized || ev.locked ? ' · Check-In Locked' : ''}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailEvent(ev)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(ev)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ev)}
                    className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                    title="Delete event"
                    aria-label="Delete event"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Event Details Modal */}
      {detailEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full overflow-hidden shadow-xl max-h-[90vh] flex flex-col">
            <div className="aspect-[16/9] bg-slate-100 relative">
              <img
                src={detailEvent.posterUrl || DEFAULT_POSTERS[detailEvent.category]}
                alt={detailEvent.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setDetailEvent(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-slate-800 hover:bg-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-3">
              <p className="text-xs font-semibold text-violet-700">
                {detailEvent.category} · {detailEvent.status.toUpperCase()}
              </p>
              <h3 className="font-display text-xl font-bold text-slate-900">
                {detailEvent.title}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">{detailEvent.description}</p>
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <span className="text-slate-500 block">Schedule</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {detailEvent.date} ({detailEvent.startTime} - {detailEvent.endTime})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Venue</span>
                  <span className="font-semibold text-slate-900">{detailEvent.venue}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Faculty Coordinator</span>
                  <span className="font-semibold text-slate-900">{detailEvent.coordinatorName}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Capacity & Attendance</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {detailEvent.registeredCount}/{detailEvent.maxCapacity} Reg · {detailEvent.presentCount} Present
                  </span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100 text-xs">
                <span className="text-slate-500 block mb-1">Active Verification Gates</span>
                <p className="font-medium text-slate-800">
                  {`GPS Geofence (${clampGeofenceRadius(detailEvent.geofenceRadiusMeters)}m hall pin) · Rotating QR / Code (${detailEvent.autoRotateSeconds && detailEvent.autoRotateSeconds >= 15 ? detailEvent.autoRotateSeconds : 60}s)`}
                  {detailEvent.attendanceClosed || detailEvent.finalized || detailEvent.locked
                    ? ' · Check-In Closed & Roster Finalized'
                    : ''}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingId ? 'Edit College Event' : 'Create New College Event'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Event Title</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Cloud Native Symposium"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => {
                      const cat = e.target.value as EventCategory;
                      setForm((p) => ({ ...p, category: cat, posterUrl: DEFAULT_POSTERS[cat] }));
                    }}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Event Date</label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                  <input
                    type="time"
                    required
                    value={form.startTime}
                    onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
                  <input
                    type="time"
                    required
                    value={form.endTime}
                    onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    <MapPin className="w-3.5 h-3.5 inline mr-1" />
                    Venue
                  </label>
                  <input
                    type="text"
                    required
                    value={form.venue}
                    onChange={(e) => setForm((p) => ({ ...p, venue: e.target.value }))}
                    placeholder="e.g. Main Auditorium Block A"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Max Limit</label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={form.maxCapacity}
                    onChange={(e) => setForm((p) => ({ ...p, maxCapacity: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assign Faculty Coordinator
                  </label>
                  <select
                    value={form.coordinatorId}
                    onChange={(e) => handleCoordinatorChange(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {faculty.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.department})
                      </option>
                    ))}
                    {profile && (
                      <option value={profile.uid}>
                        {profile.name} (Self)
                      </option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as EventStatus }))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="ongoing">Ongoing</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe event agenda, eligibility, and check-in instructions..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {/* Poster Upload + Preset */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Event Poster Image
                  </label>
                  <select
                    value={form.posterUrl}
                    onChange={(e) => setForm((p) => ({ ...p, posterUrl: e.target.value }))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white mb-2"
                  >
                    {POSTER_PRESETS.map((p) => (
                      <option key={p.url} value={p.url}>
                        Preset: {p.label}
                      </option>
                    ))}
                    {!POSTER_PRESETS.some((p) => p.url === form.posterUrl) && (
                      <option value={form.posterUrl}>Uploaded Custom Poster</option>
                    )}
                  </select>
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingPoster ? 'Uploading...' : 'Upload Poster to Storage'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePosterUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Unique Attendance Code {editingId ? '(Leave blank to keep existing)' : ''}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.attendanceCode}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          attendanceCode: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''),
                        }))
                      }
                      placeholder="e.g. TECH-9421"
                      className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          attendanceCode: generateAttendanceCode(p.category),
                        }))
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Generate
                    </button>
                  </div>
                  <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.featured}
                      onChange={(e) => setForm((p) => ({ ...p, featured: e.target.checked }))}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    Feature on Public Landing Page
                  </label>
                </div>
              </div>

              {/* Attendance Verification Gates (GPS Geofencing + Rotating QR/Code) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-sm font-bold text-slate-900">
                      Attendance Verification Gates
                    </h4>
                    <p className="text-[11px] text-slate-600">
                      Requires browser GPS geofencing inside venue radius and a live rotating QR / dynamic code.
                    </p>
                  </div>
                  <div className="sm:w-52">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Rotating QR / Code Window
                    </label>
                    <select
                      value={form.autoRotateSeconds}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, autoRotateSeconds: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value={15}>Every 15 seconds (High Security)</option>
                      <option value={30}>Every 30 seconds</option>
                      <option value={60}>Every 60 seconds (Recommended)</option>
                      <option value={120}>Every 2 minutes</option>
                      <option value={300}>Every 5 minutes</option>
                    </select>
                  </div>
                </div>

                {/* One-Click Venue Readiness Presets */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold text-slate-700">
                    Seminar Hall Readiness Presets
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      {
                        label: 'Seminar Hall',
                        sub: 'Tight 20m · 30s Fast Code',
                        radius: 20,
                        rotate: 30,
                      },
                      {
                        label: 'Classroom / Lab',
                        sub: '30m Pin · 60s Code',
                        radius: 30,
                        rotate: 60,
                      },
                      {
                        label: 'Campus Amphitheater',
                        sub: '75m Zone · 60s Code',
                        radius: 75,
                        rotate: 60,
                      },
                    ].map((preset) => {
                      const active =
                        form.geofenceRadiusMeters === preset.radius &&
                        form.autoRotateSeconds === preset.rotate;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              requireGeofence: true,
                              geofenceRadiusMeters: preset.radius,
                              autoRotateSeconds: preset.rotate,
                            }))
                          }
                          className={`text-left px-3 py-2 rounded-xl border transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-950'
                              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100/70'
                          }`}
                        >
                          <span className="block text-xs font-semibold">{preset.label}</span>
                          <span className="block text-[11px] text-slate-600 tabular-nums">
                            {preset.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* GPS Geofencing Configuration */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <MapPin className="w-3.5 h-3.5 text-blue-600" />
                      Tight Venue / Seminar Hall GPS Pin (15m–250m)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCaptureVenueGps}
                        className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100"
                      >
                        Use My Current GPS
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            requireGeofence: true,
                            venueLat: DEFAULT_CAMPUS_COORDS.lat,
                            venueLng: DEFAULT_CAMPUS_COORDS.lng,
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                      >
                        GHRISTU Pune Preset
                      </button>
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Venue Latitude</label>
                      <input
                        type="number"
                        step="0.000001"
                        min={-90}
                        max={90}
                        required
                        value={form.venueLat}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, venueLat: Number(e.target.value) }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Venue Longitude</label>
                      <input
                        type="number"
                        step="0.000001"
                        min={-180}
                        max={180}
                        required
                        value={form.venueLng}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, venueLng: Number(e.target.value) }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Allowed Radius
                      </label>
                      <select
                        value={form.geofenceRadiusMeters}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            geofenceRadiusMeters: Number(e.target.value),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value={15}>15 meters (Exact Seminar Hall)</option>
                        <option value={20}>20 meters (Tight Hall Pin)</option>
                        <option value={25}>25 meters (Seminar Hall Recommended)</option>
                        <option value={30}>30 meters (Classroom / Lab)</option>
                        <option value={50}>50 meters (Auditorium Wing)</option>
                        <option value={75}>75 meters (Campus Block)</option>
                        <option value={100}>100 meters</option>
                        <option value={150}>150 meters</option>
                        <option value={250}>250 meters (Open Ground)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Update Event' : 'Publish Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
