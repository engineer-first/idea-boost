import { describe, expect, it } from "vitest";
import { buildLobbyPhase, buildPhaseStep } from "@/contracts/phase.fixture";
import { getFacilitationGuide } from "./facilitation-guide";

describe("getFacilitationGuide", () => {
  it.each([
    [1, 1],
    [1, 2],
    [1, 3],
    [1, 4],
    [1, 5],
    [2, 1],
    [2, 2],
    [2, 3],
    [2, 4],
    [3, 1],
    [3, 2],
    [3, 3],
    [3, 4],
    [3, 5],
  ] as const)(
    "フェーズ%i・ステップ%i の案内は、廃止した「できた！」「準備OK」を出さない",
    (phase, step) => {
      const guide = getFacilitationGuide(buildPhaseStep(step, phase));
      expect(JSON.stringify(guide)).not.toContain("準備OK");
      expect(JSON.stringify(guide)).not.toContain("できた！");
    },
  );

  it("グループ化では目的と、枠に名前を付ける操作を示す", () => {
    const guide = getFacilitationGuide(buildPhaseStep(3, 1));
    expect(guide?.firstAction).toContain("2枚");
    expect(guide?.purpose).toContain("投票で比べやすく");
    expect(guide?.purpose).toContain("そのままで大丈夫");
    expect(guide?.steps?.join(" ")).toContain("名前を押す");
    expect(guide?.visualExample?.grouped).toBe(true);
  });

  it("問いの作成は元の課題から質問へ変える例と型を示す", () => {
    const guide = getFacilitationGuide(buildPhaseStep(1, 2));
    expect(guide?.firstAction).toContain("決定した課題");
    expect(guide?.visualExample?.flow).toBe(true);
    expect(guide?.steps?.join(" ")).toContain("どうすれば私たちは");
  });

  it.each([buildPhaseStep(4), buildPhaseStep(3, 2), buildPhaseStep(4, 3)])(
    "%o は個々の付箋と共通の投票基準を案内し、課題・問いでは「いいね」、アイデアでは「需要ありそう」と呼ぶ",
    (phase) => {
      const objective =
        phase.kind === "step" && phase.phase === 3 ? "需要ありそう" : "いいね";
      expect(getFacilitationGuide(phase)).toMatchObject({
        message: `イチオシ！1票・${objective}3票を使い、現在のフェーズの個々の付箋へ投票します。`,
        steps: [
          ...(phase.kind === "step" && phase.phase === 3
            ? ["上ほど価値が高く、右ほど実現しやすいことを確認する"]
            : []),
          "投票対象は現在のフェーズの個々の付箋です。",
          "イチオシ！は「激しく共感する、取り組みたい」。",
          `${objective}は「自分以外の人にも価値がありそう」。`,
          `イチオシ！1票・${objective}3票を、シールをドラッグするか選択して投票対象の付箋へ貼ります。`,
          "貼ったシールを押すと、投票を1票取り消せます。",
        ],
      });
    },
  );

  it("問いの決定ステップには投票基準を表示しない", () => {
    const guide = getFacilitationGuide(buildPhaseStep(4, 2));

    expect(guide?.steps).not.toContain(
      "イチオシ！は「激しく共感する、取り組みたい」。",
    );
    expect(guide?.steps).not.toContain(
      "いいねは「自分以外の人にも価値がありそう」。",
    );
  });

  // 文言全体の複製を避け、所要時間と表示内容の要件を個別に守る。
  it.each([
    [1, 1, 3],
    [1, 2, 6],
    [1, 3, 4],
    [1, 4, 3],
    [1, 5, 10],
    [2, 1, 3],
    [2, 2, 6],
    [2, 3, 4],
    [2, 4, 10],
    [3, 1, 5],
    [3, 2, 6],
    [3, 3, 7],
    [3, 4, 3],
    [3, 5, 10],
  ] as const)("%i-%i の所要時間を維持する", (phase, step, durationMinutes) => {
    expect(
      getFacilitationGuide(buildPhaseStep(step, phase))?.durationMinutes,
    ).toBe(durationMinutes);
  });

  it.each([
    [1, 1],
    [1, 2],
    [1, 3],
    [1, 4],
    [2, 1],
    [3, 3],
  ] as const)(
    "%i-%i に短い作業・最初の操作・静的な例・目的を用意する",
    (phase, step) => {
      const guide = getFacilitationGuide(buildPhaseStep(step, phase));
      expect(guide?.action?.length).toBeLessThanOrEqual(14);
      expect(guide?.firstAction).toBeTruthy();
      expect(guide?.visualExample?.items.length).toBeGreaterThanOrEqual(2);
      expect(guide?.purpose).toBeTruthy();
      expect(guide?.hostTimerGuide).toContain("タイマー");
    },
  );

  it("予告の長さは、押した時も時間切れも同じ 5 秒と案内する", () => {
    const guide = getFacilitationGuide(buildPhaseStep(1));
    expect(guide?.hostTimerGuide).toContain("全員に5秒の予告が出て");
    expect(guide?.hostTimerGuide).toContain("時間になったときも同じ予告が出て");
    expect(guide?.hostTimerGuide).not.toContain("10秒");
  });

  it("個人ワークは自動開始と1回限りの延長を案内する", () => {
    const guide = getFacilitationGuide(buildPhaseStep(1));
    expect(guide?.hostTimerGuide).toContain("自動で始まります");
    expect(guide?.hostTimerGuide).toContain("規定時間");
    expect(guide?.hostTimerGuide).toContain("1回だけ");
    expect(guide?.hostTimerGuide).not.toContain("一時停止");
  });

  it.each([
    [buildPhaseStep(2), "発表順が一巡"],
    [buildPhaseStep(4), "使い切ると完了"],
    [buildPhaseStep(5), "参加者の誰かが候補を提示"],
    [buildPhaseStep(3, 3), "みんなに確認"],
    [buildPhaseStep(5, 3), "参加者の誰でも"],
  ] as const)("%oの詳細には実際の次へ進む目安を含める", (phase, criterion) => {
    expect(getFacilitationGuide(phase)?.completion).toContain(criterion);
  });
  it.each([1, 2] as const)(
    "フェーズ%dの共有の詳細では、書き足しの操作名を戻り先のステップ名つきで示す",
    (phaseNumber) => {
      expect(
        getFacilitationGuide(buildPhaseStep(2, phaseNumber))?.completion,
      ).toContain("「個人に戻って書き足す」");
    },
  );
  it("ロビーではガイドを返さない", () => {
    expect(getFacilitationGuide(buildLobbyPhase())).toBeNull();
  });

  it.each([
    [buildPhaseStep(5, 1), "付箋"],
    [buildPhaseStep(4, 2), "問い"],
    [buildPhaseStep(5, 3), "解決策"],
  ] as const)(
    "%o はホストが画面下から1件を確定する手順を案内する",
    (phase, target) => {
      const guide = getFacilitationGuide(phase);
      expect(guide?.steps?.join(" ")).toContain("画面下");
      expect(guide?.steps?.join(" ")).toContain(target);
      expect(guide?.steps?.join(" ")).toContain("1件");
    },
  );
});

it.each([1, 2, 3] as const)(
  "フェーズ%iの共有は本人の交代と自分の番だけの共有を案内する",
  (phase) => {
    const guide = getFacilitationGuide(buildPhaseStep(2, phase));
    expect(guide?.firstAction).toContain("画面上");
    expect(guide?.steps?.join(" ")).toContain("本人");
    expect(guide?.steps?.join(" ")).toContain("自分の番だけ");
    expect(guide?.hostTimerGuide).toContain("自動で始まります");
    expect(guide?.hostMessage).toContain("発表者本人");
    expect(guide?.hostMessage).toContain("次の人へ");
    expect(guide?.hostTimerGuide).not.toContain("一時停止");
    expect(guide?.steps?.join(" ")).not.toContain("話し合って決める");
  },
);

it.each([buildPhaseStep(2, 1), buildPhaseStep(2, 2), buildPhaseStep(2, 3)])(
  "%o の発表の流れは画面のボタン名「次の人へ」で交代を示す",
  (phase) => {
    const items = getFacilitationGuide(phase)?.visualExample?.items ?? [];
    expect(items.join(" ")).toContain("「次の人へ」");
  },
);
