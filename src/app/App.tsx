import { useTranslation } from "react-i18next";
import { Link, Route, Routes } from "react-router-dom";

import { LoginScreen } from "../features/auth/LoginScreen";
import { ProGateScreen } from "../features/auth/ProGateScreen";
import { logout, useAuth } from "../features/auth/useAuth";
import { NodeEditor } from "../features/nodes/NodeEditor";
import { NodeListScreen } from "../features/nodes/NodeListScreen";
import { PreviewPlayer } from "../features/nodes/PreviewPlayer";
import { PrintPage } from "../features/nodes/PrintPage";
import { RelationshipGraph } from "../features/nodes/RelationshipGraph";
import { useNodes } from "../features/nodes/useNodes";
import { ApiError } from "../shared/api/client";
import { LanguageSwitcher } from "../shared/ui/LanguageSwitcher";

function StudioHome() {
  // Pro 게이트 판정용으로 목록을 한 번 조회 (STUDIO_PRO_REQUIRED → 게이트 화면)
  const { error } = useNodes();
  if (error instanceof ApiError && error.code === "STUDIO_PRO_REQUIRED") {
    return <ProGateScreen />;
  }
  return <NodeListScreen />;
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
          <Link to="/relations">{t("graph.title")}</Link>
          <LanguageSwitcher />
          <button type="button" onClick={() => logout()}>
            {t("common.logout")}
          </button>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<StudioHome />} />
        <Route path="/nodes/:nodeId" element={<NodeEditor />} />
        <Route path="/relations" element={<RelationshipGraph />} />
        <Route path="/print/:workId" element={<PrintPage />} />
        <Route path="/preview/:workId" element={<PreviewPlayer />} />
      </Routes>
    </>
  );
}
