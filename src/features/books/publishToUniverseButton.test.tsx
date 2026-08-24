// universe로 보내기 — 성공했을 때 "그런데 공개는 안 됐다"를 실제로 말하는가.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { ApiError, api } from "../../shared/api/client";
import i18n from "../../i18n";
import { StudioNode } from "../nodes/useNodes";
import { PublishToUniverseButton } from "./PublishToUniverseButton";

const WORK = { node_id: "nd_w1", type: "work", owner_uid: "u", version: 1, order: 0,
              updated_at: "t", title: "달빛 아래" } as StudioNode;

function renderButton() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PublishToUniverseButton work={WORK} />
    </QueryClientProvider>,
  );
}

describe("universe로 보내기", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("성공하면 회차와 함께 공개는 따로 켜야 한다고 말한다", async () => {
    // 여기서 "됐다"로 끝내면 작가는 눌렀는데 왜 안 보이는지 의아해한다.
    vi.mocked(api).mockResolvedValue({ content_id: "book_1", publish_no: 2, source_version_no: 3 });
    renderButton();

    fireEvent.click(screen.getByRole("button", { name: i18n.t("books.publish") }));

    await waitFor(() =>
      expect(screen.getByText(i18n.t("books.publishDone", { publishNo: 2 }))).toBeInTheDocument());
  });

  it("올바른 엔드포인트로 보낸다", async () => {
    vi.mocked(api).mockResolvedValue({ content_id: "book_1", publish_no: 1, source_version_no: 1 });
    renderButton();

    fireEvent.click(screen.getByRole("button", { name: i18n.t("books.publish") }));

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/v1/studio/nodes/nd_w1/publish/ebook",
        expect.objectContaining({ method: "POST" }),
      ));
  });

  it("제목·씬 검증 실패는 다른 문구로 말한다", async () => {
    vi.mocked(api).mockRejectedValue(new ApiError("STUDIO_PUBLISH_VALIDATION", 400));
    renderButton();

    fireEvent.click(screen.getByRole("button", { name: i18n.t("books.publish") }));

    await waitFor(() =>
      expect(screen.getByText(i18n.t("books.publishValidationFailed"))).toBeInTheDocument());
    expect(screen.queryByText(i18n.t("books.publishFailed"))).not.toBeInTheDocument();
  });

  it("그 밖의 실패는 일반 문구로 말한다", async () => {
    vi.mocked(api).mockRejectedValue(new Error("network"));
    renderButton();

    fireEvent.click(screen.getByRole("button", { name: i18n.t("books.publish") }));

    await waitFor(() =>
      expect(screen.getByText(i18n.t("books.publishFailed"))).toBeInTheDocument());
  });
});
