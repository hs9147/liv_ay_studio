import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

import i18n from "../../i18n";
import { ImportPanel } from "./ImportPanel";

const importMock = vi.fn();
vi.mock("./useBoardgames", () => ({
  useImportRulebook: () => ({
    mutate: importMock,
    isPending: false,
    isError: false,
  }),
}));

/** 붙여넣고 눌러서 mutate까지 간 다음, 그 호출이 받은 onSuccess로 결과를 준다.
 * 콜백을 mock 구현 안에서 부르지 않고 꺼내 쓰는 이유는, 무엇이 오갔는지 검사가
 * 눈으로 확인할 수 있어야 하기 때문이다. */
function runWith(result: Partial<ImportedDraftLike>) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "룰북" } });
  fireEvent.click(screen.getByRole("button", { name: i18n.t("boardgame.import.run") }));
  const options = importMock.mock.calls.at(-1)?.[1] as
    | { onSuccess: (d: ImportedDraftLike) => void }
    | undefined;
  expect(options?.onSuccess).toBeTypeOf("function");
  act(() =>
    options!.onSuccess({
      definition: { id: "x" },
      faults: [],
      attempts: 1,
      parse_error: "",
      unsupported: [],
      ...result,
    }),
  );
}

interface ImportedDraftLike {
  definition: unknown;
  faults: { path: string; message: string }[];
  attempts: number;
  parse_error: string;
  unsupported: string[];
}

function draw(onDraft = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ImportPanel onDraft={onDraft} />
    </QueryClientProvider>,
  );
  return onDraft;
}

/** 초안을 "정답"으로 보이게 만들면 작가는 대조하지 않는다. 이 패널의 일은 만들어
 * 주는 것이 아니라 **무엇이 미심쩍은지 먼저 말하는 것**이다. */
describe("ImportPanel", () => {
  beforeEach(() => importMock.mockReset());

  it("빈 룰북으로는 부르지 않는다", async () => {
    draw();
    expect(screen.getByRole("button", { name: i18n.t("boardgame.import.run") })).toBeDisabled();
  });

  it("결함이 없어도 '맞다'고 말하지 않는다", async () => {
    draw();
    runWith({});

    // 통과 문구가 "확인은 당신 몫"이라고 말해야 한다.
    await waitFor(() =>
      expect(screen.getByText(i18n.t("boardgame.import.checkYourself"))).toBeInTheDocument());
  });

  it("못 옮긴 규칙을 먼저 보여준다", async () => {
    draw();
    runWith({ unsupported: ["경매는 이 어휘로 못 옮긴다"] });

    // 빠진 규칙을 조용히 두면 작가는 자기 게임이 줄어든 것을 모른다.
    await waitFor(() =>
      expect(screen.getByText("경매는 이 어휘로 못 옮긴다")).toBeInTheDocument());
  });

  it("남은 결함은 경로째 보여준다", async () => {
    draw();
    runWith({
      faults: [{ path: "/moves/0/rule", message: "'jump' is not one of [...]" }],
      attempts: 3,
    });

    await waitFor(() => expect(screen.getByText("/moves/0/rule")).toBeInTheDocument());
  });

  it("결함이 남아도 편집기로 가져갈 수 있다 — 고치는 자리는 편집기다", async () => {
    const onDraft = draw();
    runWith({ faults: [{ path: "/players", message: "required" }], attempts: 3 });

    fireEvent.click(
      await screen.findByRole("button", { name: i18n.t("boardgame.import.useDraft") }));
    expect(onDraft).toHaveBeenCalledWith({ id: "x" });
  });
});
