// Boardgame Definition editor (boardgame-runtime-final §3.2's second half): a
// draft pane whose lint IS the Loader's validation — schema, referential
// integrity and the capability gate, one addressed line per fault — and a
// preview pane that runs the draft through the vendored reference engine the
// moment it lints clean. Local-first: the draft lives in localStorage; project
// CRUD arrives with the studio-api boardgame endpoints, not before.

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useEditorStatus } from "../../shared/ui/EditorStatus";
import { CONTRACT_VERSION } from "../../contract/VERSION";
import type { GameDefinition } from "../../contract/engine/index";
import { api, ApiError } from "../../shared/api/client";
import { jsonLineIndex, lineOfPath, lineRange } from "./jsonLines";
import { AnalysisPanel } from "./AnalysisPanel";
import { ImportPanel } from "./ImportPanel";
import { PlayPanel } from "./PlayPanel";
import { UnityPreviewPanel } from "./UnityPreviewPanel";
import { RulebookPanel } from "./RulebookPanel";
import { StructurePanel } from "./StructurePanel";
import {
  downloadPrintAndPlay,
  useBoardgames,
  useCreateBoardgame,
  useDeleteBoardgame,
  usePublishBoardgame,
  useSetVisibility,
  useUpdateBoardgame,
  type Boardgame,
} from "./useBoardgames";
import { lintDefinition } from "./useDefinitionLint";

const DRAFT_KEY = "livay.boardgame.draft";

/** 벤더링된 예시 전부 — 손으로 적은 목록이 아니다.
 *
 * 넷만 골라 두었을 때는 나머지 47개가 저장소에 있는 채로 화면에 없었다. 그리고
 * 계약이 픽스처를 늘려도 여기가 따라가지 않으면 아무 데서도 실패하지 않는다.
 * `sync-contract.mjs`가 매니페스트에서 벤더링하고, 여기서는 그 결과를 통째로 읽는다.
 */
const EXAMPLE_MODULES = import.meta.glob<{ default: GameDefinition }>(
  "../../contract/examples/*.json",
  { eager: true },
);

interface Example {
  id: string;
  name: string;
  category: ExampleCategory;
  def: GameDefinition;
}

export const CATEGORIES = ["solo", "hidden", "cards", "economy", "board", "other"] as const;
type ExampleCategory = (typeof CATEGORIES)[number];

/** 카테고리는 **정의에서 나온다.** 손으로 적은 분류는 픽스처가 늘면 어긋나고,
 * 어긋나도 아무 데서도 실패하지 않는다.
 *
 * 한 게임이 여러 축에 걸치므로(카드를 쓰는 협력 게임처럼) 하나를 골라야 한다.
 * 순서는 **무엇을 찾을 때 그 게임을 떠올리는가**로 정했다: 혼자 하는 게임을 찾는
 * 사람에게는 그것이 카드 게임인지가 부차적이고, 은닉 정보를 찾는 사람에게는 그
 * 게임이 자원을 쓰는지가 부차적이다. */
export function categoryOf(def: GameDefinition): ExampleCategory {
  const d = def as unknown as Record<string, unknown>;
  const has = (...keys: string[]) => keys.some((k) => d[k] !== undefined);

  if (Array.isArray(d.players) && d.players.length === 1) return "solo";
  if (has("playerRoles", "kindVisibility", "handVisibility", "roleTeams")) return "hidden";
  if (has("cards", "playerDecks", "initialHandSize")) return "cards";
  if (has("resourceTypes", "supply", "market", "production")) return "economy";
  if (has("board")) return "board";
  return "other";
}

/** 파일 이름이 아니라 **정의가 스스로 말하는 이름**으로 고른다. 51개쯤 되면
 * `terraforming-mars-research-mini`보다 "테라포밍 마스 st. — 연구 (미니)"가 빠르다.
 * 이름이 없으면 id로 떨어진다. */
/** 첫 초안. 빈 편집기는 무엇을 써야 하는지 말해 주지 않으므로 가장 작은 게임으로 연다.
 * 벤더링 목록에서 찾는다 — 여기에 파일을 다시 import하면 목록이 두 곳이 된다. */
function defaultDraft(): GameDefinition {
  const entry =
    Object.entries(EXAMPLE_MODULES).find(([path]) => path.endsWith("/tic-tac-toe.json")) ??
    Object.entries(EXAMPLE_MODULES)[0];
  return entry[1].default;
}

/** 이름에서 게임군을 뽑는다: 부제(`—` 뒤)와 괄호를 떼면 남는 것이 게임 이름이다.
 *
 * "체스 (완전판)"·"체스 — 캐슬링 (미니)" → 둘 다 "체스".
 * "테라포밍 마스 st. 솔로 …"는 이름 자체가 다르므로 **다른 군이다** — 실제로 다른
 * 게임 모드라 그게 맞다.
 *
 * 슬러그로 자르지 않는 이유: `terraforming-mars-mini`와 `terraforming-mars-solo-mini`는
 * 접두사가 같아서 슬러그로는 한 군이 된다. 이름이 그 구분을 이미 갖고 있다. */
function familyOf(name: string): string {
  return name.split("—")[0].replace(/\([^)]*\)/g, "").trim();
}

/** 화면에 내놓는 예시. **같은 게임은 최종본 하나만 남긴다.**
 *
 * 51개를 전부 늘어놓으면 체스가 여섯 번, 테라포밍 마스가 네 번 나온다. 픽스처는
 * 각각 다른 규칙 셀을 검증하려고 쪼개 둔 것이지 서로 다른 게임이 아니다 — 고르는
 * 사람에게는 같은 이름이 반복될 뿐이다.
 *
 * 대표를 고르는 순서:
 * 1. **부제(`—`)가 없는 것.** 부제가 붙은 쪽은 한 규칙만 떼어 낸 변형이다
 *    ("체스 — 캐슬링 (미니)").
 * 2. 그중 **정의가 가장 큰 것.** 완전판이 축소형보다 크다("체스 (완전판)" 7.9KB vs
 *    "체스 (미니)" 급). 이름의 "(완전판)"에 기대지 않는 이유는 그게 언어마다 다른
 *    관용어라서다.
 * 3. 그래도 같으면 슬러그 순 — 결과가 실행마다 흔들리지 않게.
 *
 * 완벽한 규칙은 아니다. "아발론 st. (리더 제안 미니)"는 기본형에 단계를 더한 것이라
 * 더 크고, 그래서 기본형 대신 대표가 된다. **한 게임이 한 번만 나온다는 목적은
 * 그대로 달성되므로** 그 한 건 때문에 손으로 고른 표를 두지는 않는다. */
export function examplesFor(lang: string): Example[] {
  const short = lang.split("-")[0];
  const all = Object.entries(EXAMPLE_MODULES).map(([path, mod]) => {
    const id = path.slice(path.lastIndexOf("/") + 1, -".json".length);
    const names = (mod.default as { metadata?: { name?: Record<string, string> } }).metadata?.name;
    return {
      id,
      name: names?.[short] ?? names?.en ?? id,
      category: categoryOf(mod.default),
      def: mod.default,
    };
  });

  /** 큰 쪽이 더 완전하다 — 규칙이 많을수록 정의가 길다. */
  const weight = (x: Example) => JSON.stringify(x.def).length;
  /** 부제가 없으면 기본형이다. */
  const plain = (x: Example) => !x.name.includes("—");

  const best = new Map<string, Example>();
  for (const example of all) {
    const family = familyOf(example.name);
    const kept = best.get(family);
    if (kept === undefined || wins(example, kept)) best.set(family, example);
  }

  function wins(a: Example, b: Example): boolean {
    if (plain(a) !== plain(b)) return plain(a);
    if (weight(a) !== weight(b)) return weight(a) > weight(b);
    return a.id < b.id;
  }

  return [...best.values()].sort((a, b) => a.name.localeCompare(b.name, short));
}

/** 서버에 붙어 있는 편집 대상: 어느 프로젝트의, 어느 저장본 위에서 편집 중인가. */
interface Attached {
  gameId: string;
  name: string;
  baseUpdatedAt: string;
  definitionJson: string;
  version?: number;
}

function ProjectBar({
  attached,
  setAttached,
  text,
  setText,
  faults,
}: {
  attached: Attached | null;
  setAttached: (a: Attached | null) => void;
  text: string;
  setText: (t: string) => void;
  faults: number;
}) {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState("");
  const games = useBoardgames();
  const create = useCreateBoardgame();
  const update = useUpdateBoardgame();
  const remove = useDeleteBoardgame();
  const publish = usePublishBoardgame();
  const visibility = useSetVisibility();
  // 공개 상태는 목록이 들고 있다 — 편집 중인 정의와 무관한 작업 단위 속성이다.
  const attachedGame = games.data?.find((g) => g.game_id === attached?.gameId);
  const isPublic = attachedGame?.visibility === "public";

  const attach = (g: Boardgame) => setAttached({ gameId: g.game_id, name: g.name, baseUpdatedAt: g.updated_at, definitionJson: JSON.stringify(g.definition), version: g.published_version });
  const parsedOrNull = (): unknown | null => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };

  const save = () => {
    // 깨진 초안도 저장한다 — 단, JSON으로 파싱은 되어야 문서로 실어 보낼 수 있다.
    const definition = parsedOrNull();
    if (definition === null) return;
    if (attached) {
      update.mutate(
        { gameId: attached.gameId, base_updated_at: attached.baseUpdatedAt, name: name || attached.name, definition },
        { onSuccess: attach },
      );
    } else {
      create.mutate({ name: name || t("boardgame.project.untitled"), definition }, { onSuccess: attach });
    }
  };

  const open = async (gameId: string) => {
    const game = await api<Boardgame>(`/api/v1/studio/boardgames/${gameId}`);
    setText(JSON.stringify(game.definition, null, 2));
    setName(game.name);
    attach(game);
  };

  const error = create.error ?? update.error ?? remove.error;
  const saving = create.isPending || update.isPending;
  const dirty = !attached || JSON.stringify(parsedOrNull()) !== attached.definitionJson || (name || attached.name) !== attached.name;
  useEditorStatus(saving ? "saving" : error instanceof ApiError && error.code === "STUDIO_BOARDGAME_CONFLICT"
    ? "conflict" : error ? "error" : dirty ? "dirty" : "saved", attached?.version, faults);

  return (
    <section style={{ marginBottom: "0.8em" }}>
      <p style={{ display: "flex", gap: "0.4em", alignItems: "center", flexWrap: "wrap" }}>
        <strong>{t("boardgame.project.title")}</strong>
        <input
          aria-label={t("boardgame.project.name")}
          value={name}
          placeholder={attached?.name ?? t("boardgame.project.untitled")}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="button" disabled={saving || parsedOrNull() === null} onClick={save}>
          {t("boardgame.project.save")}
        </button>
        {attached && (
          <>
            <button type="button" disabled={publish.isPending} onClick={() => publish.mutate(attached.gameId)}>
              {t("boardgame.project.publish")}
            </button>
            <button
              type="button"
              disabled={visibility.isPending}
              onClick={() =>
                visibility.mutate({ gameId: attached.gameId, visibility: isPublic ? "private" : "public" })
              }
            >
              {t(isPublic ? "boardgame.project.makePrivate" : "boardgame.project.makePublic")}
            </button>
            <button
              type="button"
              onClick={() => void downloadPrintAndPlay(attached.gameId, name || attached.name, i18n.language)}
            >
              {t("boardgame.project.print")}
            </button>
            <button type="button" onClick={() => setAttached(null)}>
              {t("boardgame.project.detach")}
            </button>
            <button
              type="button"
              onClick={() => remove.mutate(attached.gameId, { onSuccess: () => setAttached(null) })}
            >
              {t("boardgame.project.delete")}
            </button>
          </>
        )}
      </p>
      {error instanceof ApiError && (
        <p role="alert">
          {error.code === "STUDIO_BOARDGAME_CONFLICT"
            ? t("boardgame.project.conflict")
            : t("boardgame.project.error", { code: error.code })}
        </p>
      )}
      {publish.data && <p role="status">{t("boardgame.project.published", { version: publish.data.version })}</p>}
      {publish.error instanceof ApiError && (
        <p role="alert">
          {publish.error.code === "STUDIO_BOARDGAME_INVALID"
            ? t("boardgame.project.publishInvalid")
            : t("boardgame.project.error", { code: publish.error.code })}
        </p>
      )}
      {visibility.error instanceof ApiError && (
        <p role="alert">
          {visibility.error.code === "STUDIO_BOARDGAME_NOT_PUBLISHED"
            ? t("boardgame.project.publicNeedsPublish")
            : t("boardgame.project.error", { code: visibility.error.code })}
        </p>
      )}
      {games.data && games.data.length > 0 && (
        <ul className="bg-projects">
          {games.data.map((g) => (
            <li key={g.game_id}>
              <button type="button" onClick={() => void open(g.game_id)}>
                {g.name}
              </button>{" "}
              <small>{new Date(g.updated_at).toLocaleString()}</small>{" "}
              {g.published_version ? (
                <small>{t("boardgame.project.publishedVersion", { version: g.published_version })}</small>
              ) : null}{" "}
              {g.visibility === "public" ? <small>{t("boardgame.project.public")}</small> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function BoardgameEditorScreen() {
  const { t, i18n } = useTranslation();
  // 언어가 바뀌면 이름도 바뀐다 — 목록을 다시 만든다.
  const examples = useMemo(() => examplesFor(i18n.language), [i18n.language]);
  const [text, setText] = useState<string>(() => {
    // 브라우저가 저장소를 막아 두면 읽기도 던진다(사생활 보호 모드, 사이트 데이터 차단).
    // 그때는 초안이 없는 것으로 보고 기본 정의로 시작한다 — 편집기는 떠야 한다.
    try {
      return localStorage.getItem(DRAFT_KEY) ?? JSON.stringify(defaultDraft(), null, 2);
    } catch {
      return JSON.stringify(defaultDraft(), null, 2);
    }
  });
  const [attached, setAttached] = useState<Attached | null>(null);
  const [tab, setTab] = useState<"json" | "structure" | "rulebook" | "import">("json");
  const editorRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // 타이핑마다 부른다. 서버가 받는 정의는 512KB까지인데 localStorage는 오리진당
    // 5MB 남짓이고, 넘기면 QuotaExceededError를 **던진다** — 잡지 않으면 그 예외가
    // useEffect에서 그대로 올라와 편집기가 통째로 죽는다. 초안 보관은 편의고,
    // 편집을 계속하는 쪽이 그보다 중요하다.
    try {
      localStorage.setItem(DRAFT_KEY, text);
    } catch {
      // 보관하지 못했다. 화면은 그대로 두고 넘어간다 — 서버 저장은 별개 경로다.
    }
  }, [text]);

  const lint = useMemo(() => lintDefinition(text), [text]);
  // Only faults address lines, so the index is built only when there are faults.
  const lineIndex = useMemo(() => (lint.kind === "invalid" ? jsonLineIndex(text) : null), [lint.kind, text]);

  // A line only exists in the text pane, so a jump from the form has to wait for the
  // textarea to exist — switching the tab and selecting in the same tick would move
  // nothing, because the element is not mounted yet.
  const [pendingLine, setPendingLine] = useState<number | null>(null);
  useEffect(() => {
    if (pendingLine === null || tab !== "json") return;
    const el = editorRef.current;
    if (!el) return;
    const [start, end] = lineRange(text, pendingLine);
    el.focus();
    el.setSelectionRange(start, end);
    setPendingLine(null);
  }, [pendingLine, tab, text]);

  const goToLine = (line: number) => {
    setTab("json");
    setPendingLine(line);
  };

  // 편집기는 목록이 아니라 **작업대**다. 제목·설명을 세로로 쌓으면 판이
  // 시작되기 전에 화면 위쪽 1/4을 안내문이 먹는다 — 도구 막대 한 줄로 접는다.
  return (
    <section className="bg-dock">
      <header className="bg-titlebar">
        <h2>{t("boardgame.title")}</h2>
        <small>{t("boardgame.contractVersion", { version: CONTRACT_VERSION })}</small>
        <span className="bg-desc">{t("boardgame.description")}</span>
      </header>
      <section className="bg-edit">
        <div className="bg-toolbar">
        <ProjectBar attached={attached} setAttached={setAttached} text={text} setText={setText}
          faults={lint.kind === "valid" ? 0 : lint.kind === "invalid" ? lint.issues.length : 1} />
        <span>
          <label>
            {t("boardgame.examples")}{" "}
            {/* 버튼 51개를 늘어놓으면 줄바꿈으로 화면을 먹는다. 고르는 자리는 하나면 된다. */}
            <select
              value=""
              onChange={(e) => {
                const picked = examples.find((x) => x.id === e.target.value);
                if (picked) setText(JSON.stringify(picked.def, null, 2));
              }}
            >
              <option value="">{t("boardgame.examplePick")}</option>
              {/* 51개를 한 줄로 늘어놓으면 찾는 것이 스크롤이 된다. 카테고리로 묶어
                  훑을 범위를 줄인다 — 비어 있는 카테고리는 그리지 않는다. */}
              {CATEGORIES.map((cat) => {
                const group = examples.filter((x) => x.category === cat);
                if (group.length === 0) return null;
                return (
                  <optgroup key={cat} label={t(`boardgame.category.${cat}`)}>
                    {group.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </label>
        </span>
        </div>
        {/* 탭 — 같은 문서로 들어가는 네 개의 문이다. 버튼 줄이 아니라 탭 띠로
            세워야 "지금 열려 있는 문"이 보인다. */}
        <div className="bg-tabs">
          {(["json", "structure", "rulebook", "import"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              onClick={() => setTab(k)}
            >
              {t(`boardgame.tab.${k}`)}
            </button>
          ))}
        </div>
        {/* One document, three ways in: the structure panel edits the same text, so a
            line jump from the lint list still lands where the author expects; the
            rulebook only reads it — 고치는 자리가 아니라 읽는 자리다. */}
        {tab === "import" ? (
          // 받은 초안을 편집기에 쓰고 JSON 탭으로 옮긴다 — 무엇이 들어왔는지
          // 바로 보이지 않으면 대조할 생각을 하지 않는다.
          <ImportPanel
            onDraft={(definition) => {
              setText(JSON.stringify(definition, null, 2));
              setTab("json");
            }}
          />
        ) : tab === "rulebook" ? (
          <RulebookPanel text={text} />
        ) : tab === "structure" ? (
          <StructurePanel text={text} setText={setText} />
        ) : (
          <textarea
            ref={editorRef}
            aria-label={t("boardgame.title")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            style={{ width: "100%", height: "28em", fontFamily: "monospace", fontSize: "0.85em" }}
          />
        )}
      </section>
      {/* 오른쪽은 **판정과 시연**이다. 편집과 나란히 서야 고친 결과가 곧바로
          보인다 — 아래로 내려가면 스크롤이 곧 대조 비용이 된다. */}
      <section className="bg-inspect">
        {lint.kind === "parse-error" && (
          <p role="alert">
            {t("boardgame.lint.parseError")}: <code>{lint.message}</code>
          </p>
        )}
        {lint.kind === "invalid" && (
          <>
            <p role="alert">{t("boardgame.lint.issues", { count: lint.issues.length })}</p>
            <ul className="bg-lint">
              {lint.issues.map((issue) => {
                const line = issue.path !== null && lineIndex ? lineOfPath(lineIndex, issue.path) : null;
                return (
                  <li key={issue.text}>
                    {line !== null && (
                      <button
                        type="button"
                        title={t("boardgame.lint.goToLine", { line })}
                        onClick={() => goToLine(line)}
                      >
                        {t("boardgame.lint.line", { line })}
                      </button>
                    )}{" "}
                    <code>{issue.text}</code>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {lint.kind === "valid" && (
          <>
            <p>{t("boardgame.lint.ok")}</p>
            {/* key는 정의가 바뀔 때 두 패널을 새로 세우려고 붙인다(플레이 상태를
                옛 판에 남기지 않는다). 형제끼리 같으면 안 되므로 접두어를 붙인다 —
                같은 key를 나눠 쓰면 React가 둘 중 하나를 빠뜨릴 수 있다. */}
            <AnalysisPanel key={`analysis:${text}`} def={lint.def} />
            <PlayPanel key={`play:${text}`} def={lint.def} />
            <UnityPreviewPanel key={`unity:${text}`} def={lint.def} />
          </>
        )}
      </section>
    </section>
  );
}
