// 한 작품 — 회차가 서는 자리.
//
// 회차를 만드는 일은 두 걸음이다: work 노드를 세우고, 작품의 refs에 그것을 잇는다.
// 두 걸음이 다 끝나야 회차이므로 **잇는 데 실패하면 만든 노드가 미아가 된다.** 그래서
// 실패를 삼키지 않고 말한다 — 미아는 노드 목록에 남아 있으니 되찾을 수는 있다.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import {
  episodesOf, nodeLabel, refIds, useCreateNode, useNodes, useSaveNode, workScenes,
} from "../nodes/useNodes";

export function WorkScreen() {
  const { t } = useTranslation();
  const { workId = "" } = useParams();
  const { data: all, isPending, isError } = useNodes();
  const createNode = useCreateNode();
  const saveNode = useSaveNode();
  const [title, setTitle] = useState("");
  const [failed, setFailed] = useState(false);

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("works.loadFailed")}</p>;

  const work = (all ?? []).find((n) => n.node_id === workId && n.type === "work");
  if (!work) return <p role="alert">{t("works.notFound")}</p>;

  const episodes = episodesOf(work, all ?? []);

  const addEpisode = async () => {
    const name = title.trim() || t("works.episodeDefault", { no: episodes.length + 1 });
    setFailed(false);
    try {
      const episode = await createNode.mutateAsync({
        type: "work",
        // 매체는 작품이 정한다 — 회차마다 다른 매체로 나가는 시리즈는 없다.
        data: { title: name, ...(typeof work.kind === "string" ? { kind: work.kind } : {}) },
        order: episodes.length,
      });
      await saveNode.mutateAsync({
        nodeId: work.node_id,
        baseUpdatedAt: work.updated_at,
        data: { refs: [...refIds(work).map((node_id) => ({ node_id })), { node_id: episode.node_id }] },
      });
      setTitle("");
    } catch {
      setFailed(true);
    }
  };

  /** 회차를 뺀다 — **지우는 것이 아니다.** refs에서만 내리고 노드는 남는다.
   *  (부모가 참조하는 동안 서버는 삭제를 막는다. 빼야 지울 수 있다.) */
  const removeEpisode = async (episodeId: string) => {
    if (!window.confirm(t("works.removeConfirm"))) return;
    setFailed(false);
    try {
      await saveNode.mutateAsync({
        nodeId: work.node_id,
        baseUpdatedAt: work.updated_at,
        data: {
          refs: refIds(work).filter((id) => id !== episodeId).map((node_id) => ({ node_id })),
        },
      });
    } catch {
      setFailed(true);
    }
  };

  const busy = createNode.isPending || saveNode.isPending;

  return (
    <section className="work-screen">
      <Link to="/works">{t("works.title")}</Link>
      <h2>{nodeLabel(work) || t("nodes.untitled")}</h2>
      <p>{t("works.episodeDescription")}</p>

      <div className="new-episode">
        <label htmlFor="new-episode-title">{t("works.newEpisode")}</label>
        <input
          id="new-episode-title"
          value={title}
          placeholder={t("works.episodeDefault", { no: episodes.length + 1 })}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") addEpisode(); }}
        />
        <button type="button" disabled={busy} onClick={addEpisode}>
          {t("works.addEpisode")}
        </button>
      </div>
      {failed && <p role="alert">{t("works.addEpisodeFailed")}</p>}

      {episodes.length === 0 && <p>{t("works.noEpisodes")}</p>}

      <ol className="episode-list">
        {episodes.map((episode, i) => (
          <li key={episode.node_id}>
            <Link to={`/works/${work.node_id}/${episode.node_id}`}>
              {t("works.episodeNo", { no: i + 1 })} · {nodeLabel(episode) || t("nodes.untitled")}
            </Link>
            <span className="work-count">
              {(() => {
                const scenes = workScenes(episode, all ?? []).length;
                return scenes > 0 ? t("works.scenes", { count: scenes }) : t("works.noScenes");
              })()}
            </span>
            <button type="button" disabled={busy} onClick={() => removeEpisode(episode.node_id)}>
              {t("works.removeEpisode")}
            </button>
          </li>
        ))}
      </ol>

      {/* 작품 자신도 노드다 — 제목·시놉시스·발행 설정은 노드 편집기에서 고친다. */}
      <Link to={`/nodes/${work.node_id}`}>{t("works.editWork")}</Link>
    </section>
  );
}
