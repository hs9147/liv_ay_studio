import { useState } from "react";
import { useTranslation } from "react-i18next";

import { loginWithEmail, loginWithGoogle } from "./useAuth";

export function LoginScreen() {
  const { t } = useTranslation();
  const [error, setError] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = async () => {
    setError(false);
    try {
      await loginWithGoogle();
    } catch {
      setError(true);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(false);
    try {
      await loginWithEmail(email, password);
    } catch {
      setError(true);
    }
  };

  return (
    <main className="centered-screen">
      <h1>{t("auth.loginTitle")}</h1>
      <p>{t("auth.loginDescription")}</p>
      <form onSubmit={handleEmailLogin}>
        <label className="field">
          <span>{t("auth.email")}</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{t("auth.password")}</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button type="submit">{t("auth.loginWithEmail")}</button>
      </form>
      <button type="button" onClick={handleLogin}>
        {t("auth.loginWithGoogle")}
      </button>
      {error && <p role="alert">{t("auth.loginError")}</p>}
    </main>
  );
}
