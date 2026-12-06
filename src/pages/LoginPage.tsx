import React, { useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { PageRoute, UserRole } from '../types';
import {
  formatIstuInput,
  ISTU_NUMBER_LENGTH,
  isValidCollegeEmail,
  isValidIstuNumber,
} from '../utils/validation';

interface LoginPageProps {
  onNavigate: (page: PageRoute) => void;
}

export function LoginPage({ onNavigate }: LoginPageProps) {
  const { signInWithGoogle, signInWithEmail, resendVerificationEmail } = useAuth();
  const { showToast } = useToast();

  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [email, setEmail] = useState('');
  const [istuNumber, setIstuNumber] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsVerify, setNeedsVerify] = useState(false);

  const emailOk = isValidCollegeEmail(email);
  const istuOk = isValidIstuNumber(istuNumber);

  const routeByRole = (role: UserRole) => {
    if (role === 'admin') onNavigate('admin-dashboard');
    else if (role === 'faculty') onNavigate('faculty-dashboard');
    else onNavigate('student-dashboard');
  };

  const validateInstitutionalCredentials = (): boolean => {
    if (!emailOk) {
      setErrorMsg(
        'Only official college email addresses ending with @ghristu.edu.in are accepted (e.g. shrikant.misal.ce@ghristu.edu.in).'
      );
      return false;
    }
    if (!istuOk) {
      setErrorMsg(
        `Please enter your exact ${ISTU_NUMBER_LENGTH}-character ISTU No. starting with ISTU followed by 11 digits (e.g. ISTUxxxxxxxxx73).`
      );
      return false;
    }
    return true;
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setNeedsVerify(false);
    if (!validateInstitutionalCredentials()) return;

    setSubmitting(true);
    try {
      const profile = await signInWithGoogle({
        expectedEmail: email.trim().toLowerCase(),
        istuNumber: istuNumber.trim().toUpperCase(),
      });
      showToast(`Signed in as ${profile.name}`, 'success');
      routeByRole(profile.role);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMsg(msg);
      showToast('Sign-in failed', 'error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setNeedsVerify(false);
    if (!validateInstitutionalCredentials()) return;
    if (!password) {
      setErrorMsg('Please enter your password or use "Sign in with Google (@ghristu.edu.in)".');
      return;
    }

    setSubmitting(true);
    try {
      const profile = await signInWithEmail(email, password, istuNumber);
      showToast(`Welcome back, ${profile.name}`, 'success');
      routeByRole(profile.role);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      if (msg === 'EMAIL_NOT_VERIFIED') {
        setNeedsVerify(true);
        setErrorMsg('Please verify your college email address before accessing your dashboard.');
      } else if (msg.includes('auth/operation-not-allowed')) {
        setErrorMsg(
          'Email/Password login is not enabled in the Firebase Console yet. Click "Sign in with Google (@ghristu.edu.in)" below to verify your college email and sign in immediately.'
        );
      } else if (
        msg.includes('auth/invalid-credential') ||
        msg.includes('auth/wrong-password') ||
        msg.includes('auth/user-not-found')
      ) {
        setErrorMsg(
          'Incorrect email or password, or no password has been set on this account yet. Click "Sign in with Google (@ghristu.edu.in)" below to sign in and set a new password directly in My Profile.'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full mx-auto">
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
                Sign in to AttendX
              </h1>
              <p className="text-xs text-slate-500">
                College Email (@ghristu.edu.in) &amp; ISTU No. Required
              </p>
            </div>
          </div>

          {/* Role Selector Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 mb-6">
            {(['student', 'faculty', 'admin'] as UserRole[]).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setSelectedRole(role)}
                className={`py-2 px-2 sm:px-3 text-[11px] sm:text-xs font-semibold rounded-lg capitalize transition-colors whitespace-nowrap ${
                  selectedRole === role
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {role} Login
              </button>
            ))}
          </div>

          {errorMsg && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs leading-relaxed flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <div className="space-y-2">
                <p>{errorMsg}</p>
                {needsVerify && (
                  <button
                    type="button"
                    onClick={() =>
                      void resendVerificationEmail().then(() =>
                        showToast('Verification email sent.', 'success')
                      )
                    }
                    className="font-semibold underline hover:no-underline"
                  >
                    Resend verification email
                  </button>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleEmailLogin} className="space-y-4">
            {/* Step 1: College Email */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  1. College Email (@ghristu.edu.in)
                </label>
                {email.length > 0 && (
                  <span
                    className={`text-[11px] font-medium inline-flex items-center gap-1 ${
                      emailOk ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {emailOk ? (
                      <>
                        <BadgeCheck className="w-3.5 h-3.5" />
                        Valid domain
                      </>
                    ) : (
                      'Must end with @ghristu.edu.in'
                    )}
                  </span>
                )}
              </div>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="shrikant.misal.ce@ghristu.edu.in"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {/* Step 2: ISTU Number */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  2. ISTU No. (Exact 15 characters)
                </label>
                <span
                  className={`text-[11px] font-mono tabular-nums font-semibold ${
                    istuOk ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {istuNumber.length}/{ISTU_NUMBER_LENGTH}
                </span>
              </div>
              <div className="relative">
                <IdCard className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  minLength={ISTU_NUMBER_LENGTH}
                  maxLength={ISTU_NUMBER_LENGTH}
                  value={istuNumber}
                  onChange={(e) => setIstuNumber(formatIstuInput(e.target.value))}
                  placeholder="ISTUxxxxxxxxx73"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase tracking-wide focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Format: <span className="font-mono">ISTU</span> followed by 11 digits (e.g.{' '}
                <span className="font-mono">ISTUxxxxxxxxx73</span>).
              </p>
            </div>

            {/* Step 3: Password (for email/password auth) */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password (for Email Sign-In)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Forgot password? Use <span className="font-semibold text-slate-700">Sign in with Google (@ghristu.edu.in)</span> below, then update your password directly in <span className="font-semibold text-slate-700">My Profile</span>.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || !emailOk || !istuOk}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {submitting
                ? 'Signing in...'
                : `Sign in as ${selectedRole.charAt(0).toUpperCase() + selectedRole.slice(1)}`}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-400 font-medium">or verify via Google</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            disabled={submitting || !emailOk || !istuOk}
            onClick={handleGoogleSignIn}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Sign in with Google (@ghristu.edu.in)
          </button>

          <p className="mt-6 text-center text-xs text-slate-600">
            New student on campus?{' '}
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="font-semibold text-blue-600 hover:text-blue-700"
            >
              Create an account
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
