import React, { useMemo, useState } from 'react';
import { Bell, Check, Megaphone, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { createNotification, markNotificationRead } from '../services/firestoreService';
import { CollegeEvent, NotificationItem, NotificationType } from '../types';
import { formatDateTime } from '../utils/crypto';

interface NotificationsPageProps {
  events: CollegeEvent[];
  notifications: (NotificationItem & { readByUser: boolean })[];
  onRefresh: () => Promise<void>;
}

export function NotificationsPage({
  events,
  notifications,
  onRefresh,
}: NotificationsPageProps) {
  const { profile, activeRole } = useAuth();
  const { showToast } = useToast();

  const [filterType, setFilterType] = useState<'all' | NotificationType>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState({
    title: '',
    message: '',
    type: 'announcement' as NotificationType,
    targetRole: 'all' as 'all' | 'student' | 'faculty',
    eventId: '',
  });

  const isStaff = activeRole === 'admin' || activeRole === 'faculty';

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      const matchesType = filterType === 'all' || n.type === filterType;
      const matchesUnread = !onlyUnread || !n.readByUser;
      return matchesType && matchesUnread;
    });
  }, [notifications, filterType, onlyUnread]);

  const handleMarkRead = async (n: NotificationItem & { readByUser: boolean }) => {
    if (!profile || n.readByUser) return;
    try {
      await markNotificationRead(n, profile.uid);
      await onRefresh();
    } catch (err) {
      showToast('Failed to mark notification read', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSending(true);
    try {
      await createNotification({
        recipientUid: 'broadcast',
        targetRole: form.targetRole,
        title: form.title,
        message: form.message,
        type: form.type,
        eventId: form.eventId || undefined,
        createdBy: profile.uid,
      });
      showToast('Notification published', 'success');
      setForm({ title: '', message: '', type: 'announcement', targetRole: 'all', eventId: '' });
      setComposeOpen(false);
      await onRefresh();
    } catch (err) {
      showToast('Unable to publish notification', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Event announcements, registration confirmations, schedule reminders, and attendance alerts.
          </p>
        </div>

        {isStaff && (
          <button
            type="button"
            onClick={() => setComposeOpen((p) => !p)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 self-start sm:self-auto"
          >
            <Megaphone className="w-4 h-4" />
            {composeOpen ? 'Close Composer' : 'Send Announcement / Reminder'}
          </button>
        )}
      </div>

      {isStaff && composeOpen && (
        <form
          onSubmit={handleSendNotification}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
        >
          <h2 className="font-display text-base font-bold text-slate-900">
            Broadcast Campus Notification
          </h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
              <select
                value={form.type}
                onChange={(e) => setForm((p) => ({ ...p, type: e.target.value as NotificationType }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="announcement">New Event Announcement</option>
                <option value="reminder">Upcoming Event Reminder</option>
                <option value="cancellation">Event Cancellation</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Audience</label>
              <select
                value={form.targetRole}
                onChange={(e) =>
                  setForm((p) => ({ ...p, targetRole: e.target.value as 'all' | 'student' | 'faculty' }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="all">Students & Faculty</option>
                <option value="student">Students Only</option>
                <option value="faculty">Faculty Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Linked Event (Optional)
              </label>
              <select
                value={form.eventId}
                onChange={(e) => setForm((p) => ({ ...p, eventId: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="">General Notice</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.title}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
            <input
              type="text"
              required
              minLength={2}
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. Reminder: Hackathon Check-In Opens at 08:30 AM"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
            <textarea
              required
              minLength={2}
              rows={3}
              value={form.message}
              onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))}
              placeholder="Write clear instructions for students or coordinators..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? 'Sending...' : 'Publish Notification'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'announcement', label: 'Announcements' },
              { id: 'registration', label: 'Registrations' },
              { id: 'reminder', label: 'Reminders' },
              { id: 'attendance', label: 'Attendance' },
              { id: 'cancellation', label: 'Cancellations' },
            ] as { id: 'all' | NotificationType; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilterType(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filterType === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyUnread}
            onChange={(e) => setOnlyUnread(e.target.checked)}
            className="rounded border-slate-300 text-blue-600"
          />
          Unread only
        </label>
      </div>

      {/* List */}
      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-display text-base font-bold text-slate-900">All caught up</p>
            <p className="text-xs text-slate-500 mt-1">No notifications match your selected filter.</p>
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.readByUser ? 'bg-white' : 'bg-blue-50/40'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="text-[11px] text-slate-500 flex items-center gap-2">
                  <span className="font-semibold uppercase text-violet-700">{n.type}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatDateTime(n.createdAt)}</span>
                  {!n.readByUser && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-blue-700">Unread</span>
                    </>
                  )}
                </div>
                <h3 className="font-display text-sm font-bold text-slate-900">{n.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
              </div>

              {!n.readByUser && (
                <button
                  type="button"
                  onClick={() => handleMarkRead(n)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0 self-start sm:self-center"
                >
                  <Check className="w-3.5 h-3.5 text-blue-600" />
                  Mark Read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
