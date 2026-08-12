// E2E smoke for the editor's whole journey against a fake server that speaks the
// backend service's exact CRUD semantics — including the stale-base 409. What the
// backend tests prove about the service and the screen tests prove about wiring,
// this proves end to end in one sitting: draft → save → edit → save-on-base →
// detach → reopen (text round-trips) → concurrent save elsewhere → conflict →
// reopen → save heals.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api, ApiError } from "../../shared/api/client";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import i18n from "../../i18n";
import { BoardgameEditorScreen } from "./BoardgameEditorScreen";

interface StoredGame {
  game_id: string;
  owner_uid: string;
  name: string;
  definition: unknown;
  created_at: string;
  updated_at: string;
  published_version?: number;
  visibility?: "private" | "public";
}

/** In-memory studio_boardgames with the service's conflict rule. */
function fakeServer() {
  const games = new Map<string, StoredGame>();
  const versions = new Map<string, number>();
  const packages = new Map<string, unknown>();
  let clock = 0;
  const tick = () => `t${++clock}`;
  const summary = (game: StoredGame) => {
    const { definition, ...rest } = game;
    void definition;
    return rest;
  };

  vi.mocked(api).mockImplementation((path: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(init.body as string) : {};
    const id = path.split("/").pop()!;
    if (init?.method === "POST" && path.endsWith("/publish")) {
      const gameId = path.split("/").slice(-2)[0];
      const game = games.get(gameId)!;
      const version = (versions.get(gameId) ?? 0) + 1;
      versions.set(gameId, version);
      // 발행은 그 시점의 정의를 복사해 굳힌다 — 이후 초안이 움직여도 이건 그대로다.
      packages.set(`${gameId}:${version}`, JSON.parse(JSON.stringify(game.definition)));
      games.set(gameId, { ...game, published_version: version });
      return Promise.resolve({
        game_id: gameId,
        version,
        name: game.name,
        contract_version: "1.1.0",
        published_at: tick(),
      });
    }
    if (init?.method === "POST") {
      const now = tick();
      const game: StoredGame = {
        game_id: `bg_${clock}`,
        owner_uid: "u",
        name: body.name,
        definition: body.definition,
        created_at: now,
        updated_at: now,
      };
      games.set(game.game_id, game);
      return Promise.resolve(game);
    }
    if (init?.method === "PUT" && path.endsWith("/visibility")) {
      const gameId = path.split("/").slice(-2)[0];
      const game = games.get(gameId)!;
      if (!game.published_version) {
        return Promise.reject(new ApiError("STUDIO_BOARDGAME_NOT_PUBLISHED", 409, {}, undefined));
      }
      games.set(gameId, { ...game, visibility: body.visibility });
      return Promise.resolve({ game_id: gameId, visibility: body.visibility });
    }
    if (init?.method === "PUT") {
      const game = games.get(id)!;
      if (game.updated_at !== body.base_updated_at) {
        return Promise.reject(new ApiError("STUDIO_BOARDGAME_CONFLICT", 409, {}, undefined));
      }
      const next = {
        ...game,
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.definition !== undefined ? { definition: body.definition } : {}),
        updated_at: tick(),
      };
      games.set(id, next);
      return Promise.resolve(next);
    }
    if (init?.method === "DELETE") {
      games.delete(id);
      return Promise.resolve(undefined);
    }
    if (games.has(id)) return Promise.resolve(games.get(id));
    return Promise.resolve([...games.values()].map(summary));
  });
  return { games, packages };
}

const editor = () => screen.getByLabelText<HTMLTextAreaElement>(i18n.t("boardgame.title"));
const save = () => fireEvent.click(screen.getByText(i18n.t("boardgame.project.save")));
const attached = () => screen.getByText(i18n.t("boardgame.project.detach"));

describe("editor flow smoke — draft to project and back, conflict included", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
  });

  it("survives the full journey", async () => {
    const { games, packages } = fakeServer();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <BoardgameEditorScreen />
      </QueryClientProvider>,
    );

    // 1. Save the default draft: create, and the editor attaches to the project.
    save();
    await waitFor(() => expect(attached()).toBeInTheDocument());
    expect(games.size).toBe(1);
    const gameId = [...games.keys()][0];

    // 2. Edit and save again: an update on the base we edited on top of.
    const marked = { ...(ticTacToe as object), id: "ttt-marked" };
    fireEvent.change(editor(), { target: { value: JSON.stringify(marked) } });
    save();
    await waitFor(() => expect(games.get(gameId)!.updated_at).toBe("t2"));
    expect((games.get(gameId)!.definition as { id: string }).id).toBe("ttt-marked");

    // 3. Detach, blank the pane, reopen from the list: the text round-trips.
    fireEvent.click(attached());
    fireEvent.change(editor(), { target: { value: "{}" } });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("boardgame.project.untitled") }));
    await waitFor(() => expect(editor().value).toContain("ttt-marked"));

    // 4. Another tab saves first; our save must refuse, not overwrite.
    games.set(gameId, { ...games.get(gameId)!, updated_at: "t9" });
    save();
    await waitFor(() => expect(screen.getByText(i18n.t("boardgame.project.conflict"))).toBeInTheDocument());
    expect(games.get(gameId)!.updated_at).toBe("t9");

    // 5. Reopen picks up the newer base; saving heals.
    fireEvent.click(screen.getByRole("button", { name: i18n.t("boardgame.project.untitled") }));
    await waitFor(() => expect(editor().value).toContain("ttt-marked"));
    save();
    await waitFor(() => expect(games.get(gameId)!.updated_at).not.toBe("t9"));
    expect(screen.queryByText(i18n.t("boardgame.project.conflict"))).not.toBeInTheDocument();

    // 6. 발행: 런타임이 받는 것은 초안이 아니라 이 버전이다.
    const publish = () => fireEvent.click(screen.getByText(i18n.t("boardgame.project.publish")));
    publish();
    await waitFor(() =>
      expect(screen.getByText(i18n.t("boardgame.project.published", { version: 1 }))).toBeInTheDocument(),
    );

    // 7. 초안을 고치고 저장한 뒤 다시 발행하면 버전이 하나 올라가고, v1은 그대로 남는다.
    fireEvent.change(editor(), { target: { value: JSON.stringify({ ...(ticTacToe as object), id: "ttt-v2" }) } });
    save();
    await waitFor(() => expect((games.get(gameId)!.definition as { id: string }).id).toBe("ttt-v2"));
    publish();
    await waitFor(() =>
      expect(screen.getByText(i18n.t("boardgame.project.published", { version: 2 }))).toBeInTheDocument(),
    );
    expect((packages.get(`${gameId}:1`) as { id: string }).id).toBe("ttt-marked");
    expect((packages.get(`${gameId}:2`) as { id: string }).id).toBe("ttt-v2");

    // 8. 목록은 무엇이 발행돼 있는지 보여준다 — 내일 다시 열었을 때 알 방법이 이것뿐이다.
    await waitFor(() =>
      expect(screen.getByText(i18n.t("boardgame.project.publishedVersion", { version: 2 }))).toBeInTheDocument(),
    );
    // 두 번 발행했어도 여전히 비공개다 — 발행은 내보내는 일이 아니다.
    expect(games.get(gameId)!.visibility).toBeUndefined();
    expect(screen.queryByText(i18n.t("boardgame.project.public"))).not.toBeInTheDocument();

    // 9. 공개 전환은 별도 동작이고, 되돌릴 수 있다.
    fireEvent.click(screen.getByText(i18n.t("boardgame.project.makePublic")));
    await waitFor(() => expect(games.get(gameId)!.visibility).toBe("public"));
    await waitFor(() =>
      expect(screen.getByText(i18n.t("boardgame.project.public"))).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText(i18n.t("boardgame.project.makePrivate")));
    await waitFor(() => expect(games.get(gameId)!.visibility).toBe("private"));
    await waitFor(() =>
      expect(screen.queryByText(i18n.t("boardgame.project.public"))).not.toBeInTheDocument(),
    );
  });
});
