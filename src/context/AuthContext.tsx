import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { syncOwnStudentDetails } from '../services/firestoreService';
import { UserProfile, UserRole } from '../types';
import { isValidCollegeEmail, isValidIstuNumber } from '../utils/validation';

const BOOTSTRAP_ADMIN_EMAIL = 'shrikant.misal.ce@ghristu.edu.in';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  activeRole: UserRole;
  setActiveRole: (role: UserRole) => void;
  authReady: boolean;
  loading: boolean;
  hasPasswordProvider: boolean;
  hasGoogleProvider: boolean;
  signInWithGoogle: (opts?: {
    expectedEmail?: string;
    istuNumber?: string;
    division?: string;
    department?: string;
    academicYear?: string;
    mobile?: string;
    name?: string;
  }) => Promise<UserProfile>;
  signInWithEmail: (email: string, password: string, istuNumber?: string) => Promise<UserProfile>;
  registerWithEmail: (input: {
    name: string;
    email: string;
    password: string;
    department: string;
    mobile?: string;
    rollNumber?: string;
    academicYear?: string;
    division?: string;
  }) => Promise<{ needsVerification: boolean }>;
  resendVerificationEmail: () => Promise<void>;
  updateOwnProfile: (updates: Partial<UserProfile>) => Promise<void>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  setOrChangePasswordWithGoogle: (newPassword: string) => Promise<void>;
  sendOwnPasswordReset: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeRole, setActiveRoleState] = useState<UserRole>('student');
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authVersion, setAuthVersion] = useState(0);

  const hasPasswordProvider = useMemo(
    () => Boolean(firebaseUser?.providerData.some((p) => p.providerId === 'password')),
    [firebaseUser, authVersion]
  );

  const hasGoogleProvider = useMemo(
    () => Boolean(firebaseUser?.providerData.some((p) => p.providerId === 'google.com')),
    [firebaseUser, authVersion]
  );

  const ensureUserProfile = useCallback(async (user: User, fallbackInfo?: Partial<UserProfile>): Promise<UserProfile> => {
    const email = (user.email || '').toLowerCase();
    if (!isValidCollegeEmail(email)) {
      await signOut(auth);
      throw new Error('Only @ghristu.edu.in college email addresses are allowed to sign in.');
    }

    const userRef = doc(db, 'users', user.uid);
    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    }

    const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;

    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      const updates: Record<string, unknown> = {};
      if (isBootstrapAdmin && existing.role !== 'admin') {
        updates.role = 'admin';
        existing.role = 'admin';
      }
      if (fallbackInfo?.rollNumber && isValidIstuNumber(fallbackInfo.rollNumber) && existing.rollNumber !== fallbackInfo.rollNumber) {
        updates.rollNumber = fallbackInfo.rollNumber.toUpperCase();
        existing.rollNumber = fallbackInfo.rollNumber.toUpperCase();
      }
      if (fallbackInfo?.division && fallbackInfo.division.trim()) {
        const nextDiv = fallbackInfo.division.trim().toUpperCase().slice(0, 20);
        if (existing.division !== nextDiv) {
          updates.division = nextDiv;
          existing.division = nextDiv;
        }
      }
      if (Object.keys(updates).length > 0 && user.emailVerified) {
        try {
          await updateDoc(userRef, { ...updates, updatedAt: serverTimestamp() });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
        }
      }
      return existing;
    }

    // Link pre-existing student directory record if email matches
    let matchedStudentData: {
      rollNumber?: string;
      department?: string;
      academicYear?: string;
      division?: string;
      mobile?: string;
    } = {};

    if (user.emailVerified && email) {
      try {
        const stuQ = query(collection(db, 'students'), where('email', '==', email), limit(1));
        const stuSnap = await getDocs(stuQ);
        if (!stuSnap.empty) {
          const stuDoc = stuSnap.docs[0];
          const stu = stuDoc.data();
          matchedStudentData = {
            rollNumber: stu.rollNumber,
            department: stu.department,
            academicYear: stu.academicYear,
            division: stu.division,
            mobile: stu.mobile,
          };
          if (!stu.userId) {
            await updateDoc(doc(db, 'students', stuDoc.id), {
              userId: user.uid,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // Non-blocking lookup
      }
    }

    const assignedRole: UserRole = isBootstrapAdmin ? 'admin' : 'student';
    const newProfile: UserProfile = {
      uid: user.uid,
      name: (fallbackInfo?.name || user.displayName || email.split('@')[0] || 'Campus User').slice(0, 120),
      email,
      role: assignedRole,
      department: (fallbackInfo?.department || matchedStudentData.department || 'Computer Engineering').slice(0, 100),
      mobile: (fallbackInfo?.mobile || matchedStudentData.mobile || '').slice(0, 24),
      rollNumber: (fallbackInfo?.rollNumber || matchedStudentData.rollNumber || '').slice(0, 40),
      academicYear: (fallbackInfo?.academicYear || matchedStudentData.academicYear || 'First Year').slice(0, 30),
      division: (fallbackInfo?.division || matchedStudentData.division || '').trim().toUpperCase().slice(0, 20),
      avatarUrl: (user.photoURL || '').slice(0, 2048),
      emailNotifications: true,
    };

    if (user.emailVerified) {
      try {
        await setDoc(userRef, {
          ...newProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
      }
    }

    return newProfile;
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user && user.emailVerified) {
        try {
          const loaded = await ensureUserProfile(user);
          setProfile(loaded);
          setActiveRoleState(loaded.role);
        } catch (err) {
          console.error('Failed loading user profile:', err);
          setProfile(null);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
      setLoading(false);
    });
    return unsubscribe;
  }, [ensureUserProfile]);

  const setActiveRole = useCallback(
    (role: UserRole) => {
      if (profile?.role === 'admin') {
        setActiveRoleState(role);
      }
    },
    [profile?.role]
  );

  const signInWithGoogle = useCallback(
    async (opts?: {
      expectedEmail?: string;
      istuNumber?: string;
      division?: string;
      department?: string;
      academicYear?: string;
      mobile?: string;
      name?: string;
    }) => {
      const provider = new GoogleAuthProvider();
      const params: Record<string, string> = {
        prompt: 'select_account',
        hd: 'ghristu.edu.in',
      };
      if (opts?.expectedEmail && isValidCollegeEmail(opts.expectedEmail)) {
        params.login_hint = opts.expectedEmail.trim().toLowerCase();
      }
      provider.setCustomParameters(params);

      const result = await signInWithPopup(auth, provider || googleProvider);
      const signedEmail = (result.user.email || '').trim().toLowerCase();
      if (!isValidCollegeEmail(signedEmail)) {
        await signOut(auth);
        throw new Error('Only @ghristu.edu.in college email addresses are allowed to sign in.');
      }
      if (opts?.expectedEmail && signedEmail !== opts.expectedEmail.trim().toLowerCase()) {
        await signOut(auth);
        throw new Error(
          `Selected Google account (${signedEmail}) does not match the entered college email (${opts.expectedEmail.trim().toLowerCase()}).`
        );
      }

      const loaded = await ensureUserProfile(result.user, {
        rollNumber: opts?.istuNumber?.trim().toUpperCase(),
        division: opts?.division?.trim().toUpperCase(),
        department: opts?.department,
        academicYear: opts?.academicYear,
        mobile: opts?.mobile,
        name: opts?.name,
      });
      setProfile(loaded);
      setActiveRoleState(loaded.role);
      return loaded;
    },
    [ensureUserProfile]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string, istuNumber?: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidCollegeEmail(cleanEmail)) {
        throw new Error('Only @ghristu.edu.in college email addresses are allowed to sign in.');
      }
      if (istuNumber !== undefined && !isValidIstuNumber(istuNumber)) {
        throw new Error('Please enter a valid 15-character ISTU No. (e.g. ISTUxxxxxxxxx73).');
      }
      const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
      if (!result.user.emailVerified) {
        throw new Error('EMAIL_NOT_VERIFIED');
      }
      const loaded = await ensureUserProfile(result.user, {
        rollNumber: istuNumber?.trim().toUpperCase(),
      });
      setProfile(loaded);
      setActiveRoleState(loaded.role);
      return loaded;
    },
    [ensureUserProfile]
  );

  const registerWithEmail = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      department: string;
      mobile?: string;
      rollNumber?: string;
      academicYear?: string;
      division?: string;
    }) => {
      const cleanEmail = input.email.trim().toLowerCase();
      if (!isValidCollegeEmail(cleanEmail)) {
        throw new Error('Only @ghristu.edu.in college email addresses are allowed.');
      }
      if (!input.rollNumber || !isValidIstuNumber(input.rollNumber)) {
        throw new Error('Please enter a valid 15-character ISTU No. (e.g. ISTUxxxxxxxxx73).');
      }
      const result = await createUserWithEmailAndPassword(auth, cleanEmail, input.password);
      await updateProfile(result.user, { displayName: input.name.trim() });
      await sendEmailVerification(result.user);
      if (result.user.emailVerified) {
        const loaded = await ensureUserProfile(result.user, {
          ...input,
          rollNumber: input.rollNumber.trim().toUpperCase(),
        });
        setProfile(loaded);
        setActiveRoleState(loaded.role);
        return { needsVerification: false };
      }
      return { needsVerification: true };
    },
    [ensureUserProfile]
  );

  const resendVerificationEmail = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const updateOwnProfile = useCallback(
    async (updates: Partial<UserProfile>) => {
      if (!firebaseUser || !profile) return;
      const userRef = doc(db, 'users', firebaseUser.uid);
      const sanitized: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      const localUpdates: Partial<UserProfile> = {};
      const isStudent = profile.role === 'student';

      if (!isStudent && typeof updates.name === 'string') {
        const cleanName = updates.name.trim().slice(0, 120);
        sanitized.name = cleanName;
        localUpdates.name = cleanName;
      }
      if (typeof updates.department === 'string') {
        const cleanDept = updates.department.trim().slice(0, 100);
        sanitized.department = cleanDept;
        localUpdates.department = cleanDept;
      }
      if (typeof updates.mobile === 'string') {
        const cleanMobile = updates.mobile.trim().slice(0, 24);
        sanitized.mobile = cleanMobile;
        localUpdates.mobile = cleanMobile;
      }
      if (
        typeof updates.rollNumber === 'string' &&
        (!isStudent || !profile.rollNumber)
      ) {
        const cleanRoll = updates.rollNumber.trim().toUpperCase().slice(0, 40);
        if (!isStudent || isValidIstuNumber(cleanRoll)) {
          sanitized.rollNumber = cleanRoll;
          localUpdates.rollNumber = cleanRoll;
        }
      }
      if (typeof updates.academicYear === 'string') {
        const cleanYear = updates.academicYear.trim().slice(0, 30);
        sanitized.academicYear = cleanYear;
        localUpdates.academicYear = cleanYear;
      }
      if (typeof updates.division === 'string') {
        const cleanDiv = updates.division.trim().toUpperCase().slice(0, 20);
        sanitized.division = cleanDiv;
        localUpdates.division = cleanDiv;
      }
      if (!isStudent && typeof updates.designation === 'string') {
        const cleanDesig = updates.designation.trim().slice(0, 80);
        sanitized.designation = cleanDesig;
        localUpdates.designation = cleanDesig;
      }
      if (!isStudent && typeof updates.avatarUrl === 'string') {
        const cleanAvatar = updates.avatarUrl.trim().slice(0, 2048);
        sanitized.avatarUrl = cleanAvatar;
        localUpdates.avatarUrl = cleanAvatar;
      }
      if (typeof updates.emailNotifications === 'boolean') {
        sanitized.emailNotifications = updates.emailNotifications;
        localUpdates.emailNotifications = updates.emailNotifications;
      }

      try {
        await updateDoc(userRef, sanitized);
        if (!isStudent && localUpdates.name && localUpdates.name !== firebaseUser.displayName) {
          await updateProfile(firebaseUser, { displayName: localUpdates.name }).catch(() => {});
        }
        if (isStudent) {
          await syncOwnStudentDetails(firebaseUser.uid, profile.email, {
            department: localUpdates.department,
            academicYear: localUpdates.academicYear,
            division: localUpdates.division,
            mobile: localUpdates.mobile,
          });
        }
        setProfile((prev) => (prev ? { ...prev, ...localUpdates } : prev));
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, profile]
  );

  const mapPasswordError = (err: unknown): Error => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const msg = err instanceof Error ? err.message : '';
    const combined = `${code} ${msg}`.toLowerCase();

    if (combined.includes('wrong-password') || combined.includes('invalid-credential')) {
      return new Error('Current password is incorrect.');
    }
    if (combined.includes('weak-password')) {
      return new Error('New password is too weak. Use at least 6 characters.');
    }
    if (combined.includes('too-many-requests')) {
      return new Error('Too many attempts. Please wait a moment before trying again.');
    }
    if (combined.includes('popup-closed-by-user') || combined.includes('cancelled-popup-request')) {
      return new Error('Google verification popup was closed before completing.');
    }
    if (combined.includes('popup-blocked')) {
      return new Error('Pop-up was blocked by your browser. Please allow pop-ups and try again.');
    }
    if (combined.includes('user-mismatch')) {
      return new Error('Please choose the same @ghristu.edu.in Google account you are signed in with.');
    }
    if (combined.includes('requires-recent-login')) {
      return new Error('Your sign-in session expired. Please verify with Google or sign in again and retry.');
    }
    if (combined.includes('operation-not-allowed')) {
      return new Error(
        'Email/Password sign-in is disabled in Firebase Authentication settings. You can continue signing in seamlessly with Google (@ghristu.edu.in).'
      );
    }
    return err instanceof Error ? err : new Error('Unable to update password.');
  };

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!firebaseUser || !firebaseUser.email) {
        throw new Error('You must be signed in to change your password.');
      }
      if (!hasPasswordProvider) {
        throw new Error(
          'No password is set on this account yet. Use "Verify with Google & Set Password" below to create one directly.'
        );
      }
      if (newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters.');
      }
      try {
        const credential = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
        const reauthResult = await reauthenticateWithCredential(firebaseUser, credential);
        await updatePassword(reauthResult.user, newPassword);
        await reauthResult.user.reload();
        setFirebaseUser(auth.currentUser);
        setAuthVersion((v) => v + 1);
      } catch (err) {
        throw mapPasswordError(err);
      }
    },
    [firebaseUser, hasPasswordProvider]
  );

  const setOrChangePasswordWithGoogle = useCallback(
    async (newPassword: string) => {
      if (!firebaseUser || !firebaseUser.email) {
        throw new Error('You must be signed in to set or change your password.');
      }
      if (newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters.');
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({
        prompt: 'select_account',
        hd: 'ghristu.edu.in',
        login_hint: firebaseUser.email.toLowerCase(),
      });

      try {
        const reauthResult = await reauthenticateWithPopup(firebaseUser, provider);
        const targetUser = reauthResult.user;
        const alreadyHasPassword = targetUser.providerData.some(
          (p) => p.providerId === 'password'
        );

        if (alreadyHasPassword) {
          await updatePassword(targetUser, newPassword);
        } else {
          const emailCredential = EmailAuthProvider.credential(firebaseUser.email, newPassword);
          try {
            await linkWithCredential(targetUser, emailCredential);
          } catch (linkErr) {
            const linkCode =
              typeof linkErr === 'object' && linkErr !== null && 'code' in linkErr
                ? String((linkErr as { code?: unknown }).code)
                : '';
            if (linkCode === 'auth/provider-already-linked') {
              await updatePassword(targetUser, newPassword);
            } else {
              throw linkErr;
            }
          }
        }

        await targetUser.reload();
        setFirebaseUser(auth.currentUser);
        setAuthVersion((v) => v + 1);
      } catch (err) {
        throw mapPasswordError(err);
      }
    },
    [firebaseUser]
  );

  const sendOwnPasswordReset = useCallback(async () => {
    if (!firebaseUser?.email) {
      throw new Error('No institutional email address found on this account.');
    }
    await sendPasswordResetEmail(auth, firebaseUser.email);
  }, [firebaseUser]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setActiveRoleState('student');
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser && firebaseUser.emailVerified) {
      const loaded = await ensureUserProfile(firebaseUser);
      setProfile(loaded);
      setActiveRoleState(loaded.role);
    }
  }, [ensureUserProfile, firebaseUser]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        activeRole,
        setActiveRole,
        authReady,
        loading,
        hasPasswordProvider,
        hasGoogleProvider,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resendVerificationEmail,
        updateOwnProfile,
        changeOwnPassword,
        setOrChangePasswordWithGoogle,
        sendOwnPasswordReset,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
