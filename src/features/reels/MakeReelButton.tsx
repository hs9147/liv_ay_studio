// 영상 만들어 보기 — **굽기만 하고, 그 자리에서 튼다.**
//
// 여태 작가가 결과를 보려면 발행해야 했다. 확인 한 번에 회차가 하나 늘고, 공개 전환은
// universe에서 따로 해야 했으니 «보기»의 값이 너무 비쌌다.
//
// 굽기가 실시간이던 동안은 그게 감수할 만했다 — 60초를 보려고 60초를 태우는 기능을
// 따로 둘 이유가 없었으니까. 프레임을 직접 넣는 길이 열리면서 값이 달라졌다.
//
// **발행과 같은 함수로 굽는다**(`buildReel`). 굽는 자리가 둘이면 미리 본 것과 올라간
// 것이 달라질 수 있고, 그건 이 저장소가 계속 없애 온 종류의 어긋남이다.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { StudioNode } from "../nodes/useNodes";
import { canVoice } from "./mixReel";
import { Shot } from "./shots";
import { BuiltReel, PublishPhase, ReelDeps, browserReelDeps, useBuildReel } from "./usePublishReel";

export function MakeReelButton({
  work,
  shots,
  byId,
  deps = browserReelDeps,
  now = () => Date.now(),
}: {
  work: StudioNode;
  shots: Shot[];
  byId: Map<string, StudioNode>;
  deps?: ReelDeps;
  /** 얼마나 걸렸는지를 재는 시계. 시험이 바꾼다. */
  now?: () => number;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<PublishPhase | null>(null);
  const [made, setMade] = useState<{ reel: BuiltReel; url: string; took: number } | null>(null);
  const build = useBuildReel(deps, setPhase);

  // 객체 URL은 스스로 사라지지 않는다 — 다시 만들거나 화면을 떠날 때 놓아 준다.
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);

  const run = () => {
    const started = now();
    build.mutate(
      { work, shots, byId, voice: shots.some(canVoice) },
      {
        onSuccess: (reel) => {
          setMade((prev) => {
            if (prev) URL.revokeObjectURL(prev.url);
            return { reel, url: URL.createObjectURL(reel.blob), took: (now() - started) / 1000 };
          });
        },
      },
    );
  };

  return (
    <section className="make-reel">
      <button type="button" disabled={build.isPending || shots.length === 0} onClick={run}>
        {build.isPending && phase
          ? t(`reels.publishPhase.${phase}`)
          : t(made ? "reels.remake" : "reels.make")}
      </button>

      {build.isError && <p role="alert">{t("reels.makeFailed")}</p>}

      {made && (
        <>
          {/* 무엇으로 얼마 만에 구웠는지를 남긴다 — 실기 확인이 볼 자리다(D-o). */}
          <p role="status">
            {t("reels.madeIn", {
              took: made.took.toFixed(1),
              duration: made.reel.durationSeconds,
              type: made.reel.contentType,
              mb: (made.reel.blob.size / 1024 / 1024).toFixed(1),
            })}
          </p>
          <video className="made-reel" src={made.url} controls playsInline />
          <p>{t("reels.makeThenPublish")}</p>
        </>
      )}
    </section>
  );
}
