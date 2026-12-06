import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Eye, MapPin, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { cancelRegistration, registerForEvent } from '../services/firestoreService';
import {
  CollegeEvent,
  DEFAULT_POSTERS,
  EVENT_CATEGORIES,
  EventCategory,
  EventRegistration,
} from '../types';

interface EventRegistrationPageProps {
  events: CollegeEvent[];
  registrations: EventRegistration[];
  initialEventId?: string | null;
  onRefresh: () => Promise<void>;
}

export function EventRegistrationPage({
  events,
  registrations,
  initialEventId,
  onRefresh,
}: EventRegistrationPageProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'browse' | 'history'>('browse');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | EventCategory>('all');
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CollegeEvent | null>(() => {
    if (!initialEventId) return null;
    return events.find((e) => e.id === initialEventId) || null;
  });

  const myRegistrations = useMemo(
    () => registrations.filter((r) => r.studentUid === profile?.uid),
    [registrations, profile?.uid]
  );

  const registrationByEventId = useMemo(() => {
    const map = new Map<string, EventRegistration>();
    myRegistrations.forEach((r) => map.set(r.eventId, r));
    return map;
  }, [myRegistrations]);

  const eventById = useMemo(() => {
    const map = new Map<string, CollegeEvent>();
    events.forEach((e) => map.set(e.id, e));
    return map;
  }, [events]);

  const availableEvents = useMemo(() => {
    return events.filter((e) => {
      const q = search.trim().toLowerCase();
      const matchesQ =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.venue.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q);
      const matchesCat = category === 'all' || e.category === category;
      return (e.status === 'upcoming' || e.status === 'ongoing') && matchesQ && matchesCat;
    });
  }, [events, search, category]);

  const handleRegister = async (ev: CollegeEvent) => {
    if (!profile) return;
    setBusyEventId(ev.id);
    try {
      await registerForEvent(ev, profile);
      showToast(`Registered for ${ev.title}`, 'success', `Confirmed for ${ev.date} at ${ev.venue}.`);
      await onRefresh();
    } catch (err) {
      showToast('Registration blocked', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyEventId(null);
    }
  };

  const handleCancel = async (reg: EventRegistration) => {
    if (!profile) return;
    setBusyEventId(reg.eventId);
    try {
      await cancelRegistration(reg, profile.uid);
      showToast('Registration cancelled', 'info', 'Your reserved seat has been released.');
      await onRefresh();
    } catch (err) {
      showToast('Cancellation failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyEventId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Event Registration</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Discover upcoming college events, reserve your seat, and manage your registration history.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('browse')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'browse' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Browse Events
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Registration History ({myRegistrations.length})
          </button>
        </div>
      </div>

      {tab === 'browse' ? (
        <>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search upcoming workshops, hackathons, seminars, or cultural fests..."
                className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  category === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All Categories
              </button>
              {EVENT_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    category === c
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {availableEvents.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
              <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="font-display text-base font-bold text-slate-900">No upcoming events match your search</p>
              <p className="text-xs text-slate-500 mt-1">Check back soon or select a different category.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {availableEvents.map((ev) => {
                const existingReg = registrationByEventId.get(ev.id);
                const isRegistered = existingReg?.status === 'registered';
                const isCancelled = existingReg?.status === 'cancelled';
                const isFull = ev.registeredCount >= ev.maxCapacity;
                const seatsLeft = Math.max(0, ev.maxCapacity - ev.registeredCount);

                return (
                  <article
                    key={ev.id}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                      <img
                        src={ev.posterUrl || DEFAULT_POSTERS[ev.category]}
                        alt={ev.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="text-xs text-slate-500 flex items-center gap-2">
                        <span className="font-semibold text-violet-700">{ev.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{ev.date}</span>
                      </div>
                      <h2 className="mt-1.5 font-display text-base font-bold text-slate-900">
                        {ev.title}
                      </h2>
                      <p className="mt-1 text-xs text-slate-600 line-clamp-2 flex-1">
                        {ev.description}
                      </p>
                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                        <span className="truncate">{ev.venue}</span>
                        <span className="tabular-nums font-semibold text-slate-800 shrink-0">
                          {seatsLeft} seats left
                        </span>
                      </div>
                      <div className="mt-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedEvent(ev)}
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Details
                        </button>
                        {isRegistered ? (
                          <button
                            type="button"
                            disabled={busyEventId === ev.id}
                            onClick={() => handleCancel(existingReg)}
                            className="flex-1 px-4 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100"
                          >
                            {busyEventId === ev.id ? 'Cancelling...' : 'Cancel Registration'}
                          </button>
                        ) : isCancelled ? (
                          <button
                            type="button"
                            disabled={isFull || busyEventId === ev.id}
                            onClick={() => handleRegister(ev)}
                            className="flex-1 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                          >
                            {busyEventId === ev.id
                              ? 'Re-registering...'
                              : isFull
                              ? 'Event Full'
                              : 'Register Seat Again'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isFull || busyEventId === ev.id}
                            onClick={() => handleRegister(ev)}
                            className="flex-1 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                          >
                            {busyEventId === ev.id
                              ? 'Registering...'
                              : isFull
                              ? 'Event Full'
                              : 'Register Seat'}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {myRegistrations.length === 0 ? (
            <div className="p-12 text-center">
              <p className="font-display text-base font-bold text-slate-900">No registration history yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Browse upcoming campus events to reserve your first seat.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Venue</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myRegistrations.map((reg) => (
                    <tr key={reg.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{reg.eventTitle}</td>
                      <td className="py-3 px-3 text-slate-600">{reg.eventCategory}</td>
                      <td className="py-3 px-3 text-slate-600 tabular-nums">{reg.eventDate}</td>
                      <td className="py-3 px-3 text-slate-600">{reg.eventVenue}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`font-semibold ${
                            reg.status === 'registered' ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {reg.status === 'registered' ? 'Confirmed' : 'Cancelled'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {reg.status === 'registered' ? (
                          <button
                            type="button"
                            disabled={busyEventId === reg.eventId}
                            onClick={() => handleCancel(reg)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        ) : (
                          (() => {
                            const targetEv = eventById.get(reg.eventId);
                            const canReRegister =
                              targetEv &&
                              (targetEv.status === 'upcoming' || targetEv.status === 'ongoing');
                            const isFull = targetEv
                              ? targetEv.registeredCount >= targetEv.maxCapacity
                              : true;
                            if (!canReRegister || !targetEv) return null;
                            return (
                              <button
                                type="button"
                                disabled={isFull || busyEventId === reg.eventId}
                                onClick={() => handleRegister(targetEv)}
                                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                              >
                                {busyEventId === reg.eventId
                                  ? 'Registering...'
                                  : isFull
                                  ? 'Event Full'
                                  : 'Register Again'}
                              </button>
                            );
                          })()
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Event Info Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full overflow-hidden shadow-xl">
            <div className="aspect-[16/9] bg-slate-100 relative">
              <img
                src={selectedEvent.posterUrl || DEFAULT_POSTERS[selectedEvent.category]}
                alt={selectedEvent.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs font-semibold text-violet-700">{selectedEvent.category}</p>
              <h3 className="font-display text-xl font-bold text-slate-900">{selectedEvent.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{selectedEvent.description}</p>
              <div className="pt-3 border-t border-slate-100 text-xs text-slate-700 space-y-1.5">
                <p className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  <span className="tabular-nums">
                    {selectedEvent.date} · {selectedEvent.startTime} – {selectedEvent.endTime}
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-600" />
                  <span>{selectedEvent.venue} · Coordinator: {selectedEvent.coordinatorName}</span>
                </p>
              </div>
              <div className="pt-3 flex justify-end gap-2">
                {registrationByEventId.get(selectedEvent.id)?.status === 'registered' ? (
                  <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold">
                    <CheckCircle2 className="w-4 h-4" />
                    Registered
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={
                      selectedEvent.registeredCount >= selectedEvent.maxCapacity ||
                      busyEventId === selectedEvent.id
                    }
                    onClick={() => void handleRegister(selectedEvent).then(() => setSelectedEvent(null))}
                    className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                  >
                    {registrationByEventId.get(selectedEvent.id)?.status === 'cancelled'
                      ? 'Register Seat Again'
                      : 'Confirm Registration'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
