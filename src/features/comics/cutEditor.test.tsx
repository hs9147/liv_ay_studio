// 컷 편집 — 초벌이 무엇을 덮고, 화자 고르개가 무엇을 구분하며,
// 구역 그림을 만들었을 때 무엇이 바뀌는가.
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
import { CutEditor } from "./CutEditor";
import { Cut } from "./cuts";

const RINA = {
  node_id: "nd_c1", type: "character", owner_uid: "u", version: 1, order: 0,
  updated_at: "2026-08-20T00:00:00Z", static: { name: "리나" },
} as StudioNode;
const BACKGROUND = {
  node_id: "nd_a1", type: "asset", owner_uid: "u", version: 1, order: 0,
  updated_at: "2026-08-20T00:00:00Z", kind: "background", gcs_url: "https://x/bg.png",
} as StudioNode;

function renderEditor(cuts: Cut[], text = "리나: 늦었어.") {
  const onChange = vi.fn();
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CutEditor
        text={text}
        value={cuts}
        characters={[RINA]}
        assets={[BACKGROUND]}
        onChange={onChange}
      />
    </QueryClientProvider>,
  );
  return onChange;
}

const CUT: Cut = {
  cut_id: "cut_1", background: null,
  characters: [{ node_id: "nd_c1", x: 0.5 }],
  bubbles: [{ speaker: "nd_c1", text: "늦었어.", kind: "speech" }],
};

describe("컷 편집", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("본문이 없으면 초벌 버튼을 막는다", () => {
    renderEditor([], "   ");
    expect(screen.getByRole("button", { name: i18n.t("cuts.draft") })).toBeDisabled();
    expect(screen.getByText(i18n.t("cuts.needBody"))).toBeInTheDocument();
  });

  it("컷이 없으면 묻지 않고 초벌을 만든다", async () => {
    const onChange = renderEditor([]);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("cuts.draft") }));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        bubbles: [{ speaker: "nd_c1", text: "늦었어.", kind: "speech" }],
      }),
    ]);
  });

  it("이미 컷이 있으면 덮기 전에 묻는다 — 아니라고 하면 그대로 둔다", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const onChange = renderEditor([CUT]);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("cuts.draft") }));

    expect(confirm).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();     // 고쳐 둔 컷이 살아남는다
  });

  it("화자를 지문으로 바꾸면 종류까지 바뀐다", async () => {
    // 화자만 지우고 kind를 speech로 두면 미리보기가 지문을 말풍선으로 그린다.
    const onChange = renderEditor([CUT]);
    fireEvent.change(screen.getByLabelText(i18n.t("cuts.speaker")), { target: { value: "" } });
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        bubbles: [{ speaker: null, text: "늦었어.", kind: "narration" }],
      }),
    ]);
  });

  it("화자 미정 대사는 지문과 다른 자리다", async () => {
    const onChange = renderEditor([CUT]);
    fireEvent.change(screen.getByLabelText(i18n.t("cuts.speaker")), { target: { value: "?" } });
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        bubbles: [{ speaker: null, text: "늦었어.", kind: "speech" }],
      }),
    ]);
  });

  it("따옴표 대사(화자 미정)를 열면 지문으로 보이지 않는다", () => {
    renderEditor([{ ...CUT, bubbles: [{ speaker: null, text: "누구세요?", kind: "speech" }] }]);
    const select = screen.getByLabelText(i18n.t("cuts.speaker")) as HTMLSelectElement;
    expect(select.value).toBe("?");
  });

  it("배경은 이 작가의 background 에셋에서 고른다", async () => {
    const onChange = renderEditor([CUT]);
    // exact — "구역 그림"과 "구역 그림 설명"이 둘 다 걸리면 안 된다.
    const select = screen.getByLabelText(i18n.t("cuts.background"));
    fireEvent.change(select, { target: { value: "nd_a1" } });
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ background: "nd_a1" })]);
  });

  it("한 줄 전체 쓰기를 켜면 컷에 남는다", async () => {
    const onChange = renderEditor([CUT]);
    fireEvent.click(screen.getByLabelText(i18n.t("cuts.wide")));
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ wide: true })]);
  });

  it("설명이 없으면 구역 그림을 만들 수 없다", () => {
    renderEditor([CUT]);
    expect(screen.getByRole("button", { name: i18n.t("cuts.generate") })).toBeDisabled();
  });

  it("만든 그림을 그 컷에 붙인다", async () => {
    vi.mocked(api).mockResolvedValue({ node_id: "nd_new", kind: "illustration" });
    const onChange = renderEditor([{ ...CUT, prompt: "비 내리는 골목" }]);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("cuts.generate") }));

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ background: "nd_new" })]));
    expect(vi.mocked(api).mock.calls[0][1]?.body)
      .toContain("비 내리는 골목");
  });

  it("컷에 선 인물을 레퍼런스로 함께 보낸다 — 얼굴이 이어지게", async () => {
    vi.mocked(api).mockResolvedValue({ node_id: "nd_new", kind: "illustration" });
    renderEditor([{ ...CUT, prompt: "비 내리는 골목" }]);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("cuts.generate") }));

    await waitFor(() => {
      const body = JSON.parse(String(vi.mocked(api).mock.calls[0][1]?.body));
      expect(body.ref_node_ids).toEqual(["nd_c1"]);
    });
  });

  it("보석이 모자라면 그 컷 자리에서 말한다", async () => {
    vi.mocked(api).mockRejectedValue(new ApiError("STUDIO_GEM_INSUFFICIENT", 402));
    renderEditor([{ ...CUT, prompt: "비 내리는 골목" }]);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("cuts.generate") }));

    expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("cuts.insufficientGem"));
  });

  it("컷 순서를 바꾼다 — 첫 컷은 더 위로 못 간다", async () => {
    const second: Cut = { ...CUT, cut_id: "cut_2" };
    const onChange = renderEditor([CUT, second]);
    const ups = screen.getAllByRole("button", { name: i18n.t("cuts.moveUp") });

    expect(ups[0]).toBeDisabled();
    fireEvent.click(ups[1]);
    expect(onChange).toHaveBeenCalledWith([second, CUT]);
  });
});
