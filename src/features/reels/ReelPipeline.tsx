// 쇼츠 만들기 — **세 걸음, 걸음마다 확인하고 다음을 누른다.**
//
// 한 번에 다 하면 결과에서 되짚어야 한다: 소리가 틀렸는지 영상이 틀렸는지, 아니면
// 올리다 끊겼는지. 걸음을 나누면 틀린 자리에서 멈춘다.
//
// 그리고 나눈 덕에 하나가 더 생긴다 — **작가가 본 그 파일이 그대로 올라간다.** 예전에는
// 「만들어 보기」로 굽고 발행에서 또 구웠고, 그 둘이 같은 파일이라고 믿을 근거는 어디에도
// 없었다. 이제 ③은 ②가 만든 것을 들고 간다.
//
// 앞 걸음을 다시 밟으면 뒤 걸음의 결과는 **버린다.** 새 소리로 만들지 않은 영상을
// 「이 소리가 든 영상」이라고 보여 주면 그건 거짓말이다.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../shared/api/client";
import { StudioNode } from "../nodes/useNodes";
import { VOICE_MAX_CHARS, canVoice } from "./mixReel";
import { Shot } from "./shots";
import {
  BuiltReel, PublishPhase, ReelDeps, ReelSound,
  browserReelDeps, useMakeSound, useMakeVideo, usePublishBuilt,
} from "./usePublishReel";

interface Made {
  reel: BuiltReel;
  url: string;
  took: number;
}

export function ReelPipeline({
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
  const [voice, setVoice] = useState(true);
  const [sound, setSound] = useState<ReelSound | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [phase, setPhase] = useState<PublishPhase | null>(null);

  const makeSound = useMakeSound();
  const makeVideo = useMakeVideo(deps);
  const publish = usePublishBuilt(setPhase);

  // 객체 URL은 스스로 사라지지 않는다 — 다시 만들거나 화면을 떠날 때 놓아 준다.
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);

  const voiceable = shots.filter(canVoice);
  const tooLong = shots.filter((s) => s.text.trim().length > VOICE_MAX_CHARS).length;
  const busy = makeSound.isPending || makeVideo.isPending || publish.isPending;

  /** 앞 걸음을 다시 밟았다 — 뒤 걸음은 무효다. */
  const dropVideo = () => setMade((prev) => {
    if (prev) URL.revokeObjectURL(prev.url);
    return null;
  });

  const runSound = () => {
    dropVideo();
    publish.reset();
    makeSound.mutate(
      { work, shots, byId, voice: voice && voiceable.length > 0 },
      { onSuccess: setSound },
    );
  };

  const runVideo = () => {
    if (!sound) return;
    publish.reset();
    const started = now();
    makeVideo.mutate(
      { work, shots, byId, voice, sound },
      {
        onSuccess: (reel) => {
          dropVideo();
          setMade({ reel, url: URL.createObjectURL(reel.blob), took: (now() - started) / 1000 });
        },
      },
    );
  };

  const publishFailure = () => {
    if (publish.error instanceof ApiError) {
      return t(`reels.publishError.${publish.error.code}`,
               { defaultValue: t("reels.publishFailed") });
    }
    return t("reels.publishFailed");
  };

  return (
    <section className="reel-pipeline">
      {/* ① 소리 ─────────────────────────────────────────────── */}
      <div className="reel-step">
        <h4>{t("reels.stepSound")}</h4>
        {voiceable.length > 0 && (
          <label className="reel-voice">
            <input
              type="checkbox"
              checked={voice}
              disabled={busy}
              onChange={(e) => { setVoice(e.target.checked); setSound(null); dropVideo(); }}
            />
            <span>{t("reels.voice")}</span>
          </label>
        )}
        {tooLong > 0 && <p>{t("reels.voiceTooLong", { count: tooLong, max: VOICE_MAX_CHARS })}</p>}

        <button type="button" disabled={busy || shots.length === 0} onClick={runSound}>
          {makeSound.isPending ? t("reels.publishPhase.voicing") : t("reels.makeSound")}
        </button>

        {makeSound.isError && <p role="alert">{t("reels.soundFailed")}</p>}
        {sound && (
          <p role="status">
            {sound.hasBgm || sound.voices > 0
              ? t("reels.soundReady", { bgm: sound.hasBgm ? 1 : 0, voices: sound.voices })
              : t("reels.soundNone")}
          </p>
        )}
      </div>

      {/* ② 영상 ─────────────────────────────────────────────── */}
      <div className="reel-step">
        <h4>{t("reels.stepVideo")}</h4>
        {!sound && <p>{t("reels.needSound")}</p>}

        <button type="button" disabled={busy || !sound} onClick={runVideo}>
          {makeVideo.isPending
            ? t("reels.publishPhase.encoding")
            : t(made ? "reels.remake" : "reels.make")}
        </button>

        {makeVideo.isError && (
          <p role="alert">
            {makeVideo.error instanceof Error && makeVideo.error.message === "AUDIO_UNUSABLE"
              ? t("reels.audioUnusable")
              : t("reels.makeFailed")}
          </p>
        )}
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
          </>
        )}
      </div>

      {/* ③ 보내기 ───────────────────────────────────────────── */}
      <div className="reel-step">
        <h4>{t("reels.stepSend")}</h4>
        {!made && <p>{t("reels.needVideo")}</p>}

        <button
          type="button"
          disabled={busy || !made}
          onClick={() => made && publish.mutate({ work, reel: made.reel })}
        >
          {publish.isPending && phase ? t(`reels.publishPhase.${phase}`) : t("reels.publish")}
        </button>

        {made && <p>{t("reels.sendsWhatYouSaw")}</p>}
        {publish.isError && <p role="alert">{publishFailure()}</p>}
        {publish.isSuccess && (
          <p role="status">{t("reels.publishDone", { publishNo: publish.data.publish_no })}</p>
        )}
      </div>
    </section>
  );
}
