import { useState } from "react";
import { useTranslation } from "react-i18next";

import { loginWithGoogle } from "./useAuth";

export function LoginScreen() {
  const { t } = useTranslation();
  const [error, setError] = useState(false);

  const handleLogin = async () => {
    setError(false);
    try {
      await loginWithGoogle();
    } catch {
      setError(true);
    }
  };

  return (
    <main className="centered-screen">
      <h1>{t("auth.loginTitle")}</h1>
      <p>{t("auth.loginDescription")}</p>
      <button type="button" onClick={handleLogin}>
        {t("auth.loginWithGoogle")}
      </button>
      {error && <p role="alert">{t("auth.loginError")}</p>}
    </main>
  );
}
