// 샷 편집 — 씬 노드에, 컷 편집 바로 아래. 입력이 컷이므로 그 옆이 자리다.
//
// 인물 배치는 여기서 안 고친다. 컷에서 한 배치를 그대로 쓰고, 바꾸려면 컷을 고쳐
// 다시 뽑는다 — 같은 배치를 두 곳에서 고칠 수 있게 만들면 어느 쪽이 진짜인지
// 알 수 없게 된다.
import { useTranslation } from "react-i18next";

import { Cut } from "../comics/cuts";
import { StudioNode, nodeLabel } from "../nodes/useNodes";
import { CAMERAS, Shot, draftShots, estimateSeconds, nextShotId, timeline } from "./shots";

interface Props {
  cuts: Cut[];
  value: Shot[];
  characters: StudioNode[];
  assets: StudioNode[];
  onChange: (shots: Shot[]) => void;
}

export function ShotEditor({ cuts, value, characters, assets, onChange }: Props) {
  const { t } = useTranslation();
  const shots = value ?? [];
  const backgrounds = assets.filter((a) => a.kind === "background");
  const named = characters.map((c) => ({ node_id: c.node_id, name: nodeLabel(c) }));
  const { total } = timeline(shots);

  const patch = (i: number, next: Shot) => onChange(shots.map((s, idx) => (idx === i ? next : s)));
  const move = (i: number, delta: number) => {
    const j = i + delta;
    if (j < 0 || j >= shots.length) return;
    const next = [...shots];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const runDraft = () => {
    if (shots.length > 0 && !window.confirm(t("shots.draftConfirm", { count: shots.length }))) return;
    onChange(draftShots(cuts));
  };

  return (
    <section className="panel shots">
      <h3>{t("shots.title")}</h3>
      <p>{t("shots.description")}</p>
      {/* 추정치를 확정처럼 두면 60초에 맞춘 구성이 렌더에서 어긋난다. */}
      <p className="shots-estimate">{t("shots.estimateNotice")}</p>

      <div className="shot-actions">
        <button type="button" onClick={runDraft} disabled={cuts.length === 0}>
          {t("shots.draft")}
        </button>
        {cuts.length === 0 && <span className="shots-hint">{t("shots.needCuts")}</span>}
        <button
          type="button"
          onClick={() =>
            onChange([...shots, {
              shot_id: nextShotId(shots), cut_id: null, background: null, characters: [],
              camera: "still", seconds: estimateSeconds(""), speaker: null, text: "",
            }])
          }
        >
          {t("shots.add")}
        </button>
        {shots.length > 0 && <span className="shots-total">{t("shots.total", { seconds: total })}</span>}
      </div>

      {shots.length === 0 && <p>{t("shots.none")}</p>}

      <ol className="shot-list">
        {shots.map((shot, i) => (
          <li key={shot.shot_id} className="shot">
            <header>
              <strong>{t("shots.label", { index: i + 1 })}</strong>
              {/* 어느 컷에서 나왔는지. 직접 만든 샷은 출처가 없다. */}
              {shot.cut_id && <small>{shot.cut_id}</small>}
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0}>
                {t("shots.moveUp")}
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === shots.length - 1}>
                {t("shots.moveDown")}
              </button>
              <button type="button" onClick={() => onChange(shots.filter((_, idx) => idx !== i))}>
                {t("shots.remove")}
              </button>
            </header>

            <label>
              <span>{t("shots.camera")}</span>
              <select
                value={shot.camera}
                onChange={(e) => patch(i, { ...shot, camera: e.target.value as Shot["camera"] })}
              >
                {CAMERAS.map((c) => (
                  <option key={c} value={c}>{t(`shots.cameraName.${c}`)}</option>
                ))}
              </select>
            </label>

            <label>
              <span>{t("shots.seconds")}</span>
              <input
                type="number"
                min={0.5}
                step={0.1}
                value={shot.seconds}
                onChange={(e) => patch(i, { ...shot, seconds: Number(e.target.value) })}
              />
            </label>

            <label>
              <span>{t("shots.speaker")}</span>
              <select
                value={shot.speaker ?? ""}
                onChange={(e) => patch(i, { ...shot, speaker: e.target.value || null })}
              >
                <option value="">{t("shots.narration")}</option>
                {named.map((n) => (
                  <option key={n.node_id} value={n.node_id}>{n.name || n.node_id}</option>
                ))}
              </select>
            </label>

            <label>
              <span>{t("shots.text")}</span>
              <textarea
                rows={2}
                value={shot.text}
                onChange={(e) => patch(i, { ...shot, text: e.target.value })}
              />
            </label>

            <label className="field field-asset">
              <span>{t("shots.background")}</span>
              <select
                value={shot.background ?? ""}
                onChange={(e) => patch(i, { ...shot, background: e.target.value || null })}
              >
                <option value="">{t("cuts.noBackground")}</option>
                {backgrounds.map((a) => (
                  <option key={a.node_id} value={a.node_id}>
                    {`${t("assets.kind.background")} · ${a.node_id.slice(-6)}`}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ol>
    </section>
  );
}
