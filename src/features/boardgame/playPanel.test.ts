
describe("trackMove — 굴린 뒤의 선택은 말뿐이다", () => {
  it("말을 고르는 것이 명령의 전부다", () => {
    // 거리는 굴림이 이미 정했다. 그래서 명령에 to가 없다 — 목적지는 규칙이 계산한다.
    expect(commandFor({ rule: "trackMove", piece: "a1", to: "n5" })).toEqual({
      type: "trackMove",
      piece: "a1",
    });
    expect(commandFor({ rule: "trackMove", to: "n5" })).toBeNull();
  });
});
