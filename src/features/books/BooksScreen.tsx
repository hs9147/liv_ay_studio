// 전자책 — 작품별 EPUB·PDF 내보내기 (universe books 섹션의 Phase 1 산출물).
//
// 기능은 작품 편집 화면 안에 있었다. 여기 목록을 두는 이유는 **전자책이 작품 편집의
// 곁가지가 아니라 채널 하나**이기 때문이다 — 작가가 "무엇을 책으로 낼 수 있나"를
// 물을 자리가 없으면 그 채널은 있어도 없는 것이다.
//
// 내보내기 구현은 `ExportButton` 하나를 쓴다. 여기서 다시 조립하면 판번호·챕터 순서가
// 두 자리에서 갈린다.
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { ExportButton } from "../nodes/ExportButton";
import { StudioNode, nodeLabel, useNodes } from "../nodes/useNodes";

/** 씬이 없는 작품은 책이 되지 않는다 — 챕터가 씬에서 나온다. */
export function sceneCount(work: StudioNode, all: StudioNode[]): number {
  const refs = (work.refs as { node_id: string }[] | undefined) ?? [];
  const byId = new Map(all.map((n) => [n.node_id, n]));
  return refs.filter((r) => byId.get(r.node_id)?.type === "scene").length;
}

export function BooksScreen() {
  const { t } = useTranslation();
  const { data: works, isPending, isError } = useNodes("work");
  const { data: all } = useNodes();

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("books.loadFailed")}</p>;

  return (
    <main className="books-screen">
      <h2>{t("books.title")}</h2>
      <p>{t("books.description")}</p>

      {works && works.length === 0 && <p>{t("books.none")}</p>}

      <ul>
        {(works ?? []).map((work) => {
          const scenes = sceneCount(work, all ?? []);
          return (
            <li key={work.node_id}>
              <Link to={`/nodes/${work.node_id}`}>{nodeLabel(work) || work.node_id}</Link>
              <span className="books-scenes">{t("books.scenes", { count: scenes })}</span>
              {/* 씬이 없으면 빈 책이 나온다. 만들 수 있는 척하지 않는다. */}
              {scenes === 0 ? (
                <span className="books-empty">{t("books.noScenes")}</span>
              ) : (
                <ExportButton work={work} />
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
