import { Suspense, lazy } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";

import { LoginScreen } from "../features/auth/LoginScreen";
import { ProGateScreen } from "../features/auth/ProGateScreen";
import { logout, useAuth } from "../features/auth/useAuth";
import { societyConfigured } from "../features/harvest/society";
import { NodeListScreen } from "../features/nodes/NodeListScreen";
import { useNodes } from "../features/nodes/useNodes";
import { ApiError } from "../shared/api/client";
import { EditorStatusProvider, EditorStatusReadout } from "../shared/ui/EditorStatus";
import { LanguageSwitcher } from "../shared/ui/LanguageSwitcher";
import { ThemeSwitcher } from "../shared/ui/ThemeSwitcher";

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
const Model3DScreen = lazy(() =>
  import("../features/model3d/Model3DScreen").then((m) => ({ default: m.Model3DScreen })),
);
const WorkspaceScreen = lazy(() =>
  import("../features/works/WorkspaceScreen").then((m) => ({ default: m.WorkspaceScreen })),
);
const WorkScreen = lazy(() =>
  import("../features/works/WorkScreen").then((m) => ({ default: m.WorkScreen })),
);
const EpisodeScreen = lazy(() =>
  import("../features/works/EpisodeScreen").then((m) => ({ default: m.EpisodeScreen })),
);
const RelationshipGraph = lazy(() =>
  import("../features/nodes/RelationshipGraph").then((m) => ({ default: m.RelationshipGraph })),
);
const HarvestScreen = lazy(() =>
  import("../features/harvest/HarvestScreen").then((m) => ({ default: m.HarvestScreen })),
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


/**
 * 지금 어느 매체를 다루고 있는가. 앱바 탭과 화면이 **같은 이름**을 쓴다 —
 * 갈리면 탭은 자홍인데 화면은 보라가 된다.
 *
 * 이 값 하나가 `<main data-section>`에 실려 그 화면의 --accent를 덮는다.
 * 버튼·포커스 링·패널 머리선·트리 선택이 전부 그 매체의 색이 된다(index.css).
 */
function sectionOf(pathname: string): string | undefined {
  if (pathname.startsWith("/works")) return "works";
  if (pathname.startsWith("/books")) return "books";
  if (pathname.startsWith("/comics")) return "comics";
  if (pathname.startsWith("/reels")) return "reels";
  if (pathname.startsWith("/goods")) return "goods";
  if (pathname.startsWith("/community")) return "community";
  if (pathname.startsWith("/relations")) return "graph";
  if (pathname.startsWith("/boardgame")) return "boardgame";
  // 노드 편집·홈은 매체가 정해지지 않은 자리다 — 브랜드색을 그대로 쓴다.
  return undefined;
}

export default function App() {
  return <EditorStatusProvider><StudioApp /></EditorStatusProvider>;
}

function StudioApp() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const section = sectionOf(useLocation().pathname);

  // 로그인 판정 중에도 **창틀은 서 있어야 한다.** 전에는 여기서 <p> 하나만
  // 돌려줬는데, #root가 3행 그리드가 되면서 그 한 줄이 앱바 자리에 앉아
  // 도구가 아직 안 열린 것처럼 보였다. 골격은 첫 프레임부터 같다.
  if (loading) {
    return (
      <>
        <header className="app-header">
          <span>{t("app.title")}</span>
        </header>
        <main>
          <p className="centered-screen">{t("common.loading")}</p>
        </main>
        <StatusBar />
      </>
    );
  }
  if (!user) {
    return (
      <>
        <header className="app-header">
          <span>{t("app.title")}</span>
          <nav>
            <div className="app-bar-right">
              <ThemeSwitcher />
              <LanguageSwitcher />
            </div>
          </nav>
        </header>
        <main>
          <LoginScreen />
        </main>
        <StatusBar />
      </>
    );
  }
  return (
    <>
      <header className="app-header">
        <Link to="/">{t("app.title")}</Link>
        {/* 섹션 이동은 NavLink다 — 지금 어느 섹션에 있는지 앱바가 말해야 한다.
            Link는 aria-current를 달지 않아 활성 탭을 칠할 근거가 없다. */}
        <nav>
          {/* 순서는 저작 흐름이다: 설정(관계도) → 매체별 산출물 → 발행 후 관리.
              커뮤니티는 이미 낸 것을 돌보는 자리라 끝에 선다. */}
          {/* 세계에서 거두기는 원천의 출발점이라 맨 앞. society 주소가 없는 배포본에는 서지 않는다. */}
          {societyConfigured && <NavLink to="/harvest">{t("harvest.nav")}</NavLink>}
          <NavLink to="/works" data-section="works">{t("works.title")}</NavLink>
          <NavLink to="/relations" data-section="graph">{t("graph.title")}</NavLink>
          <NavLink to="/books" data-section="books">{t("books.title")}</NavLink>
          <NavLink to="/comics" data-section="comics">{t("comics.title")}</NavLink>
          <NavLink to="/reels" data-section="reels">{t("reels.title")}</NavLink>
          <NavLink to="/goods" data-section="goods">{t("goods.title")}</NavLink>
          <NavLink to="/boardgame" data-section="boardgame">{t("boardgame.title")}</NavLink>
          <NavLink to="/model3d">{t("model3d.title")}</NavLink>
          <NavLink to="/community" data-section="community">{t("community.title")}</NavLink>
          <div className="app-bar-right">
            <ThemeSwitcher />
            <LanguageSwitcher />
            <button type="button" onClick={() => logout()}>
              {t("common.logout")}
            </button>
          </div>
        </nav>
      </header>
      <main data-section={section}>
        <Suspense fallback={<p>{t("common.loading")}</p>}>
        <Routes>
          <Route path="/" element={<StudioHome />} />
          <Route path="/harvest" element={<HarvestScreen />} />
          <Route path="/works" element={<WorkspaceScreen />} />
          <Route path="/works/:workId" element={<WorkScreen />} />
          <Route path="/works/:workId/:episodeId" element={<EpisodeScreen />} />
          <Route path="/nodes/:nodeId" element={<NodeEditor />} />
          <Route path="/books" element={<BooksScreen />} />
          <Route path="/comics" element={<ComicsScreen />} />
          <Route path="/comics/:workId" element={<ComicsWorkScreen />} />
          <Route path="/reels" element={<ReelsScreen />} />
          <Route path="/reels/:workId" element={<ReelsWorkScreen />} />
          <Route path="/goods" element={<GoodsScreen />} />
          <Route path="/community" element={<CommunityScreen />} />
          <Route path="/model3d" element={<Model3DScreen />} />
          <Route path="/relations" element={<RelationshipGraph />} />
          <Route path="/boardgame" element={<BoardgameEditorScreen />} />
          <Route path="/print/:workId" element={<PrintPage />} />
          <Route path="/preview/:workId" element={<PreviewPlayer />} />
        </Routes>
        </Suspense>
      </main>
      <StatusBar />
    </>
  );
}

function StatusBar() {
  const { t } = useTranslation();
  return (
    <footer className="status-bar">
      <EditorStatusReadout />
      <span className="spacer" />
      <span>{t("app.title")}</span>
    </footer>
  );
}
