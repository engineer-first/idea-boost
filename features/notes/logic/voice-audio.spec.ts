import { describe, expect, it } from "vitest";
import { VOICE_SAMPLE_RATE } from "@/contracts/voice-input";
import { createResampler, createVoiceSegmenter, toPcm16 } from "./voice-audio";

const seconds = (length: number) => Math.round(length * VOICE_SAMPLE_RATE);
const voice = (length: number, volume = 0.2) =>
  Float32Array.from(
    { length: seconds(length) },
    (_, i) => volume * Math.sin((2 * Math.PI * 200 * i) / VOICE_SAMPLE_RATE),
  );
/** 毎回同じ並びの、小さな雑音。 */
const room = (length: number, volume = 0.001) => {
  let seed = 1;
  return Float32Array.from({ length: seconds(length) }, () => {
    seed = (seed * 16807) % 2147483647;
    return volume * ((seed / 2147483647) * 2 - 1);
  });
};

describe("createVoiceSegmenter", () => {
  it("間が空いたところで切り、声の前後だけを残す", () => {
    const segmenter = createVoiceSegmenter();
    expect(segmenter.push(room(2))).toEqual([]);
    expect(segmenter.push(voice(1))).toEqual([]);
    const [segment, ...others] = segmenter.push(room(1));
    expect(others).toEqual([]);
    // 声 1 秒と、前後 0.3 秒ずつ。
    expect((segment?.length ?? 0) / VOICE_SAMPLE_RATE).toBeCloseTo(1.6, 1);
    expect(segmenter.flush()).toEqual([]);
  });

  it("短い間では切らず、1 つの話として渡す", () => {
    const segmenter = createVoiceSegmenter();
    segmenter.push(voice(1));
    expect(segmenter.push(room(0.5))).toEqual([]);
    segmenter.push(voice(1));
    expect(segmenter.push(room(1))).toHaveLength(1);
  });

  it("止めたときは、話の途中までを渡す", () => {
    const segmenter = createVoiceSegmenter();
    segmenter.push(voice(0.5));
    expect(segmenter.flush()).toHaveLength(1);
    expect(segmenter.flush()).toEqual([]);
  });

  it("無音・続く雑音・一瞬の音は渡さない", () => {
    const segmenter = createVoiceSegmenter();
    const segments = [
      ...segmenter.push(new Float32Array(seconds(3))),
      ...segmenter.push(room(5, 0.004)),
      ...segmenter.push(voice(0.06)),
      ...segmenter.push(room(2)),
      ...segmenter.flush(),
    ];
    expect(segments).toEqual([]);
    expect(segmenter.silentMs()).toBeGreaterThan(1900);
  });

  it("話し続けても、一度に送れる長さより短く切る", () => {
    const segmenter = createVoiceSegmenter();
    // 同じ大きさの音が続くと雑音とみなすので、話し声のように短い切れ目を入れる。
    const segments = Array.from({ length: 100 }, () => [
      ...segmenter.push(voice(0.3)),
      ...segmenter.push(room(0.1)),
    ]).flat();
    expect(segments).toHaveLength(1);
    expect((segments[0]?.length ?? 0) / VOICE_SAMPLE_RATE).toBeCloseTo(28, 1);
    // 切った所の声を、次の話にも入れない（語が重なる）。
    const all = [...segments, ...segmenter.flush()];
    expect(all.reduce((sum, { length }) => sum + length, 0)).toBe(seconds(40));
  });
});

describe("createResampler", () => {
  it.each([48_000, 44_100, 16_000])(
    "%d Hz の音を、分けて渡しても 16kHz の長さにそろえる",
    (rate) => {
      const resample = createResampler(rate);
      let length = 0;
      for (let i = 0; i < 10; i += 1)
        length += resample(new Float32Array(rate / 10)).length;
      expect(Math.abs(length - VOICE_SAMPLE_RATE)).toBeLessThanOrEqual(1);
    },
  );
});

it("PCM16 は範囲の外の音を端の値で止める", () => {
  const view = new DataView(toPcm16(Float32Array.of(0, 2, -2)).buffer);
  expect([0, 2, 4].map((at) => view.getInt16(at, true))).toEqual([
    0, 32767, -32767,
  ]);
});
