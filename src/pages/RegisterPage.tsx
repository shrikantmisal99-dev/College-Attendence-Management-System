import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, GraduationCap, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { ACADEMIC_YEARS, DEPARTMENTS, PageRoute } from '../types';
import {
  DIVISION_MAX_LENGTH,
  formatDivisionInput,
  formatIstuInput,
  ISTU_NUMBER_LENGTH,
  isValidCollegeEmail,
  isValidIstuNumber,
} from '../utils/validation';

interface RegisterPageProps {
  onNavigate: (page: PageRoute) => void;
}

export function RegisterPage({ onNavigate }: RegisterPageProps) {
  const { registerWithEmail, signInWithGoogle } = useAuth();
  const { showToast } = useToast();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    rollNumber: '',
    mobile: '',
    department: DEPARTMENTS[0],
    academicYear: ACADEMIC_YEARS[0],
    division: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [verificationSent, setVerificationSent] = useState(false);

  const emailOk = isValidCollegeEmail(form.email);
  const istuOk = isValidIstuNumber(form.rollNumber);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (form.name.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!emailOk) {
      setErrorMsg('Only college email addresses ending with @ghristu.edu.in are allowed.');
      return;
    }
    if (!istuOk) {
      setErrorMsg(
        `Please enter your exact ${ISTU_NUMBER_LENGTH}-character ISTU No. (e.g. ISTUxxxxxxxxx73).`
      );
      return;
    }
    if (form.division.trim().length < 1) {
      setErrorMsg('Please enter your Class / Division (e.g. TB1).');
      return;
    }
    if (form.password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerWithEmail(form);
      if (res.needsVerification) {
        setVerificationSent(true);
        showToast('Account created. Verification link sent to your email.', 'success');
      } else {
        showToast('Registration complete!', 'success');
        onNavigate('student-dashboard');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete registration.';
      if (msg.includes('auth/operation-not-allowed')) {
        setErrorMsg(
          'Email/Password registration is not enabled in the Firebase Console yet. Click "Continue with Google" below to register immediately with your verified @ghristu.edu.in account.'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setErrorMsg('');
    if (!emailOk) {
      setErrorMsg('Enter your @ghristu.edu.in college email first.');
      return;
    }
    if (!istuOk) {
      setErrorMsg(
        `Enter your exact ${ISTU_NUMBER_LENGTH}-character ISTU No. (e.g. ISTUxxxxxxxxx73) before signing in with Google.`
      );
      return;
    }
    setSubmitting(true);
    try {
      const profile = await signInWithGoogle({
        expectedEmail: form.email.trim().toLowerCase(),
        istuNumber: form.rollNumber.trim().toUpperCase(),
        division: form.division.trim().toUpperCase() || undefined,
        department: form.department,
        academicYear: form.academicYear,
        mobile: form.mobile.trim() || undefined,
        name: form.name.trim() || undefined,
      });
      showToast(`Welcome to AttendX, ${profile.name}`, 'success');
      if (profile.role === 'admin') onNavigate('admin-dashboard');
      else if (profile.role === 'faculty') onNavigate('faculty-dashboard');
      else onNavigate('student-dashboard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-up failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-xl w-full mx-auto">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                Create Student Account
              </h1>
              <p className="text-xs text-slate-500">
                Use your @ghristu.edu.in college email and 15-character ISTU No.
              </p>
            </div>
          </div>

          {verificationSent ? (
            <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                Verification Email Sent
              </div>
              <p className="text-xs leading-relaxed">
                We sent a verification link to <strong>{form.email}</strong>. Verify your inbox, then return to the login page to access your student portal.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors"
              >
                Proceed to Sign In
              </button>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs leading-relaxed flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <p>{errorMsg}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="e.g. Diya Joshi"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        ISTU No. (15 chars)
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        {form.rollNumber.length}/{ISTU_NUMBER_LENGTH}
                      </span>
                    </div>
                    <input
                      type="text"
                      required
                      minLength={ISTU_NUMBER_LENGTH}
                      maxLength={ISTU_NUMBER_LENGTH}
                      value={form.rollNumber}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, rollNumber: formatIstuInput(e.target.value) }))
                      }
                      placeholder="ISTUxxxxxxxxx73"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      College Email (@ghristu.edu.in)
                    </label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="name.ce@ghristu.edu.in"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={form.mobile}
                      onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))}
                      placeholder="+91 98765 43210"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-1">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Academic Year
                    </label>
                    <select
                      value={form.academicYear}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          academicYear: e.target.value as typeof p.academicYear,
                        }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {ACADEMIC_YEARS.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Division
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
                  <div className="sm:col-span-1">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Department
                    </label>
                    <select
                      value={form.department}
                      onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-semibold hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'Creating Account...' : 'Create Student Account'}
                </button>
              </form>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs text-slate-400 font-medium">or</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignUp}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors"
              >
                Continue with Google
              </button>
            </>
          )}

          <p className="mt-6 text-center text-xs text-slate-600">
            Already registered?{' '}
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="font-semibold text-blue-600 hover:text-blue-700"
            >
              Sign in here
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
