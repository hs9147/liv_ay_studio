// 작품 → 사건 → 씬. 만들러 가는 길.
//
// 그림도 영상도 씬에서 만들어진다(컷 편집·샷 편집이 씬 노드에 붙어 있다). 그런데
// 작품 화면은 여태 **결과만** 보여 줬다 — 이어 붙인 컷과 샷. 작가는 고칠 씬을 찾으려고
// 노드 목록으로 나가 이름으로 짚어야 했고, 그 목록은 작품도 사건도 모른다.
//
// 여기서 하는 일은 고르는 것뿐이다. 고르고 나면 씬 편집 화면으로 넘긴다 — 만드는 자리를
// 하나 더 만들지 않는다. 두 자리에서 만들 수 있게 되는 순간 어느 쪽이 정본인지가 흐려진다.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { SceneGroup, StudioNode, nodeLabel, sceneGroups } from "./useNodes";

interface Props {
  work: StudioNode;
  all: StudioNode[];
  /** 이 씬이 이미 몇 개를 갖고 있는가 — 웹툰이면 컷 수, 쇼츠면 샷 수. */
  countOf: (scene: StudioNode) => number;
  /** 그 수를 뭐라 부르는가 (`comics.cuts` · `reels.shots`). */
  countKey: string;
}

/** 집합을 가리키는 값. 사건 없는 집합도 하나뿐이라 빈 문자열로 족하다. */
const keyOf = (group: SceneGroup) => group.event?.node_id ?? "";

export function ScenePicker({ work, all, countOf, countKey }: Props) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string | null>(null);

  const groups = sceneGroups(work, all);
  // 집합이 하나뿐이면 고를 것이 없다 — 한 번 더 누르게 하지 않고 펼쳐 둔다.
  const openKey = picked ?? (groups.length === 1 ? keyOf(groups[0]) : null);
  const open = groups.find((g) => keyOf(g) === openKey);

  return (
    <section className="panel scene-picker">
      <h3>{t("scenePicker.title")}</h3>
      <p>{t("scenePicker.description")}</p>

      {groups.length === 0 && <p>{t("scenePicker.empty")}</p>}

      <div className="scene-picker-events">
        {groups.map((group) => (
          <button
            key={keyOf(group)}
            type="button"
            aria-pressed={keyOf(group) === openKey}
            onClick={() => setPicked(keyOf(group))}
          >
            <span>
              {group.event ? nodeLabel(group.event) || t("nodes.untitled") : t("scenePicker.noEvent")}
            </span>
            <span className="scene-picker-count">
              {t("scenePicker.sceneCount", { count: group.scenes.length })}
            </span>
          </button>
        ))}
      </div>

      {groups.length > 1 && !open && <p>{t("scenePicker.pickEvent")}</p>}

      {open && (open.scenes.length === 0 ? (
        // 사건은 있는데 씬이 없다 — 여기서 씬을 만들지는 않는다(씬은 작품 구성의 일이다).
        <p>{t("scenePicker.noScenes")}</p>
      ) : (
        <ul className="scene-picker-scenes">
          {open.scenes.map((scene) => (
            <li key={scene.node_id}>
              <Link to={`/nodes/${scene.node_id}`}>{nodeLabel(scene) || t("nodes.untitled")}</Link>
              <span className="scene-picker-count">{t(countKey, { count: countOf(scene) })}</span>
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}
