// 발행물 현황 — 조용히 잘못돼 있던 것들이 실제로 화면에 뜨는가.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { Publication } from "../nodes/useNodes";
import { CommunityScreen, needsAttention, sortPublications } from "./CommunityScreen";

function pub(over: Partial<Publication> = {}): Publication {
  return {
    work_node_id: "nd_w1", work_title: "달빛 아래", content_id: "cnt_1", publish_no: 2,
    missing: false, is_deleted: false, title: "달빛 아래",
    is_registered: true, is_published: true, is_adult: false,
    copyright_hold: false, copyright_note: "",
    avg_rating: 4.2, rating_count: 11, play_count: 340,
    ...over,
  };
}

function renderScreen(rows: Publication[]) {
  vi.mocked(api).mockResolvedValue(rows);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CommunityScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("발행물 현황", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("저작권 보류를 사유와 함께 띄운다", async () => {
    // 지금까지는 발행을 눌러 봐야 알 수 있었고, 사유는 어디에도 안 나왔다.
    renderScreen([pub({ copyright_hold: true, copyright_note: "3장 삽화 출처 확인 필요",
                        is_published: false })]);

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert").textContent).toContain("3장 삽화 출처 확인 필요");
  });

  it("사유가 없으면 없다고 말한다 — 빈 자리로 두지 않는다", async () => {
    renderScreen([pub({ copyright_hold: true, copyright_note: "" })]);
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(i18n.t("community.noNote")));
  });

  it("앱에서 지워진 발행물과 사라진 문서를 나눠 말한다", async () => {
    renderScreen([
      pub({ content_id: "cnt_1", is_deleted: true }),
      pub({ content_id: "cnt_2", missing: true }),
    ]);

    await waitFor(() => expect(screen.getByText(i18n.t("community.deleted"))).toBeInTheDocument());
    expect(screen.getByText(i18n.t("community.missing"))).toBeInTheDocument();
  });

  it("문서가 없으면 반응 수치를 그리지 않는다 — 물어볼 대상이 없다", async () => {
    renderScreen([pub({ missing: true, rating_count: 0, play_count: 0 })]);
    await waitFor(() => expect(screen.getByText(i18n.t("community.missing"))).toBeInTheDocument());
    expect(screen.queryByText(/플레이/)).not.toBeInTheDocument();
  });

  it("등록과 공개를 구분해 말한다 — 발행 ≠ 공개(결정 28)", async () => {
    renderScreen([pub({ is_registered: true, is_published: false })]);
    await waitFor(() =>
      expect(screen.getByText(i18n.t("community.registered"))).toBeInTheDocument());
  });

  it("반응 수치를 보여준다", async () => {
    renderScreen([pub()]);
    await waitFor(() => expect(screen.getByText(/평가 11명/)).toBeInTheDocument());
    expect(screen.getByText(/플레이 340회/)).toBeInTheDocument();
  });

  it("평가가 0명이면 평균을 그리지 않는다", async () => {
    // avg_rating 0.0을 "평균 0점"으로 그리면 새 작품이 최악점으로 보인다.
    renderScreen([pub({ rating_count: 0, avg_rating: 0 })]);
    await waitFor(() => expect(screen.getByText(/평가 0명/)).toBeInTheDocument());
    expect(screen.queryByText(/평균/)).not.toBeInTheDocument();
  });

  it("발행한 것이 없으면 그렇다고 말한다", async () => {
    renderScreen([]);
    await waitFor(() => expect(screen.getByText(i18n.t("community.none"))).toBeInTheDocument());
  });
});

describe("정렬", () => {
  it("손봐야 하는 것이 위로 온다", () => {
    const fine = pub({ content_id: "ok" });
    const held = pub({ content_id: "hold", copyright_hold: true });
    const gone = pub({ content_id: "gone", missing: true });

    expect(sortPublications([fine, held, gone]).map((p) => p.content_id))
      .toEqual(["hold", "gone", "ok"]);
  });

  it("무엇이 손봐야 하는 것인가", () => {
    expect(needsAttention(pub())).toBe(false);
    expect(needsAttention(pub({ copyright_hold: true }))).toBe(true);
    expect(needsAttention(pub({ is_deleted: true }))).toBe(true);
    expect(needsAttention(pub({ missing: true }))).toBe(true);
  });
});
