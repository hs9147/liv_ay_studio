// 샷 편집 — 무엇을 덮고, 무엇을 여기서 안 고치는가.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../../i18n";
import { Cut } from "../comics/cuts";
import { StudioNode } from "../nodes/useNodes";
import { ShotEditor } from "./ShotEditor";
import { Shot } from "./shots";

const RINA = {
  node_id: "nd_c1", type: "character", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", static: { name: "리나" },
} as StudioNode;
const BACKGROUND = {
  node_id: "nd_a1", type: "asset", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", kind: "background", gcs_url: "https://x/bg.png",
} as StudioNode;

const CUT: Cut = {
  cut_id: "cut_1", background: "nd_a1",
  characters: [{ node_id: "nd_c1", x: 0.25 }],
  bubbles: [{ speaker: "nd_c1", text: "늦었어.", kind: "speech" }],
};
const SHOT: Shot = {
  shot_id: "shot_1", cut_id: "cut_1", background: "nd_a1",
  characters: [{ node_id: "nd_c1", x: 0.25 }],
  camera: "still", seconds: 2, speaker: "nd_c1", text: "늦었어.",
};

function renderEditor(shots: Shot[], cuts: Cut[] = [CUT]) {
  const onChange = vi.fn();
  render(
    <ShotEditor cuts={cuts} value={shots} characters={[RINA]} assets={[BACKGROUND]} onChange={onChange} />,
  );
  return onChange;
}

describe("샷 편집", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("컷이 없으면 뽑기를 막는다", () => {
    renderEditor([], []);
    expect(screen.getByRole("button", { name: i18n.t("shots.draft") })).toBeDisabled();
    expect(screen.getByText(i18n.t("shots.needCuts"))).toBeInTheDocument();
  });

  it("컷에서 뽑으면 배경·인물이 따라온다", () => {
    const onChange = renderEditor([]);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("shots.draft") }));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        background: "nd_a1", characters: [{ node_id: "nd_c1", x: 0.25 }], text: "늦었어.",
      }),
    ]);
  });

  it("이미 샷이 있으면 덮기 전에 묻는다", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const onChange = renderEditor([SHOT]);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("shots.draft") }));
    expect(confirm).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("길이가 추정이라고 화면에서 말한다", () => {
    // 확정처럼 두면 60초에 맞춘 구성이 렌더에서 어긋난다.
    renderEditor([SHOT]);
    expect(screen.getByText(i18n.t("shots.estimateNotice"))).toBeInTheDocument();
  });

  it("추정 총 길이를 보여준다", () => {
    renderEditor([SHOT, { ...SHOT, shot_id: "shot_2", seconds: 3.5 }]);
    expect(screen.getByText(i18n.t("shots.total", { seconds: 5.5 }))).toBeInTheDocument();
  });

  it("길이와 카메라는 손으로 고친다", () => {
    const onChange = renderEditor([SHOT]);
    fireEvent.change(screen.getByLabelText(i18n.t("shots.seconds")), { target: { value: "4.5" } });
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ seconds: 4.5 })]);

    fireEvent.change(screen.getByLabelText(i18n.t("shots.camera")), { target: { value: "zoom_in" } });
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ camera: "zoom_in" })]);
  });

  it("인물 배치는 여기서 안 고친다 — 컷이 유일한 자리다", () => {
    renderEditor([SHOT]);
    expect(screen.queryByText(i18n.t("cuts.position"))).not.toBeInTheDocument();
  });

  it("어느 컷에서 나왔는지 남긴다", () => {
    renderEditor([SHOT]);
    expect(screen.getByText("cut_1")).toBeInTheDocument();
  });
});
