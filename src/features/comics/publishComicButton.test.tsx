// 발행 버튼 — 누를 수 있는 때, 진행을 말하는 방식, 실패를 말하는 방식.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { ApiError, api } from "../../shared/api/client";
import i18n from "../../i18n";
import { StudioNode } from "../nodes/useNodes";
import { Cut } from "./cuts";
import { PublishComicButton } from "./PublishComicButton";
import { RenderDeps } from "./renderPage";

const WORK: StudioNode = {
  node_id: "nd_w", type: "work", owner_uid: "u", version: 1, order: 0,
  updated_at: "", title: "달빛",
};
const CUTS: Cut[] = [{ cut_id: "cut_1", background: null, characters: [], bubbles: [] }];

const deps: RenderDeps = {
  createCanvas: () => ({
    getContext: () => ({
      save: () => {}, restore: () => {}, beginPath: () => {}, rect: () => {},
      clip: () => {}, fillRect: () => {}, drawImage: () => {}, fillText: () => {},
      measureText: (s: string) => ({ width: s.length * 10 }),
      fillStyle: "", font: "", textAlign: "start",
    }),
    toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["0123456789"])),
  }) as unknown as HTMLCanvasElement,
  loadImage: vi.fn(async () => undefined),
};

function renderButton(cuts = CUTS) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PublishComicButton work={WORK} cuts={cuts} layout="webtoon" byId={new Map()} deps={deps} />
    </QueryClientProvider>,
  );
}

const grant = {
  session: "sess1", content_type: "image/webp", expires_in_seconds: 900,
  items: [{ page_no: 1, path: "p1", url: "https://signed/p1", bytes: 10 }],
};

describe("웹툰 발행 버튼", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200 }) as Response));
  });

  it("컷이 없으면 누를 수 없다", () => {
    renderButton([]);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("보내고 나면 공개는 universe에서 켜라고 말한다", async () => {
    // 이 말을 안 하면 "눌렀는데 왜 안 보이지"가 된다.
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/") ? grant
        : { content_id: "comic_1", publish_no: 2, page_count: 1 });
    renderButton();
    fireEvent.click(screen.getByRole("button"));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("2회차");
    expect(status.textContent).toContain("universe");
  });

  it("서버가 말한 까닭을 그대로 옮긴다", async () => {
    vi.mocked(api).mockImplementation(async (path: string) => {
      if (path.includes("/uploads/")) return grant;
      throw new ApiError("UNIVERSE_UPLOAD_MISSING", 400);
    });
    renderButton();
    fireEvent.click(screen.getByRole("button"));

    expect(await screen.findByRole("alert"))
      .toHaveTextContent(i18n.t("comics.publishError.UNIVERSE_UPLOAD_MISSING"));
  });

  it("모르는 까닭이면 일반 문구로 물러선다", async () => {
    // 코드를 그대로 화면에 뿌리면 작가가 읽을 수 없다.
    vi.mocked(api).mockImplementation(async (path: string) => {
      if (path.includes("/uploads/")) return grant;
      throw new ApiError("SOMETHING_NEW", 500);
    });
    renderButton();
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(i18n.t("comics.publishFailed")));
  });
});
