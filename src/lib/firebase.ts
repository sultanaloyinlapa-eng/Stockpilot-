import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  sendEmailVerification,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
let dbInstance;
try {
  dbInstance = initializeFirestore(
    app,
    {
      experimentalAutoDetectLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = dbInstance;
export const auth = getAuth(app);

const persistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => undefined);

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

export function isInAppWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /WhatsApp|FBAN|FBAV|Instagram|Telegram|Line\/|MicroMessenger|wv\)/i.test(ua);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function extractFirebaseErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code || '';
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      if (parsed.error.includes('Quota exceeded')) {
        return 'Daily database quota reached. Please try again after midnight Pacific or upgrade your Firebase plan.';
      }
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return 'Permission denied while accessing your shop data. Please retry or sign out and sign back in with your verified Google account.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error string
  }
  const combined = `${code} ${raw}`;
  if (combined.includes('popup-closed-by-user') || combined.includes('user-cancelled')) {
    return 'Google sign-in window closed before finishing. Tap "Continue with Google" again or use Full-Page Sign-In below.';
  }
  if (combined.includes('cancelled-popup-request')) {
    return 'Another sign-in window was already opening. Please tap once and finish signing in.';
  }
  if (combined.includes('popup-blocked')) {
    return 'Your browser blocked the sign-in popup. Allow popups or tap Full-Page Google Sign-In below.';
  }
  if (combined.includes('operation-not-supported-in-this-environment')) {
    return 'Popups are not supported inside this browser view. Try Full-Page Sign-In or open this page in Chrome / Safari.';
  }
  if (combined.includes('web-storage-unsupported')) {
    return 'Browser storage/cookies are blocked. Enable cookies or open SM-STOCKS in your main phone browser.';
  }
  if (combined.includes('account-exists-with-different-credential')) {
    return 'An account already exists with this email under another sign-in method.';
  }
  if (combined.includes('unauthorized-domain')) {
    return 'This app domain is not yet authorized in Firebase Authentication settings.';
  }
  if (combined.includes('too-many-requests')) {
    return 'Too many sign-in attempts right now. Wait a few moments and try again.';
  }
  if (combined.includes('network-request-failed')) {
    return 'Network error while signing in. Check your internet connection and try again.';
  }
  if (combined.includes('user-disabled')) {
    return 'This Google account has been disabled for sign-in.';
  }
  if (combined.includes('internal-error')) {
    return 'Google sign-in hit a temporary connection error. Please try again or open SM-STOCKS in Chrome / Safari.';
  }
  if (combined.includes('Missing or insufficient permissions') || combined.includes('permission-denied')) {
    return 'Permission denied while accessing your shop workspace. Please retry or sign in again with a verified Google account.';
  }
  if (combined.includes('Quota exceeded')) {
    return 'Daily database quota reached. Please try again after midnight Pacific.';
  }
  if (combined.includes('unavailable') || combined.includes('client is offline')) {
    return 'Could not reach the cloud database right now. Your device may be offline or on a weak connection — please try again when connected.';
  }
  return raw || 'An unexpected error occurred.';
}

let redirectCheckPromise: Promise<{ user: User | null; error: unknown | null }> | null = null;

export function checkRedirectSignIn(): Promise<{ user: User | null; error: unknown | null }> {
  if (!redirectCheckPromise) {
    redirectCheckPromise = (async () => {
      try {
        await persistenceReady;
        const result = await getRedirectResult(auth);
        return { user: result?.user ?? null, error: null };
      } catch (error) {
        return { user: null, error };
      }
    })();
  }
  return redirectCheckPromise;
}

export async function signInWithGoogle(): Promise<User | null> {
  await persistenceReady;
  const inIframe = isInIframe();
  const standalone = isStandalonePwa();

  if (!inIframe && standalone) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code || '';
    if (
      !inIframe &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported')
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await persistenceReady;
  await signInWithRedirect(auth, googleProvider);
}

export async function sendVerificationEmailToUser(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

