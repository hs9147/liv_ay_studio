import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { useEffect, useState } from "react";

import { auth, googleProvider } from "../../shared/firebase";

export interface AuthState {
  user: User | null;
  loading: boolean;
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ user: null, loading: true });

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => setState({ user, loading: false }));
  }, []);

  return state;
}

export function loginWithGoogle(): Promise<unknown> {
  return signInWithPopup(auth, googleProvider);
}

// 앱은 Google·Apple·이메일 셋으로 가입시킨다 — 이메일로 가입한 작가도 같은 계정으로 들어와야 한다.
// 가입은 여기 없다(앱 쪽 흐름): Studio는 이미 있는 계정을 확인만 한다.
export function loginWithEmail(email: string, password: string): Promise<unknown> {
  return signInWithEmailAndPassword(auth, email, password);
}

export function logout(): Promise<void> {
  return signOut(auth);
}
