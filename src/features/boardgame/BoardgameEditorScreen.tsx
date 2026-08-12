// Boardgame Definition editor (boardgame-runtime-final §3.2's second half): a
// draft pane whose lint IS the Loader's validation — schema, referential
// integrity and the capability gate, one addressed line per fault — and a
// preview pane that runs the draft through the vendored reference engine the
// moment it lints clean. Local-first: the draft lives in localStorage; project
// CRUD arrives with the studio-api boardgame endpoints, not before.

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { CONTRACT_VERSION } from "../../contract/VERSION";
import checkers from "../../contract/examples/checkers.json";
import chess from "../../contract/examples/chess.json";
import janggi from "../../contract/examples/janggi.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import { api, ApiError } from "../../shared/api/client";
import { jsonLineIndex, lineOfPath, lineRange } from "./jsonLines";
import { AnalysisPanel } from "./AnalysisPanel";
import { PlayPanel } from "./PlayPanel";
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
const EXAMPLES: Record<string, unknown> = {
  "tic-tac-toe": ticTacToe,
  chess,
  janggi,
  checkers,
};

/** 서버에 붙어 있는 편집 대상: 어느 프로젝트의, 어느 저장본 위에서 편집 중인가. */
interface Attached {
  gameId: string;
  name: string;
  baseUpdatedAt: string;
}

function ProjectBar({
  attached,
  setAttached,
  text,
  setText,
}: {
  attached: Attached | null;
  setAttached: (a: Attached | null) => void;
  text: string;
  setText: (t: string) => void;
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

  const attach = (g: Boardgame) => setAttached({ gameId: g.game_id, name: g.name, baseUpdatedAt: g.updated_at });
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
  const { t } = useTranslation();
  const [text, setText] = useState<string>(() => {
    return localStorage.getItem(DRAFT_KEY) ?? JSON.stringify(ticTacToe, null, 2);
  });
  const [attached, setAttached] = useState<Attached | null>(null);
  const [tab, setTab] = useState<"json" | "structure">("json");
  const editorRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, text);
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

  return (
    <main style={{ display: "flex", gap: "1em", alignItems: "flex-start", padding: "1em" }}>
      <section style={{ flex: 1, minWidth: 0 }}>
        <h2>{t("boardgame.title")}</h2>
        <p>
          {t("boardgame.description")} <small>{t("boardgame.contractVersion", { version: CONTRACT_VERSION })}</small>
        </p>
        <ProjectBar attached={attached} setAttached={setAttached} text={text} setText={setText} />
        <p>
          {t("boardgame.examples")}
          {Object.entries(EXAMPLES).map(([id, def]) => (
            <button key={id} type="button" style={{ marginLeft: "0.4em" }} onClick={() => setText(JSON.stringify(def, null, 2))}>
              {id}
            </button>
          ))}
        </p>
        <p style={{ display: "flex", gap: "0.4em" }}>
          {(["json", "structure"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              style={{ fontWeight: tab === k ? "bold" : "normal" }}
              onClick={() => setTab(k)}
            >
              {t(`boardgame.tab.${k}`)}
            </button>
          ))}
        </p>
        {/* One document, two ways in: the structure panel edits the same text, so a
            line jump from the lint list still lands where the author expects. */}
        {tab === "structure" ? (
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
      <section style={{ flex: 1, minWidth: 0 }}>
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
            <AnalysisPanel key={text} def={lint.def} />
            <PlayPanel key={text} def={lint.def} />
          </>
        )}
      </section>
    </main>
  );
}
