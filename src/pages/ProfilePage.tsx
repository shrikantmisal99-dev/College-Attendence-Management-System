import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { ACADEMIC_YEARS, AttendanceRecord, DEPARTMENTS, EventRegistration } from '../types';
import {
  DIVISION_MAX_LENGTH,
  formatDivisionInput,
  formatIstuInput,
  ISTU_NUMBER_LENGTH,
  isValidIstuNumber,
} from '../utils/validation';

interface ProfilePageProps {
  registrations: EventRegistration[];
  attendance: AttendanceRecord[];
  onRefresh?: () => Promise<void>;
}

export function ProfilePage({ registrations, attendance, onRefresh }: ProfilePageProps) {
  const {
    profile,
    firebaseUser,
    hasPasswordProvider,
    updateOwnProfile,
    changeOwnPassword,
    setOrChangePasswordWithGoogle,
    sendOwnPasswordReset,
  } = useAuth();
  const { showToast } = useToast();

  const [form, setForm] = useState({
    name: profile?.name || '',
    department: profile?.department || DEPARTMENTS[0],
    mobile: profile?.mobile || '',
    rollNumber: profile?.rollNumber || '',
    academicYear: profile?.academicYear || ACADEMIC_YEARS[0],
    division: profile?.division || '',
    designation: profile?.designation || '',
  });
  const [saving, setSaving] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showPasswords, setShowPasswords] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [verifyingGooglePassword, setVerifyingGooglePassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!profile) return;
    setForm({
      name: profile.name || '',
      department: profile.department || DEPARTMENTS[0],
      mobile: profile.mobile || '',
      rollNumber: profile.rollNumber || '',
      academicYear: profile.academicYear || ACADEMIC_YEARS[0],
      division: profile.division || '',
      designation: profile.designation || '',
    });
  }, [profile]);

  if (!profile) return null;

  const isStudent = profile.role === 'student';
  const istuLocked = isStudent && Boolean(profile.rollNumber && isValidIstuNumber(profile.rollNumber));

  const myRegCount = registrations.filter(
    (r) => r.studentUid === profile.uid && r.status === 'registered'
  ).length;
  const profileIstu = (profile.rollNumber || '').trim().toUpperCase();
  const myPresentCount = attendance.filter(
    (a) =>
      a.status === 'present' &&
      (a.studentUid === profile.uid ||
        (profileIstu.length > 0 && a.rollNumber.trim().toUpperCase() === profileIstu))
  ).length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStudent && form.name.trim().length < 2) {
      showToast('Invalid Name', 'error', 'Full Name must be at least 2 characters.');
      return;
    }
    if (isStudent && !istuLocked && !isValidIstuNumber(form.rollNumber)) {
      showToast(
        'Invalid ISTU No.',
        'error',
        `Enter your exact ${ISTU_NUMBER_LENGTH}-character ISTU No. (e.g. ISTU24010010073).`
      );
      return;
    }
    if (isStudent && !form.division.trim()) {
      showToast('Division Required', 'error', 'Please enter your Class / Division (e.g. TB1).');
      return;
    }
    if (form.mobile.trim().length > 0 && form.mobile.trim().length < 7) {
      showToast('Invalid Mobile Number', 'error', 'Enter a valid mobile number (at least 7 digits).');
      return;
    }
    setSaving(true);
    try {
      if (isStudent) {
        await updateOwnProfile({
          department: form.department,
          mobile: form.mobile,
          academicYear: form.academicYear,
          division: form.division,
          ...(!istuLocked ? { rollNumber: form.rollNumber } : {}),
        });
      } else {
        await updateOwnProfile(form);
      }
      await onRefresh?.();
      showToast(
        'Account details updated',
        'success',
        isStudent ? 'Your mobile, department, academic year, and division are synced.' : undefined
      );
    } catch (err) {
      showToast('Failed to update profile', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const validateNewPasswordFields = (): boolean => {
    setPasswordFeedback(null);
    if (passwordForm.newPassword.length < 6) {
      const msg = 'New password must be at least 6 characters.';
      setPasswordFeedback({ type: 'error', message: msg });
      showToast('Password too short', 'error', msg);
      return false;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      const msg = 'Confirm password must match the new password.';
      setPasswordFeedback({ type: 'error', message: msg });
      showToast('Passwords do not match', 'error', msg);
      return false;
    }
    return true;
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPasswordProvider) {
      await handleGoogleVerifiedPasswordUpdate();
      return;
    }
    if (!validateNewPasswordFields()) return;
    if (!passwordForm.currentPassword) {
      const msg = 'Enter your current password, or click "Verify with Google & Update Password" below.';
      setPasswordFeedback({ type: 'error', message: msg });
      showToast('Current password required', 'error', msg);
      return;
    }
    setUpdatingPassword(true);
    try {
      await changeOwnPassword(passwordForm.currentPassword, passwordForm.newPassword);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      const okMsg = 'Your password has been updated. You can now sign in with it anytime.';
      setPasswordFeedback({ type: 'success', message: okMsg });
      showToast('Password updated successfully', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update password.';
      setPasswordFeedback({ type: 'error', message: msg });
      showToast('Unable to change password', 'error', msg);
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleGoogleVerifiedPasswordUpdate = async () => {
    if (!validateNewPasswordFields()) return;
    setVerifyingGooglePassword(true);
    try {
      await setOrChangePasswordWithGoogle(passwordForm.newPassword);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      const okMsg = hasPasswordProvider
        ? 'Your password has been reset directly via Google verification.'
        : 'Password set! You can now sign in with either Google or Email + Password.';
      setPasswordFeedback({ type: 'success', message: okMsg });
      showToast('Password saved successfully', 'success', okMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save password.';
      setPasswordFeedback({ type: 'error', message: msg });
      showToast('Unable to save password', 'error', msg);
    } finally {
      setVerifyingGooglePassword(false);
    }
  };

  const handleSendResetEmail = async () => {
    setSendingReset(true);
    setPasswordFeedback(null);
    try {
      await sendOwnPasswordReset();
      const msg = `Reset link sent to ${profile.email}. Open it immediately—college mail scanners can expire single-use links.`;
      setPasswordFeedback({ type: 'success', message: msg });
      showToast('Password email sent', 'success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send reset email.';
      setPasswordFeedback({ type: 'error', message: msg });
      showToast('Unable to send email', 'error', msg);
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">My Account &amp; Profile</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          {isStudent
            ? 'Modify your mobile number, department, academic year, division, and password. Name, email, and ISTU No. remain locked after account creation.'
            : 'Manage your institutional identity, contact details, and password.'}
        </p>
      </div>

      {/* Summary Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
            {profile.name.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">{profile.name}</h2>
            <p className="text-xs text-slate-600">
              {profile.email} · <span className="capitalize font-semibold text-blue-700">{profile.role}</span>
            </p>
            <p className="text-xs text-emerald-700 mt-1 inline-flex items-center gap-1">
              {firebaseUser?.emailVerified ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verified Institutional Account
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                  Pending Email Verification
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-6 text-xs border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
          <div>
            <span className="text-slate-500 block">Registered</span>
            <span className="font-display text-lg font-bold text-slate-900 tabular-nums">
              {myRegCount}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Attended</span>
            <span className="font-display text-lg font-bold text-blue-700 tabular-nums">
              {myPresentCount}
            </span>
          </div>
        </div>
      </div>

      {/* Account Details Form */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Verified Institutional Email
            </label>
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600">
              <Mail className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="truncate">{profile.email}</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">Full Name</label>
              {isStudent && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              )}
            </div>
            {isStudent ? (
              <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-700">
                {profile.name}
              </div>
            ) : (
              <input
                type="text"
                required
                minLength={2}
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Mobile Number
            </label>
            <input
              type="tel"
              value={form.mobile}
              onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))}
              placeholder="+91 98765 43210"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Department</label>
            <select
              value={form.department}
              onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                {isStudent ? 'ISTU No. (15 chars)' : 'Designation'}
              </label>
              {isStudent && istuLocked && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              )}
            </div>
            {isStudent ? (
              istuLocked ? (
                <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono uppercase text-slate-700">
                  {profile.rollNumber}
                </div>
              ) : (
                <input
                  type="text"
                  minLength={ISTU_NUMBER_LENGTH}
                  maxLength={ISTU_NUMBER_LENGTH}
                  value={form.rollNumber}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, rollNumber: formatIstuInput(e.target.value) }))
                  }
                  placeholder="ISTUxxxxxxxxx73"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              )
            ) : (
              <input
                type="text"
                value={form.designation}
                onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))}
                placeholder="e.g. Dean / Event Coordinator"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            )}
          </div>

          {isStudent && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Academic Year
              </label>
              <select
                value={form.academicYear}
                onChange={(e) => setForm((p) => ({ ...p, academicYear: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {isStudent && (
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Class / Division
              </label>
              <input
                type="text"
                required
                maxLength={DIVISION_MAX_LENGTH}
                value={form.division}
                onChange={(e) =>
                  setForm((p) => ({ ...p, division: formatDivisionInput(e.target.value) }))
                }
                placeholder="e.g. TB1"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        )}

        <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
          <p className="text-[11px] text-slate-500">
            {isStudent
              ? 'Only Mobile Number, Department, Academic Year, and Division can be changed here.'
              : 'Changes save immediately to your institutional profile.'}
          </p>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Password Update Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {hasPasswordProvider ? 'Change Password' : 'Set Account Password'}
              </h2>
              <p className="text-xs text-slate-500">
                {hasPasswordProvider
                  ? 'Update your password with your current password or verify directly with Google.'
                  : 'Create a password directly in AttendX using Google verification—no expiring email links needed.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showPasswords ? 'Hide passwords' : 'Show passwords'}
          </button>
        </div>

        {passwordFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs ${
              passwordFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {passwordFeedback.message}
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="space-y-4">
          <div className={`grid gap-4 ${hasPasswordProvider ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {hasPasswordProvider && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Current Password
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={passwordForm.currentPassword}
                  onChange={(e) =>
                    setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))
                  }
                  placeholder="Enter current password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                New Password
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={6}
                value={passwordForm.newPassword}
                onChange={(e) =>
                  setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))
                }
                placeholder="Minimum 6 characters"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirm New Password
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={6}
                value={passwordForm.confirmPassword}
                onChange={(e) =>
                  setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))
                }
                placeholder="Re-enter new password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-3">
              {hasPasswordProvider && (
                <button
                  type="button"
                  disabled={verifyingGooglePassword || updatingPassword}
                  onClick={handleGoogleVerifiedPasswordUpdate}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                >
                  {verifyingGooglePassword
                    ? 'Verifying with Google...'
                    : 'Forgot Current Password? Verify with Google'}
                </button>
              )}
              <button
                type="button"
                disabled={sendingReset}
                onClick={handleSendResetEmail}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 underline disabled:opacity-50"
              >
                {sendingReset ? 'Sending reset link...' : 'Send backup reset email'}
              </button>
            </div>

            {hasPasswordProvider ? (
              <button
                type="submit"
                disabled={updatingPassword || verifyingGooglePassword}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                <KeyRound className="w-4 h-4" />
                {updatingPassword ? 'Updating...' : 'Update Password'}
              </button>
            ) : (
              <button
                type="submit"
                disabled={verifyingGooglePassword}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                <KeyRound className="w-4 h-4" />
                {verifyingGooglePassword
                  ? 'Verifying with Google...'
                  : 'Verify with Google & Set Password'}
              </button>
            )}
          </div>

          <p className="text-[11px] text-slate-500">
            Tip: College email security scanners can consume single-use reset links and show &ldquo;link expired or already used&rdquo;. Updating your password directly above with Google verification avoids that issue.
          </p>
        </form>
      </div>
    </div>
  );
}
