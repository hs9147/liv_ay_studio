// 한 작품의 샷을 순서대로 본다 — 9:16 프레임 + 시작 시각.
//
// 프레임은 컷 미리보기와 **같은 renderer**를 쓴다(CutFrame). 쇼츠 프레임을 따로
// 그리면 같은 배경·같은 인물이 두 화면에서 다르게 앉는다.
//
// 미리보기와 발행이 같이 있다. 영상은 **브라우저가 굽는다**(D-f 해소) — 워커(④)는
// 짓지 않는다(C9 유지). 카메라 워크와 소리(BGM·TTS 음성)까지 이 경로 안에 있다
// (D-l 유지 · D-m · D-n, 2026-08-30).
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { CutFrame } from "../comics/ComicsPreview";
import { ScenePicker } from "../nodes/ScenePicker";
import { StudioNode, nodeLabel, useNodes } from "../nodes/useNodes";
import { MakeReelButton } from "./MakeReelButton";
import { PublishReelButton } from "./PublishReelButton";
import { workShots } from "./ReelsScreen";
import { SHORTS_LIMIT_SECONDS, Shot, timeline } from "./shots";

/** 샷을 컷 모양으로 바꿔 같은 프레임 renderer에 넘긴다. 자막 한 줄이 곧 말풍선이다. */
function asCut(shot: Shot) {
  return {
    cut_id: shot.shot_id,
    background: shot.background,
    characters: shot.characters,
    bubbles: shot.text
      ? [{ speaker: shot.speaker, text: shot.text, kind: shot.speaker ? ("speech" as const) : ("narration" as const) }]
      : [],
  };
}

/** 이 씬이 이미 가진 샷 수. */
const shotCount = (scene: StudioNode) => ((scene.shots as Shot[] | undefined) ?? []).length;

export function ReelsWorkScreen() {
  const { t } = useTranslation();
  const { workId = "" } = useParams();
  const { data: all, isPending, isError } = useNodes();

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("reels.loadFailed")}</p>;

  const work = (all ?? []).find((n) => n.node_id === workId && n.type === "work");
  if (!work) return <p role="alert">{t("reels.workNotFound")}</p>;

  const shots = workShots(work, all ?? []);
  const byId = new Map((all ?? []).map((n) => [n.node_id, n]));
  const { entries, total } = timeline(shots);

  return (
    <section className="reels-work">
      <Link to="/reels">{t("reels.title")}</Link>
      <h2>{nodeLabel(work) || work.node_id}</h2>

      {/* 고르는 쪽이 위, 확인하는 쪽이 아래. */}
      <ScenePicker work={work} all={all ?? []} countOf={shotCount} countKey="reels.shots" />

      {shots.length === 0 ? (
        <p>{t("reels.noShots")}</p>
      ) : (
        <>
          <p className="reels-length">{t("reels.length", { seconds: total })}</p>
          {total > SHORTS_LIMIT_SECONDS && (
            <p role="status">{t("reels.overLimit", { limit: SHORTS_LIMIT_SECONDS })}</p>
          )}
          <p className="shots-estimate">{t("shots.estimateNotice")}</p>

          {/* 만들어 보고 → 보낸다. 확인하려고 발행할 이유가 없어졌다. */}
          <MakeReelButton work={work} shots={shots} byId={byId} />
          <PublishReelButton work={work} shots={shots} byId={byId} />

          {/* 길이 비율을 막대로 — 어느 샷이 화면을 오래 잡는지는 숫자보다 폭이 빠르다. */}
          <div className="reel-timeline">
            {entries.map(({ shot }) => (
              <span
                key={shot.shot_id}
                className="reel-timeline-slot"
                style={{ flexGrow: shot.seconds }}
                title={`${shot.seconds}s`}
              />
            ))}
          </div>

          <ol className="reel-shots">
            {entries.map(({ shot, start }) => (
              <li key={shot.shot_id}>
                <span className="reel-shot-meta">
                  {t("reels.at", { start })} · {t(`shots.cameraName.${shot.camera}`)} ·{" "}
                  {t("reels.seconds", { seconds: shot.seconds })}
                </span>
                <div className="reel-frame">
                  <CutFrame cut={asCut(shot)} byId={byId} />
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
