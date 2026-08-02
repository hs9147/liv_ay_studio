// Boardgame Definition editor (boardgame-runtime-final §3.2's second half): a
// draft pane whose lint IS the Loader's validation — schema, referential
// integrity and the capability gate, one addressed line per fault — and a
// preview pane that runs the draft through the vendored reference engine the
// moment it lints clean. Local-first: the draft lives in localStorage; project
// CRUD arrives with the studio-api boardgame endpoints, not before.

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { CONTRACT_VERSION } from "../../contract/VERSION";
import checkers from "../../contract/examples/checkers.json";
import chess from "../../contract/examples/chess.json";
import janggi from "../../contract/examples/janggi.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import { PlayPanel } from "./PlayPanel";
import { lintDefinition } from "./useDefinitionLint";

const DRAFT_KEY = "livay.boardgame.draft";
const EXAMPLES: Record<string, unknown> = {
  "tic-tac-toe": ticTacToe,
  chess,
  janggi,
  checkers,
};

export function BoardgameEditorScreen() {
  const { t } = useTranslation();
  const [text, setText] = useState<string>(() => {
    return localStorage.getItem(DRAFT_KEY) ?? JSON.stringify(ticTacToe, null, 2);
  });
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, text);
  }, [text]);

  const lint = useMemo(() => lintDefinition(text), [text]);

  return (
    <main style={{ display: "flex", gap: "1em", alignItems: "flex-start", padding: "1em" }}>
      <section style={{ flex: 1, minWidth: 0 }}>
        <h2>{t("boardgame.title")}</h2>
        <p>
          {t("boardgame.description")} <small>{t("boardgame.contractVersion", { version: CONTRACT_VERSION })}</small>
        </p>
        <p>
          {t("boardgame.examples")}
          {Object.entries(EXAMPLES).map(([id, def]) => (
            <button key={id} type="button" style={{ marginLeft: "0.4em" }} onClick={() => setText(JSON.stringify(def, null, 2))}>
              {id}
            </button>
          ))}
        </p>
        <textarea
          aria-label={t("boardgame.title")}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          style={{ width: "100%", height: "28em", fontFamily: "monospace", fontSize: "0.85em" }}
        />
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
              {lint.issues.map((issue) => (
                <li key={issue}>
                  <code>{issue}</code>
                </li>
              ))}
            </ul>
          </>
        )}
        {lint.kind === "valid" && (
          <>
            <p>{t("boardgame.lint.ok")}</p>
            <PlayPanel key={text} def={lint.def} />
          </>
        )}
      </section>
    </main>
  );
}
