import { useTranslation } from "react-i18next";
import { Link, Route, Routes } from "react-router-dom";

import { EditorPage } from "../features/editor/EditorPage";
import { PrintPage } from "../features/export/PrintPage";
import { LoginScreen } from "../features/auth/LoginScreen";
import { ProGateScreen } from "../features/auth/ProGateScreen";
import { logout, useAuth } from "../features/auth/useAuth";
import { ProjectListScreen } from "../features/project/ProjectListScreen";
import { useProjects } from "../features/project/useProjects";
import { ApiError } from "../shared/api/client";
import { LanguageSwitcher } from "../shared/ui/LanguageSwitcher";

function StudioHome() {
  const { t } = useTranslation();
  const { data, isPending, error, refetch } = useProjects();

  if (isPending) {
    return <p>{t("common.loading")}</p>;
  }
  if (error instanceof ApiError && error.code === "STUDIO_PRO_REQUIRED") {
    return <ProGateScreen />;
  }
  if (error) {
    return (
      <main className="centered-screen">
        <p role="alert">{t("projects.loadError")}</p>
        <button type="button" onClick={() => refetch()}>
          {t("common.retry")}
        </button>
      </main>
    );
  }
  return <ProjectListScreen projects={data ?? []} />;
}

export default function App() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();

  if (loading) {
    return <p>{t("common.loading")}</p>;
  }
  if (!user) {
    return (
      <>
        <header className="app-header">
          <span>{t("app.title")}</span>
          <LanguageSwitcher />
        </header>
        <LoginScreen />
      </>
    );
  }
  return (
    <>
      <header className="app-header">
        <Link to="/">{t("app.title")}</Link>
        <nav>
          <LanguageSwitcher />
          <button type="button" onClick={() => logout()}>
            {t("common.logout")}
          </button>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<StudioHome />} />
        <Route path="/projects/:projectId" element={<EditorPage />} />
        <Route path="/projects/:projectId/print/:storyNodeId" element={<PrintPage />} />
      </Routes>
    </>
  );
}
