// 정의 → 룰북. 작가가 자기 게임을 **읽을 수 있는 형태로** 보는 자리다.
//
// JSON 패널은 무엇을 썼는지 보여주고, 구조 패널은 어떻게 고치는지 보여준다. 어느
// 쪽도 "이 게임이 어떤 게임인가"를 말해 주지는 않는다 — 규칙은 `moves`와
// `winConditions`에 흩어져 있고, 그걸 머리로 합쳐야 한다. 이 모듈이 그 합을 대신한다.
//
// **절 구성은 백엔드 Print & Play(`boardgame_pnp_service.py`)와 같다** — Actions,
// How the game ends, Scoring. 같은 정의에서 같은 것을 뽑으므로 화면과 인쇄물이
// 어긋나면 안 된다. 두 곳에 있는 이유는 언어가 다르기 때문이고(파이썬/TS), 한쪽을
// 고치면 다른 쪽도 봐야 한다. 하나로 합치는 것은 별도 항목이다.

import type { GameDefinition } from "../../contract/engine/index";

export interface RulebookLine {
  /** 목록 앞에 세우는 이름(수 id·조건 id). 없으면 줄 전체가 본문이다. */
  label?: string;
  text: string;
}

export interface RulebookSection {
  /** i18n 키의 끝부분 — `boardgame.rulebook.<key>` */
  key: "note" | "actions" | "ending" | "scoring";
  lines: RulebookLine[];
}

export interface Rulebook {
  title: string;
  /** "2인 · schema 1.0.0" 같은 한 줄. */
  subtitle: string;
  sections: RulebookSection[];
}

type Loose = Record<string, unknown>;

function localized(value: unknown, lang: string): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const map = value as Record<string, string>;
    return map[lang] ?? map.en ?? Object.values(map)[0] ?? "";
  }
  return "";
}

/** 정의가 스스로 말하는 것만 옮긴다. 여기서 규칙을 **해석하지 않는다** — 엔진이
 * 읽는 것과 다른 말을 하면 그 순간 룰북이 거짓말이 된다. */
export function rulebookOf(def: GameDefinition, lang: string): Rulebook {
  const d = def as unknown as Loose;
  const short = lang.split("-")[0];
  const meta = (d.metadata ?? {}) as Loose;

  const players = Array.isArray(d.players) ? d.players : [];
  const sections: RulebookSection[] = [];

  const note = localized(meta.note, short);
  if (note) sections.push({ key: "note", lines: [{ text: note }] });

  const moves = Array.isArray(d.moves) ? (d.moves as Loose[]) : [];
  if (moves.length) {
    sections.push({
      key: "actions",
      lines: moves.map((mv) => {
        const bits = [String(mv.rule ?? "")];
        if (mv.kind) bits.push(`(${String(mv.kind)})`);
        if (mv.cost && typeof mv.cost === "object") {
          const cost = Object.entries(mv.cost as Record<string, unknown>)
            .map(([k, v]) => `${k}×${String(v)}`)
            .join(", ");
          bits.push(`cost ${cost}`);
        }
        // 누가 쓸 수 있는 수인지는 규칙의 일부다 — 비대칭 게임에서 이게 빠지면
        // 모든 수가 모두에게 열린 것처럼 읽힌다.
        if (Array.isArray(mv.players)) bits.push(`[${(mv.players as string[]).join(", ")}]`);
        // 켜진 수식어 플래그. 규칙 이름은 수의 종류만 말하고, 그 수가 실제로 무엇을
        // 하는지는 여기에 있다 — hitReturn이 빠지면 루도가 그냥 걷기로 읽힌다.
        // 이름을 열거하지 않고 정의에서 읽는다: 계약이 필드를 늘려도 낡지 않는다.
        const shown = new Set(["id", "rule", "kind", "cost", "players", "params", "effects", "when"]);
        const flags = Object.entries(mv)
          .filter(([k, v]) => v === true && !shown.has(k))
          .map(([k]) => k);
        if (flags.length) bits.push(`· ${flags.join(" · ")}`);
        return { label: String(mv.id ?? ""), text: bits.filter(Boolean).join(" ") };
      }),
    });
  }

  const wins = Array.isArray(d.winConditions) ? (d.winConditions as Loose[]) : [];
  if (wins.length) {
    sections.push({
      key: "ending",
      lines: wins.map((wc) => {
        const params = (wc.params ?? {}) as Loose;
        const n = params.n !== undefined ? ` (n=${String(params.n)})` : "";
        const subject = wc.subject ? ` [${String(wc.subject)}]` : "";
        return { text: `${String(wc.primitive ?? "")}${n} → ${String(wc.outcome ?? "")}${subject}` };
      }),
    });
  }

  const objectives = Array.isArray(d.objectives) ? (d.objectives as Loose[]) : [];
  if (objectives.length) {
    sections.push({
      key: "scoring",
      lines: objectives.map((obj) => {
        const who = obj.player ? ` — ${String(obj.player)} only` : "";
        return {
          label: String(obj.id ?? ""),
          text: `${String(obj.primitive ?? "")} = ${String(obj.points ?? 0)}pt${who}`,
        };
      }),
    });
  }

  return {
    title: localized(meta.name, short) || String(d.id ?? ""),
    subtitle: `${players.length} · schema ${String(d.schemaVersion ?? "")}`,
    sections,
  };
}
