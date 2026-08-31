// 작업 공간 — 작품이 서는 자리.
//
// 여태 시작점은 노드 목록이었다. 거기서는 캐릭터도 씬도 작품도 같은 표에 줄로 서 있어서,
// **무엇을 만들고 있는지가 아니라 무엇을 갖고 있는지**가 먼저 보였다. 창작 도구의 첫
// 화면은 「지금 무슨 작품을 하고 있나」여야 한다.
//
// 작품과 회차는 둘 다 work 노드다(`episodesOf` 참조). 여기 서는 것은 부모가 없는 쪽이다.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { episodesOf, nodeLabel, seriesList, useCreateNode, useNodes } from "../nodes/useNodes";

export function WorkspaceScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: all, isPending, isError } = useNodes();
  const createNode = useCreateNode();
  const [title, setTitle] = useState("");

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("works.loadFailed")}</p>;

  const series = seriesList(all);

  const create = async () => {
    const name = title.trim();
    if (!name) return;
    const work = await createNode.mutateAsync({ type: "work", data: { title: name } });
    setTitle("");
    // 만들자마자 그 안으로 데려간다 — 만든 다음 할 일은 회차를 세우는 것이다.
    navigate(`/works/${work.node_id}`);
  };

  return (
    <section className="workspace">
      <h2>{t("works.title")}</h2>
      <p>{t("works.description")}</p>

      <div className="new-work">
        <label htmlFor="new-work-title">{t("works.newTitle")}</label>
        <input
          id="new-work-title"
          value={title}
          placeholder={t("works.newPlaceholder")}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") create(); }}
        />
        <button type="button" disabled={createNode.isPending || !title.trim()} onClick={create}>
          {t("works.create")}
        </button>
      </div>
      {createNode.isError && <p role="alert">{t("works.createFailed")}</p>}

      {series.length === 0 && <p>{t("works.none")}</p>}

      <ul className="work-cards">
        {series.map((work) => {
          const episodes = episodesOf(work, all ?? []);
          return (
            <li key={work.node_id}>
              <Link to={`/works/${work.node_id}`}>{nodeLabel(work) || t("nodes.untitled")}</Link>
              <span className="work-count">
                {/* 회차가 없는 작품도 작품이다 — 「아직 없다」고만 말한다. */}
                {episodes.length > 0
                  ? t("works.episodes", { count: episodes.length })
                  : t("works.noEpisodesYet")}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
