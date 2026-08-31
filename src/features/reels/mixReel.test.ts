// 소리 얹기 — 무엇이 몇 초에 어떤 크기로 놓이는가.
//
// 브라우저 오디오는 jsdom에 없다. 그래서 계획(planMix)은 값으로 보고, 걷는 일(buildMix)은
// 가짜 컨텍스트가 받아 적은 것으로 본다.
import { describe, expect, it } from "vitest";

import {
  BGM_GAIN,
  BGM_ID,
  MixContext,
  MixSource,
  VOICE_GAIN,
  VOICE_MAX_CHARS,
  MIX_CHANNELS,
  MIX_SAMPLE_RATE,
  buildMix,
  canVoice,
  planMix,
  renderMixdown,
} from "./mixReel";
import { Shot } from "./shots";

function shot(id: string, seconds: number, text = "대사"): Shot {
  return {
    shot_id: id, cut_id: null, background: null, characters: [],
    camera: "still", seconds, speaker: null, text,
  };
}

/** 부른 것을 받아 적는 가짜 오디오. */
function fakeMix(decodable = true) {
  const started: { when: number; loop: boolean; gain: number }[] = [];
  let closed = false;
  const gains: number[] = [];
  const ctx = {
    currentTime: 100,   // 0이 아니어야 «기준 시각 + 위치»가 검사된다
    decodeAudioData: async () => {
      if (!decodable) throw new Error("bad audio");
      return {} as AudioBuffer;
    },
    createBufferSource: (): MixSource => {
      const source = {
        buffer: null, loop: false,
        connect: () => {},
        start: (when: number) => started.push({ when, loop: source.loop, gain: gains.at(-1) ?? 1 }),
      };
      return source;
    },
    createGain: () => {
      const gain = { gain: { value: 1 }, connect: () => {} };
      // gain은 source 뒤에 만들어지므로, 붙는 순간의 값을 적어 둔다.
      return new Proxy(gain, {
        set(target, key, value) {
          if (key === "value") gains.push(value as number);
          return Reflect.set(target, key, value);
        },
      });
    },
    createMediaStreamDestination: () => ({
      stream: { getAudioTracks: () => [{ kind: "audio" } as MediaStreamTrack] } as unknown as MediaStream,
    }),
    close: async () => { closed = true; },
  } as unknown as MixContext;
  return { started, ctx, isClosed: () => closed };
}

describe("무엇을 언제 놓는가", () => {
  it("BGM은 처음부터 반복해서 깔린다", () => {
    const [bgm] = planMix([shot("s1", 3)], true, []);
    expect(bgm).toEqual({ kind: "bgm", id: BGM_ID, atSeconds: 0, gain: BGM_GAIN, loop: true });
  });

  it("BGM은 대사보다 작다 — 같으면 무엇을 들으라는 것인지 알 수 없다", () => {
    expect(BGM_GAIN).toBeLessThan(VOICE_GAIN);
  });

  it("음성은 그 샷이 시작하는 시각에 놓인다", () => {
    const shots = [shot("s1", 3), shot("s2", 4), shot("s3", 2)];
    const voices = planMix(shots, false, ["s1", "s2", "s3"]);
    expect(voices.map((v) => v.atSeconds)).toEqual([0, 3, 7]);
    expect(voices.every((v) => !v.loop)).toBe(true);
  });

  it("음성을 못 받은 샷은 자리를 잡지 않는다", () => {
    const shots = [shot("s1", 3), shot("s2", 4)];
    expect(planMix(shots, false, ["s2"]).map((v) => v.id)).toEqual(["s2"]);
  });

  it("BGM도 음성도 없으면 계획이 비어 있다", () => {
    expect(planMix([shot("s1", 3)], false, [])).toEqual([]);
  });
});

describe("음성을 붙일 수 있는 샷", () => {
  it("말이 없으면 붙이지 않는다", () => {
    expect(canVoice(shot("s1", 3, "   "))).toBe(false);
  });

  it("서버가 받는 길이를 넘으면 붙이지 않는다", () => {
    expect(canVoice(shot("s1", 3, "가".repeat(VOICE_MAX_CHARS)))).toBe(true);
    expect(canVoice(shot("s1", 3, "가".repeat(VOICE_MAX_CHARS + 1)))).toBe(false);
  });
});

describe("소리 얹기", () => {
  const bytes = () => new Map([[BGM_ID, new ArrayBuffer(8)], ["s1", new ArrayBuffer(8)]]);

  it("기준 시각에 위치를 더해 울린다", async () => {
    const { ctx, started } = fakeMix();
    const mix = await buildMix(
      [
        { kind: "bgm", id: BGM_ID, atSeconds: 0, gain: BGM_GAIN, loop: true },
        { kind: "voice", id: "s1", atSeconds: 3, gain: VOICE_GAIN, loop: false },
      ],
      bytes(),
      { createContext: () => ctx },
    );
    mix!.play();

    // 컨텍스트 시각이 100이므로 100과 103.
    expect(started.map((s) => s.when)).toEqual([100, 103]);
    expect(started[0].loop).toBe(true);
    expect(started[1].loop).toBe(false);
  });

  it("하나도 못 얹으면 던진다 — 무성으로 조용히 나가지 않는다", async () => {
    // 실기에서 그렇게 나갔다: 배선이 틀려 decode가 전부 실패했는데 한 항목용 catch가
    // 통째로 삼켰고, 작가는 「준비됐습니다」를 보고 무성 영상을 발행했다.
    const { ctx } = fakeMix(false);
    await expect(buildMix(
      [{ kind: "voice", id: "s1", atSeconds: 0, gain: 1, loop: false }],
      bytes(),
      { createContext: () => ctx },
    )).rejects.toThrow("AUDIO_UNUSABLE");
  });

  it("하나가 빠지는 것은 막지 않는다 — 나머지를 얹는다", async () => {
    const { ctx, started } = fakeMix();
    const mix = await buildMix(
      [
        { kind: "bgm", id: BGM_ID, atSeconds: 0, gain: BGM_GAIN, loop: true },
        { kind: "voice", id: "없는소리", atSeconds: 5, gain: 1, loop: false },
      ],
      bytes(),
      { createContext: () => ctx },
    );
    mix!.play();
    expect(started).toHaveLength(1);
  });

  it("바이트가 없는 항목은 건너뛴다", async () => {
    const { ctx, started } = fakeMix();
    const mix = await buildMix(
      [
        { kind: "bgm", id: BGM_ID, atSeconds: 0, gain: BGM_GAIN, loop: true },
        { kind: "voice", id: "s9", atSeconds: 5, gain: 1, loop: false },   // 없는 소리
      ],
      bytes(),
      { createContext: () => ctx },
    );
    mix!.play();
    expect(started).toHaveLength(1);
  });

  it("던지면서도 컨텍스트는 닫는다 — 열어 둔 오디오는 남는다", async () => {
    const { ctx, isClosed } = fakeMix();
    await expect(buildMix(
      [{ kind: "voice", id: "없음", atSeconds: 0, gain: 1, loop: false }],
      new Map(),
      { createContext: () => ctx },
    )).rejects.toThrow("AUDIO_UNUSABLE");
    expect(isClosed()).toBe(true);
  });

  it("계획이 비어 있으면 컨텍스트를 만들지도 않는다", async () => {
    let made = false;
    const mix = await buildMix([], new Map(), {
      createContext: () => { made = true; return fakeMix().ctx; },
    });
    expect(mix).toBeUndefined();
    expect(made).toBe(false);
  });
});

describe("미리 섞어 두기 (프레임을 직접 넣는 길)", () => {
  /** 오프라인 컨텍스트 흉내 — 무엇을 어디에 놓았는지 받아 적는다. */
  function fakeOffline(decodable = true) {
    const placed: { at: number; gain: number; loop: boolean }[] = [];
    const opened: { channels: number; frames: number; rate: number }[] = [];
    const connectedTo: unknown[] = [];
    let lastGain = 1;
    const deps = {
      createOfflineContext: (channels: number, frames: number, rate: number) => {
        opened.push({ channels, frames, rate });
        const destination = { kind: "destination" };
        return {
          sampleRate: rate,
          destination,
          decodeAudioData: async () => {
            if (!decodable) throw new Error("bad");
            return {} as AudioBuffer;
          },
          createBufferSource: () => {
            const source = {
              buffer: null as AudioBuffer | null, loop: false,
              connect: () => {},
              start: (at: number) => placed.push({ at, gain: lastGain, loop: source.loop }),
            };
            return source;
          },
          createGain: () => ({
            gain: { set value(v: number) { lastGain = v; }, get value() { return lastGain; } },
            // 브라우저의 connect()는 AudioNode만 받는다. 무엇에 이었는지 적어 둔다 —
            // 아무 데나 이어도 통과하는 가짜는 실제로 던지는 코드를 통과시킨다.
            connect: (target: unknown) => { connectedTo.push(target); },
          }),
          startRendering: async () =>
            ({ sampleRate: rate, numberOfChannels: channels, length: frames }) as AudioBuffer,
        };
      },
    };
    return { placed, opened, connectedTo, deps };
  }

  const items = [
    { kind: "bgm" as const, id: BGM_ID, atSeconds: 0, gain: BGM_GAIN, loop: true },
    { kind: "voice" as const, id: "s1", atSeconds: 3, gain: VOICE_GAIN, loop: false },
  ];
  const bytes = () => new Map([[BGM_ID, new ArrayBuffer(8)], ["s1", new ArrayBuffer(8)]]);

  it("소리를 컨텍스트의 종착지에 잇는다 — 컨텍스트 자신이 아니다", async () => {
    // 실기에서 무성 파일이 나왔다. 컨텍스트에 이으면 브라우저가 던지는데, 가짜가
    // 아무거나 받아 주어 검사는 초록이었다.
    const { deps, connectedTo } = fakeOffline();
    await renderMixdown(items, bytes(), 10, deps);
    expect(connectedTo).toHaveLength(2);
    for (const target of connectedTo) {
      expect(target).toMatchObject({ kind: "destination" });
    }
  });

  it("시각이 곧 위치다 — 울릴 «지금»이 없다", async () => {
    const { deps, placed } = fakeOffline();
    await renderMixdown(items, bytes(), 10, deps);
    expect(placed.map((p) => p.at)).toEqual([0, 3]);
    expect(placed[0].loop).toBe(true);
  });

  it("영상 길이만큼의 자리를 연다", async () => {
    const { deps, opened } = fakeOffline();
    await renderMixdown(items, bytes(), 10, deps);
    expect(opened).toEqual([
      { channels: MIX_CHANNELS, frames: 10 * MIX_SAMPLE_RATE, rate: MIX_SAMPLE_RATE },
    ]);
  });

  it("계획이 비어 있으면 아무것도 만들지 않는다 — 그건 진짜 무성이다", async () => {
    const { deps } = fakeOffline();
    expect(await renderMixdown([], new Map(), 10, deps)).toBeUndefined();
  });

  it("계획은 있는데 바이트가 하나도 없으면 던진다", async () => {
    const { deps } = fakeOffline();
    await expect(renderMixdown(items, new Map(), 10, deps)).rejects.toThrow("AUDIO_UNUSABLE");
  });

  it("길이가 0이면 만들지 않는다 — 빈 자리를 여는 것은 오류다", async () => {
    const { deps } = fakeOffline();
    expect(await renderMixdown(items, bytes(), 0, deps)).toBeUndefined();
  });

  it("하나도 못 읽으면 던진다 — 배선이 틀린 것이지 소리가 없는 것이 아니다", async () => {
    const { deps } = fakeOffline(false);
    await expect(renderMixdown(items, bytes(), 10, deps)).rejects.toThrow("AUDIO_UNUSABLE");
  });
});
