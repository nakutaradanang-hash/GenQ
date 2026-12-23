import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.addScope('https://www.googleapis.com/auth/drive.file');

// Keep Google OAuth access token strictly in memory (never localStorage/sessionStorage).
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

export const getDriveAccessToken = () => cachedDriveAccessToken;

export const initAuthListener = (
  onChange: (user: User | null, driveToken: string | null) => void,
) => {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
      onChange(null, null);
      return;
    }
    if (!isSigningIn) {
      onChange(user, cachedDriveAccessToken);
    }
  });
};

export const signInWithGoogle = async (): Promise<{ user: User; driveToken: string | null }> => {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedDriveAccessToken = credential?.accessToken ?? null;
    return { user: result.user, driveToken: cachedDriveAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const logOut = async () => {
  cachedDriveAccessToken = null;
  await signOut(auth);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in required to sync with cloud.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
