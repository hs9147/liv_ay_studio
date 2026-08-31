// 쇼츠를 universe로 보낸다. 웹툰 버튼과 같은 규칙이고, 굽는 데 **실제 시간이 든다**는
// 것만 다르다 — 샷 길이를 다 합친 만큼 녹화하므로 60초짜리는 60초가 걸린다.
// 그래서 진행을 말하는 것이 여기서는 더 중요하다.
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../shared/api/client";
import { StudioNode } from "../nodes/useNodes";
import { EncodeDeps } from "./encodeReel";
import { WebCodecsDeps } from "./encodeWebCodecs";
import { MixDeps, OfflineMixDeps, VOICE_MAX_CHARS, canVoice } from "./mixReel";
import { Shot } from "./shots";
import {
  PublishPhase, browserEncodeDeps, browserMixDeps, browserOfflineMixDeps,
  browserWebCodecsDeps, usePublishReel,
} from "./usePublishReel";

export function PublishReelButton({
  work,
  shots,
  byId,
  deps = browserEncodeDeps,
  mixDeps = browserMixDeps,
  webCodecsDeps = browserWebCodecsDeps,
  offlineMixDeps = browserOfflineMixDeps,
}: {
  work: StudioNode;
  shots: Shot[];
  byId: Map<string, StudioNode>;
  deps?: EncodeDeps;
  mixDeps?: MixDeps;
  webCodecsDeps?: WebCodecsDeps;
  offlineMixDeps?: OfflineMixDeps;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<PublishPhase | null>(null);
  // 음성은 과금하지 않는다(발행에 AI 영상 호출이 없다). 그래도 고르개는 남긴다 —
  // 자막만으로 내보내는 것도 작가가 고를 수 있는 모양이다.
  const [voice, setVoice] = useState(true);
  const publish = usePublishReel(deps, setPhase, mixDeps, webCodecsDeps, offlineMixDeps);

  const voiceable = shots.filter(canVoice);
  const tooLong = shots.filter((s) => s.text.trim().length > VOICE_MAX_CHARS).length;

  const failure = () => {
    if (publish.error instanceof ApiError) {
      return t(`reels.publishError.${publish.error.code}`,
               { defaultValue: t("reels.publishFailed") });
    }
    // 브라우저가 아무 형식도 못 굽는 경우 — 서버까지 가 보지도 못한다.
    if (publish.error instanceof Error && publish.error.message === "UNSUPPORTED") {
      return t("reels.publishUnsupported");
    }
    // 탭이 숨어 녹화를 끊은 경우. 실패라고만 하면 작가는 원인을 못 찾는다.
    if (publish.error instanceof Error && publish.error.message === "HIDDEN") {
      return t("reels.publishHidden");
    }
    return t("reels.publishFailed");
  };

  return (
    <span className="publish-reel">
      <button
        type="button"
        disabled={publish.isPending || shots.length === 0}
        onClick={() => publish.mutate({ work, shots, byId, voice: voice && voiceable.length > 0 })}
      >
        {publish.isPending && phase ? t(`reels.publishPhase.${phase}`) : t("reels.publish")}
      </button>

      {voiceable.length > 0 && (
        <label className="reel-voice">
          <input
            type="checkbox"
            checked={voice}
            disabled={publish.isPending}
            onChange={(e) => setVoice(e.target.checked)}
          />
          <span>{t("reels.voice")}</span>
        </label>
      )}
      {tooLong > 0 && <p>{t("reels.voiceTooLong", { count: tooLong, max: VOICE_MAX_CHARS })}</p>}

      {publish.isPending && phase === "encoding" && (
        // 녹화는 실시간이다 — 얼마나 기다릴지 미리 말해 준다.
        <p role="status">
          {t("reels.encodingTakes", {
            seconds: Math.round(shots.reduce((sum, s) => sum + s.seconds, 0)),
          })}
        </p>
      )}
      {publish.isSuccess && (
        <p role="status">{t("reels.publishDone", { publishNo: publish.data.publish_no })}</p>
      )}
      {publish.isError && <p role="alert">{failure()}</p>}
    </span>
  );
}
