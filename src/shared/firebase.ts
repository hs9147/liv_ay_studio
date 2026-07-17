// 기존 Liv-ay 플랫폼과 동일 Firebase 프로젝트 — 스튜디오 로그인 동일 계정 (v1.3 §2.1)
import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, getAuth } from "firebase/auth";

const firebaseApp = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
});

export const auth = getAuth(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
