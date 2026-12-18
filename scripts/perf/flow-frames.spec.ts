import { describe, expect, it } from "vitest";
import { analyzeFrames, redactUrls, sceneFrames } from "./flow-frames.mts";

const size = { cols: 10, rows: 10 };
// 画面の上半分・下半分を別の明るさで塗った 1 コマ。
const frame = (atMs: number, top: number, bottom = top) => ({
  atMs,
  grid: Array.from({ length: 100 }, (_, i) => (i < 50 ? top : bottom)),
});
// 中身のある画面（格子ごとに明るさが違う）。
const busy = (atMs: number, seed: number) => ({
  atMs,
  grid: Array.from({ length: 100 }, (_, i) => (i * 37 + seed * 91) % 256),
});

describe("analyzeFrames", () => {
  it("押してから最初に画面が変わった時刻と、最後に変わった時刻を返す", () => {
    const report = analyzeFrames(
      [busy(-100, 1), busy(120, 2), busy(480, 3), busy(900, 3)],
      size,
      500,
    );
    expect(report.firstChangeMs).toBe(120);
    expect(report.settledMs).toBe(480);
  });

  it("中身のある画面の間に、ほぼ 1 色の画面がはさまった時間を数える", () => {
    const report = analyzeFrames(
      [busy(0, 1), frame(200, 255), frame(350, 255), busy(500, 2)],
      size,
      500,
    );
    expect(report.blankMs).toBe(300);
    expect(report.notes.join("\n")).toContain("白い画面");
  });

  it("最初から 1 色の画面（読み込み前）は、はさまりに数えない", () => {
    const report = analyzeFrames(
      [frame(0, 255), frame(200, 255), busy(400, 1)],
      size,
      400,
    );
    expect(report.blankMs).toBe(0);
  });

  it("同じ場所が間を空けて 2 回変わった面積を、入れ替わりとして返す", () => {
    // 下半分だけが 骨組み → 中身 → 別の中身 と 3 回変わる。上半分は 1 回だけ。
    const report = analyzeFrames(
      [
        frame(0, 10, 10),
        frame(100, 200, 60),
        frame(600, 200, 120),
        frame(1200, 200, 180),
      ],
      size,
      1200,
    );
    expect(report.changedTwiceShare).toBeCloseTo(0.5);
    expect(report.changedThriceShare).toBeCloseTo(0.5);
    expect(report.evidence.length).toBeGreaterThan(0);
  });

  it("続けて動くアニメーションは 1 回の変化として数える", () => {
    const report = analyzeFrames(
      [
        frame(0, 10),
        frame(50, 60),
        frame(100, 110),
        frame(150, 160),
        frame(200, 210),
      ],
      size,
      200,
    );
    expect(report.changedTwiceShare).toBe(0);
  });
});

describe("sceneFrames", () => {
  // 録画は画面が変わったときしかコマを出さない。止まった画面から始まる場面では、
  // 起点より前の最後のコマが「変わる前の画面」になる。
  it("起点より前は、比べる元として最後の 1 枚だけ残す", () => {
    const shots = [{ at: 100 }, { at: 400 }, { at: 1070 }, { at: 1500 }];
    expect(sceneFrames(shots, 1000, 2000)).toEqual([
      { at: 400 },
      { at: 1070 },
      { at: 1500 },
    ]);
  });

  it("止まった画面から始まっても、押した後の最初の変化と白い画面を拾える", () => {
    const shots = [
      { at: 400, grid: busy(0, 1).grid },
      { at: 1070, grid: frame(0, 255).grid },
      { at: 1470, grid: busy(0, 2).grid },
    ];
    const report = analyzeFrames(
      sceneFrames(shots, 1000, 3000).map((shot) => ({
        atMs: shot.at - 1000,
        grid: shot.grid,
      })),
      size,
      500,
    );
    expect(report.firstChangeMs).toBe(70);
    expect(report.blankMs).toBe(400);
  });

  it("場面が終わった後のコマは含めない", () => {
    expect(sceneFrames([{ at: 10 }, { at: 30 }], 0, 20)).toEqual([{ at: 10 }]);
  });
});

describe("redactUrls", () => {
  it("失敗の文面に出るルームの ID と入室の控えを伏せる", () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const text = redactUrls(
      `waiting for navigation until "load"\n  navigated to "https://example.test/rooms/${id}/start?entry=abc.def-123&verify=follow"`,
    );
    expect(text).not.toContain(id);
    expect(text).not.toContain("abc.def-123");
    expect(text).toContain("/rooms/:id/start?entry=…&verify=follow");
  });
});
