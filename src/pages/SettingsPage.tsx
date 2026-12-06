import React, { useEffect, useState } from 'react';
import { Save, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import {
  fetchAllUsers,
  saveCollegeSettings,
  updateUserRole,
} from '../services/firestoreService';
import { CollegeSettings, UserProfile, UserRole } from '../types';

interface SettingsPageProps {
  settings: CollegeSettings;
  onRefresh: () => Promise<void>;
}

export function SettingsPage({ settings, onRefresh }: SettingsPageProps) {
  const { profile, updateOwnProfile } = useAuth();
  const { showToast } = useToast();

  const isTrueAdmin = profile?.role === 'admin';
  const [form, setForm] = useState<CollegeSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [emailNotifications, setEmailNotifications] = useState<boolean>(
    profile?.emailNotifications ?? true
  );
  const [usersList, setUsersList] = useState<UserProfile[]>([]);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    if (!isTrueAdmin) return;
    fetchAllUsers()
      .then(setUsersList)
      .catch(() => {});
  }, [isTrueAdmin]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveCollegeSettings(form);
      showToast('College configuration saved', 'success');
      await onRefresh();
    } catch (err) {
      showToast('Unable to save settings', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleNotificationToggle = async (checked: boolean) => {
    setEmailNotifications(checked);
    try {
      await updateOwnProfile({ emailNotifications: checked });
      showToast('Notification preference updated', 'success');
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleRoleUpdate = async (uid: string, role: UserRole) => {
    try {
      await updateUserRole(uid, role);
      setUsersList((prev) => prev.map((u) => (u.uid === uid ? { ...u, role } : u)));
      showToast(`Updated user role to ${role}`, 'success');
    } catch (err) {
      showToast('Failed to change role', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Configure campus preferences, attendance check-in policies, and user access control.
        </p>
      </div>

      {/* Personal Notification Preferences */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <h2 className="font-display text-base font-bold text-slate-900 mb-3">
          Personal Preferences
        </h2>
        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-semibold text-slate-800">Event & Attendance Alerts</p>
            <p className="text-xs text-slate-500">
              Receive dashboard alerts for new campus events, seat confirmations, and attendance receipts.
            </p>
          </div>
          <input
            type="checkbox"
            checked={emailNotifications}
            onChange={(e) => handleNotificationToggle(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-blue-600"
          />
        </label>
      </div>

      {/* Admin Institution Configuration */}
      {isTrueAdmin && (
        <>
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900">
              Institution & Attendance Policies
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">College Name</label>
                <input
                  type="text"
                  required
                  value={form.collegeName}
                  onChange={(e) => setForm((p) => ({ ...p, collegeName: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Session</label>
                <input
                  type="text"
                  required
                  value={form.academicSession}
                  onChange={(e) => setForm((p) => ({ ...p, academicSession: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Email</label>
                <input
                  type="email"
                  required
                  value={form.contactEmail}
                  onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Phone</label>
                <input
                  type="text"
                  required
                  value={form.contactPhone}
                  onChange={(e) => setForm((p) => ({ ...p, contactPhone: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Campus Address</label>
              <input
                type="text"
                required
                value={form.campusAddress}
                onChange={(e) => setForm((p) => ({ ...p, campusAddress: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-6 pt-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableQrAttendance}
                  onChange={(e) => setForm((p) => ({ ...p, enableQrAttendance: e.target.checked }))}
                  className="rounded border-slate-300 text-blue-600"
                />
                Enable QR Code Attendance
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableCodeAttendance}
                  onChange={(e) => setForm((p) => ({ ...p, enableCodeAttendance: e.target.checked }))}
                  className="rounded border-slate-300 text-blue-600"
                />
                Enable Unique Attendance Code
              </label>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          </form>

          {/* Role-Based Access Control Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
              <Shield className="w-4 h-4 text-violet-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                User Role Assignments
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-3">Email</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-4 text-right">Assigned Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 px-4 font-semibold text-slate-900">{u.name}</td>
                      <td className="py-3 px-3 text-slate-600">{u.email}</td>
                      <td className="py-3 px-3 text-slate-600">{u.department}</td>
                      <td className="py-3 px-4 text-right">
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleUpdate(u.uid, e.target.value as UserRole)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                        >
                          <option value="student">Student</option>
                          <option value="faculty">Faculty</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
