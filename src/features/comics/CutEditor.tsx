// 컷 편집 — 씬 노드에 붙는다. 컷은 씬 본문에서 나오므로 본문 옆이 그 자리다.
//
// 초벌은 한 번 누르면 **기존 컷을 덮는다.** 고쳐 놓은 것을 날리는 동작이라 물어본다.
// (되돌리기는 노드 버전 복원으로 가능하지만, 되돌릴 수 있다는 것과 물어보지 않아도
// 된다는 것은 다르다 — VersionPanel과 같은 판단.)
import { useTranslation } from "react-i18next";

import { StudioNode, nodeLabel } from "../nodes/useNodes";
import { Cut, CutBubble, draftCuts, nextCutId } from "./cuts";

interface Props {
  text: string;
  value: Cut[];
  characters: StudioNode[];
  assets: StudioNode[];
  onChange: (cuts: Cut[]) => void;
}

const EMPTY_BUBBLE: CutBubble = { speaker: null, text: "", kind: "speech" };
/** 화자 고르개에서 "대사이긴 한데 누구인지 미정" 자리. node_id와 겹치지 않는 값. */
const UNKNOWN_SPEAKER = "?";

export function CutEditor({ text, value, characters, assets, onChange }: Props) {
  const { t } = useTranslation();
  const cuts = value ?? [];
  const backgrounds = assets.filter((a) => a.kind === "background");
  const named = characters.map((c) => ({ node_id: c.node_id, name: nodeLabel(c) }));

  const patch = (i: number, next: Cut) => onChange(cuts.map((c, idx) => (idx === i ? next : c)));
  const move = (i: number, delta: number) => {
    const j = i + delta;
    if (j < 0 || j >= cuts.length) return;
    const next = [...cuts];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const runDraft = () => {
    if (cuts.length > 0 && !window.confirm(t("cuts.draftConfirm", { count: cuts.length }))) return;
    onChange(draftCuts(text, named));
  };

  return (
    <section className="panel cuts">
      <h3>{t("cuts.title")}</h3>
      <p>{t("cuts.description")}</p>

      <div className="cut-actions">
        <button type="button" onClick={runDraft} disabled={!text.trim()}>
          {t("cuts.draft")}
        </button>
        {/* 본문이 없으면 끊을 것이 없다. 눌러도 빈 결과가 나오므로 아예 막는다. */}
        {!text.trim() && <span className="cuts-hint">{t("cuts.needBody")}</span>}
        <button
          type="button"
          onClick={() =>
            onChange([...cuts, { cut_id: nextCutId(cuts), background: null, characters: [], bubbles: [] }])
          }
        >
          {t("cuts.add")}
        </button>
      </div>

      {cuts.length === 0 && <p>{t("cuts.none")}</p>}

      <ol className="cut-list">
        {cuts.map((cut, i) => (
          <li key={cut.cut_id} className="cut">
            <header>
              <strong>{t("cuts.label", { index: i + 1 })}</strong>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0}>
                {t("cuts.moveUp")}
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === cuts.length - 1}>
                {t("cuts.moveDown")}
              </button>
              <button type="button" onClick={() => onChange(cuts.filter((_, idx) => idx !== i))}>
                {t("cuts.remove")}
              </button>
            </header>

            <label className="field field-asset">
              <span>{t("cuts.background")}</span>
              <select
                value={cut.background ?? ""}
                onChange={(e) => patch(i, { ...cut, background: e.target.value || null })}
              >
                <option value="">{t("cuts.noBackground")}</option>
                {backgrounds.map((a) => (
                  <option key={a.node_id} value={a.node_id}>
                    {`${t("assets.kind.background")} · ${a.node_id.slice(-6)}`}
                  </option>
                ))}
              </select>
            </label>

            <div className="cut-characters">
              <h4>{t("cuts.characters")}</h4>
              {cut.characters.length === 0 && <p>{t("cuts.noCharacters")}</p>}
              {cut.characters.map((placed, ci) => (
                <div key={placed.node_id} className="cut-character">
                  <span>{named.find((n) => n.node_id === placed.node_id)?.name || placed.node_id}</span>
                  <label>
                    <span>{t("cuts.position")}</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={placed.x}
                      onChange={(e) =>
                        patch(i, {
                          ...cut,
                          characters: cut.characters.map((p, idx) =>
                            idx === ci ? { ...p, x: Number(e.target.value) } : p,
                          ),
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      patch(i, { ...cut, characters: cut.characters.filter((_, idx) => idx !== ci) })
                    }
                  >
                    {t("cuts.removeCharacter")}
                  </button>
                </div>
              ))}
              <label>
                <span>{t("cuts.addCharacter")}</span>
                <select
                  value=""
                  onChange={(e) => {
                    const id = e.target.value;
                    if (!id || cut.characters.some((p) => p.node_id === id)) return;
                    patch(i, { ...cut, characters: [...cut.characters, { node_id: id, x: 0.5 }] });
                  }}
                >
                  <option value="">{t("cuts.pickCharacter")}</option>
                  {named
                    .filter((n) => !cut.characters.some((p) => p.node_id === n.node_id))
                    .map((n) => (
                      <option key={n.node_id} value={n.node_id}>{n.name || n.node_id}</option>
                    ))}
                </select>
              </label>
            </div>

            <div className="cut-bubbles">
              <h4>{t("cuts.bubbles")}</h4>
              {cut.bubbles.map((bubble, bi) => {
                const setBubble = (next: CutBubble) =>
                  patch(i, { ...cut, bubbles: cut.bubbles.map((b, idx) => (idx === bi ? next : b)) });
                return (
                  <div key={bi} className="cut-bubble">
                    {/* 세 갈래다: 지문 / 화자 미정 대사 / 그 인물의 대사.
                        따옴표만 있던 대사를 "지문"으로 접으면 미리보기에서 말풍선이
                        사라진다 — 초벌이 아는 것(대사이긴 하다)을 잃지 않게 나눠 둔다. */}
                    <select
                      aria-label={t("cuts.speaker")}
                      value={bubble.kind === "narration" ? "" : bubble.speaker ?? UNKNOWN_SPEAKER}
                      onChange={(e) => {
                        const v = e.target.value;
                        setBubble({
                          ...bubble,
                          kind: v === "" ? "narration" : "speech",
                          speaker: v === "" || v === UNKNOWN_SPEAKER ? null : v,
                        });
                      }}
                    >
                      <option value="">{t("cuts.narration")}</option>
                      <option value={UNKNOWN_SPEAKER}>{t("cuts.unknownSpeaker")}</option>
                      {named.map((n) => (
                        <option key={n.node_id} value={n.node_id}>{n.name || n.node_id}</option>
                      ))}
                    </select>
                    <textarea
                      aria-label={t("cuts.bubbleText")}
                      rows={2}
                      value={bubble.text}
                      onChange={(e) => setBubble({ ...bubble, text: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        patch(i, { ...cut, bubbles: cut.bubbles.filter((_, idx) => idx !== bi) })
                      }
                    >
                      {t("cuts.removeBubble")}
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => patch(i, { ...cut, bubbles: [...cut.bubbles, { ...EMPTY_BUBBLE }] })}
              >
                {t("cuts.addBubble")}
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
