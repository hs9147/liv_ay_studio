import { Suspense, lazy } from "react";
import { useTranslation } from "react-i18next";
import { Link, Route, Routes } from "react-router-dom";

import { LoginScreen } from "../features/auth/LoginScreen";
import { ProGateScreen } from "../features/auth/ProGateScreen";
import { logout, useAuth } from "../features/auth/useAuth";
import { NodeListScreen } from "../features/nodes/NodeListScreen";
import { useNodes } from "../features/nodes/useNodes";
import { ApiError } from "../shared/api/client";
import { LanguageSwitcher } from "../shared/ui/LanguageSwitcher";

// 목록 화면 밖의 라우트는 무거운 라이브러리를 끌고 온다 — 에디터는 TipTap,
// 인쇄는 Paged.js. 첫 화면이 그것들을 기다릴 이유가 없어 라우트 단위로 나눈다.
const NodeEditor = lazy(() => import("../features/nodes/NodeEditor").then((m) => ({ default: m.NodeEditor })));
const PreviewPlayer = lazy(() => import("../features/nodes/PreviewPlayer").then((m) => ({ default: m.PreviewPlayer })));
const PrintPage = lazy(() => import("../features/nodes/PrintPage").then((m) => ({ default: m.PrintPage })));
const BooksScreen = lazy(() => import("../features/books/BooksScreen").then((m) => ({ default: m.BooksScreen })));
const ComicsScreen = lazy(() => import("../features/comics/ComicsScreen").then((m) => ({ default: m.ComicsScreen })));
const ComicsWorkScreen = lazy(() =>
  import("../features/comics/ComicsWorkScreen").then((m) => ({ default: m.ComicsWorkScreen })),
);
const ReelsScreen = lazy(() => import("../features/reels/ReelsScreen").then((m) => ({ default: m.ReelsScreen })));
const ReelsWorkScreen = lazy(() =>
  import("../features/reels/ReelsWorkScreen").then((m) => ({ default: m.ReelsWorkScreen })),
);
const GoodsScreen = lazy(() => import("../features/goods/GoodsScreen").then((m) => ({ default: m.GoodsScreen })));
const CommunityScreen = lazy(() =>
  import("../features/community/CommunityScreen").then((m) => ({ default: m.CommunityScreen })),
);
const RelationshipGraph = lazy(() =>
  import("../features/nodes/RelationshipGraph").then((m) => ({ default: m.RelationshipGraph })),
);
// 보드게임 에디터는 벤더된 계약 엔진(ajv 포함)을 통째로 끌고 온다 — 같은 이유로 분리.
const BoardgameEditorScreen = lazy(() =>
  import("../features/boardgame/BoardgameEditorScreen").then((m) => ({ default: m.BoardgameEditorScreen })),
);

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
          <Link to="/books">{t("books.title")}</Link>
          <Link to="/comics">{t("comics.title")}</Link>
          <Link to="/reels">{t("reels.title")}</Link>
          <Link to="/goods">{t("goods.title")}</Link>
          <Link to="/community">{t("community.title")}</Link>
          <Link to="/relations">{t("graph.title")}</Link>
          <Link to="/boardgame">{t("boardgame.title")}</Link>
          <LanguageSwitcher />
          <button type="button" onClick={() => logout()}>
            {t("common.logout")}
          </button>
        </nav>
      </header>
      <Suspense fallback={<p>{t("common.loading")}</p>}>
        <Routes>
          <Route path="/" element={<StudioHome />} />
          <Route path="/nodes/:nodeId" element={<NodeEditor />} />
          <Route path="/books" element={<BooksScreen />} />
          <Route path="/comics" element={<ComicsScreen />} />
          <Route path="/comics/:workId" element={<ComicsWorkScreen />} />
          <Route path="/reels" element={<ReelsScreen />} />
          <Route path="/reels/:workId" element={<ReelsWorkScreen />} />
          <Route path="/goods" element={<GoodsScreen />} />
          <Route path="/community" element={<CommunityScreen />} />
          <Route path="/relations" element={<RelationshipGraph />} />
          <Route path="/boardgame" element={<BoardgameEditorScreen />} />
          <Route path="/print/:workId" element={<PrintPage />} />
          <Route path="/preview/:workId" element={<PreviewPlayer />} />
        </Routes>
      </Suspense>
    </>
  );
}
