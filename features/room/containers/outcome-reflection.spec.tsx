import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  reflectionPlanFixture,
  reflectionResponseFixture,
  reflectionSharedFixture,
} from "@/contracts/outcome-reflection.fixture";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { OutcomeReflection } from "./outcome-reflection";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn().mockResolvedValue(undefined),
}));

const empty = () =>
  reflectionResponseFixture({
    shared: reflectionSharedFixture({
      revision: 0,
      result: null,
      context: { audience: "", situation: "" },
      generatedAt: null,
    }),
  });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(captureAnalyticsEvent).mockClear();
});
it("目的を選んで開き、入口に戻って別の目的へ進んでも保存済みの手順を再取得しない", async () => {
  const fetch = vi
    .fn()
    .mockImplementation(async () => Response.json(reflectionResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  await screen.findByText(reflectionPlanFixture().method);
  fireEvent.click(screen.getByRole("button", { name: "次のアクションに戻る" }));
  expect(
    screen.queryByRole("article", { name: "調査の手順" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "ほかの AI で形にする" }));
  expect(
    screen.getByRole("link", { name: /^Perplexity で開く/ }),
  ).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("前へ・次へで手順を読み、現在の手順へフォーカスを移す", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(async () =>
        Response.json(reflectionResponseFixture()),
      ),
  );
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  const plan = reflectionPlanFixture();
  await screen.findByRole("heading", { name: plan.steps[0].title });
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  expect(
    screen.getByRole("heading", { name: plan.steps[1].title }),
  ).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "前へ" }));
  expect(
    screen.getByRole("heading", { name: plan.steps[0].title }),
  ).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  expect(screen.getByText(plan.steps[2].task)).toBeVisible();
  expect(
    screen.getByRole("heading", { name: plan.steps[2].title }),
  ).toHaveFocus();
  expect(screen.getByRole("button", { name: "準備物を選ぶ" })).toBeVisible();
});
it("調査・AI で続ける・制作物の入口を分け、手順を開くと保存済みの共通版を取得する", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json(reflectionResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith(
      "/api/completed-rooms/room/reflection?locale=ja",
      expect.objectContaining({ method: "GET" }),
    ),
  );
  expect(
    await screen.findByRole("heading", {
      name: reflectionPlanFixture().steps[0].title,
    }),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "次のアクションに戻る" }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "前へ" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  expect(screen.getByText(reflectionPlanFixture().steps[1].task)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  expect(screen.getByText(reflectionPlanFixture().synthesis)).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("不足項目を回答し、共通手順の更新確認後に参照版と補足を送る", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty()))
    .mockResolvedValueOnce(
      Response.json(
        reflectionResponseFixture({
          shared: reflectionSharedFixture({
            context: { audience: "", situation: "" },
            result: {
              kind: "questions",
              questions: [
                { field: "audience", question: "誰の困りごとですか？" },
              ],
            },
          }),
        }),
      ),
    )
    .mockResolvedValueOnce(
      Response.json(
        reflectionResponseFixture({
          shared: reflectionSharedFixture({ revision: 2 }),
        }),
      ),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "調査の手順を作る" }),
  );
  fireEvent.change(
    await screen.findByRole("textbox", { name: "誰の困りごとですか？" }),
    { target: { value: "分からない" } },
  );
  // 問い返しのときは、手順はまだできていないので「できました」と言わない。
  expect(screen.queryByText("調べる手順ができました")).toBeNull();
  expect(
    screen.queryByRole("textbox", { name: "どんな場面の困りごと？" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "補足して手順を作る" }));
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "共通の手順を更新する" }));
  await screen.findByText(reflectionPlanFixture().method);
  expect(screen.getByText("調べる手順ができました")).toBeVisible();
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
    action: "research",
    revision: 1,
    context: { audience: "分からない", situation: "" },
  });
});
it("制作物変更では推論せず、選んだ制作物と表示版だけを生成要求に含める", async () => {
  const prompt = {
    revision: 1,
    artifact: "説明するスライド",
    content: "スライドの構成を作成してください。",
    generatedAt: Date.now(),
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(reflectionResponseFixture()))
    .mockResolvedValueOnce(
      Response.json(
        reflectionResponseFixture({
          prompt,
          selectedArtifact: prompt.artifact,
        }),
      ),
    );
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  fireEvent.click(
    await screen.findByRole("radio", { name: "説明するスライド" }),
  );
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "制作依頼文を作る" }));
  await screen.findByRole("button", { name: "依頼文をコピー" });
  fireEvent.click(screen.getByText("依頼文の全文を確認"));
  await screen.findByRole("textbox", { name: "制作プロンプト全文" });
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    action: "artifact",
    revision: 1,
    artifact: "説明するスライド",
  });
  fireEvent.click(screen.getByRole("button", { name: "依頼文をコピー" }));
  await screen.findByText("コピーしました。");
  expect(writeText).toHaveBeenCalledWith(prompt.content);
});
it("作った制作依頼文は、別の準備物を選んで戻っても消えず、作り直すボタンでだけ作り直す", async () => {
  const mock = {
    revision: 1,
    artifact: "モックアップ",
    content: "モックアップの画面を作成してください。",
    generatedAt: Date.now(),
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(reflectionResponseFixture()))
    .mockResolvedValueOnce(
      Response.json(
        reflectionResponseFixture({
          prompt: mock,
          prompts: [mock],
          selectedArtifact: mock.artifact,
        }),
      ),
    )
    .mockResolvedValueOnce(
      Response.json(
        reflectionResponseFixture({
          prompt: { ...mock, content: "作り直したモックアップの依頼文" },
          prompts: [{ ...mock, content: "作り直したモックアップの依頼文" }],
          selectedArtifact: mock.artifact,
        }),
      ),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  fireEvent.click(await screen.findByRole("radio", { name: "モックアップ" }));
  fireEvent.click(screen.getByRole("button", { name: "制作依頼文を作る" }));
  expect(
    await screen.findByRole("textbox", { name: "制作プロンプト全文" }),
  ).toHaveValue(mock.content);
  expect(
    screen.getByRole("link", { name: "Stitch で開く（コピーして開く）" }),
  ).toHaveAttribute("href", "https://stitch.google.com/");
  expect(screen.getByText("この依頼文で、画面のたたき台を作る")).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: "説明するスライド" }));
  expect(
    screen.queryByRole("textbox", { name: "制作プロンプト全文" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "モックアップ" }));
  expect(
    screen.getByRole("textbox", { name: "制作プロンプト全文" }),
  ).toHaveValue(mock.content);
  expect(
    screen.queryByRole("button", { name: "制作依頼文を作る" }),
  ).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "作り直す" }));
  await waitFor(() =>
    expect(
      screen.getByRole("textbox", { name: "制作プロンプト全文" }),
    ).toHaveValue("作り直したモックアップの依頼文"),
  );
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
    action: "artifact",
    revision: 1,
    artifact: "モックアップ",
    regenerate: true,
  });
});
it("再読み込みしても、前に作った準備物ごとの制作依頼文をそのまま出す", async () => {
  const saved = (artifact: string) => ({
    revision: 1,
    artifact,
    content: `${artifact}を作成してください。`,
    generatedAt: Date.now(),
  });
  const fetch = vi.fn().mockResolvedValue(
    Response.json(
      reflectionResponseFixture({
        selectedArtifact: "モックアップ",
        prompt: saved("モックアップ"),
        prompts: [saved("モックアップ"), saved("説明するスライド")],
      }),
    ),
  );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  expect(
    await screen.findByRole("textbox", { name: "制作プロンプト全文" }),
  ).toHaveValue("モックアップを作成してください。");
  fireEvent.click(screen.getByRole("radio", { name: "説明するスライド" }));
  expect(
    screen.getByRole("textbox", { name: "制作プロンプト全文" }),
  ).toHaveValue("説明するスライドを作成してください。");
  expect(screen.getByRole("link", { name: /^Gamma で開く/ })).toBeVisible();
  expect(screen.getByText("この依頼文で、説明スライドを作る")).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: "質問リスト" }));
  expect(
    screen.getByRole("button", { name: "制作依頼文を作る" }),
  ).toBeEnabled();
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("最新版を取得しても、各自が変更した制作物に別の制作依頼文を表示しない", async () => {
  const response = reflectionResponseFixture({
    selectedArtifact: "質問リスト",
    prompt: {
      revision: 1,
      artifact: "質問リスト",
      content: "質問リストを作成してください。",
      generatedAt: Date.now(),
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async () => Response.json(response)),
  );
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  await screen.findByRole("textbox", { name: "制作プロンプト全文" });
  fireEvent.change(screen.getByRole("textbox", { name: "別の準備物" }), {
    target: { value: "進行台本" },
  });
  fireEvent.click(screen.getByRole("button", { name: "最新版を取得" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "最新版を取得" })).toBeEnabled(),
  );
  expect(screen.getByRole("textbox", { name: "別の準備物" })).toHaveValue(
    "進行台本",
  );
  expect(
    screen.queryByRole("textbox", { name: "制作プロンプト全文" }),
  ).not.toBeInTheDocument();
});
it("調査手順なしでも AI で続けると自由入力の制作依頼へ進める", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty()))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(screen.getByRole("button", { name: "ほかの AI で形にする" }));
  await screen.findByRole("link", { name: /^Perplexity で開く/ });
  fireEvent.click(screen.getByRole("button", { name: "次のアクションに戻る" }));
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  fireEvent.change(screen.getByRole("textbox", { name: "別の準備物" }), {
    target: { value: "進行台本" },
  });
  fireEvent.click(screen.getByRole("button", { name: "制作依頼文を作る" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "生成できませんでした。もう一度お試しください。",
  );
  expect(screen.getByRole("alert")).not.toHaveTextContent("保存済みの手順");
  expect(screen.getByRole("textbox", { name: "別の準備物" })).toHaveValue(
    "進行台本",
  );
});
it("依頼文を作っている間は何をしているかを出し、できたら知らせる。失敗したときは「できました」と言わない", async () => {
  const mock = {
    revision: 1,
    artifact: "モックアップ",
    content: "モックアップの画面を作成してください。",
    generatedAt: Date.now(),
  };
  let finish: (response: Response) => void = () => {};
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(reflectionResponseFixture()))
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  fireEvent.click(await screen.findByRole("radio", { name: "モックアップ" }));
  fireEvent.click(screen.getByRole("button", { name: "制作依頼文を作る" }));
  expect(
    await screen.findByText(
      "選んだ準備物と、チームの記録・調査の手順を AI に渡しています",
    ),
  ).toBeVisible();
  finish(
    Response.json(
      reflectionResponseFixture({
        prompt: mock,
        prompts: [mock],
        selectedArtifact: mock.artifact,
      }),
    ),
  );
  expect(await screen.findByText("制作依頼文ができました")).toBeVisible();
  // 別の欄を開いて戻ったら、前の知らせは残さない。
  fireEvent.click(screen.getByRole("button", { name: "次のアクションに戻る" }));
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  expect(
    await screen.findByRole("radio", { name: "モックアップ" }),
  ).toBeVisible();
  expect(screen.queryByText("制作依頼文ができました")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "作り直す" }));
  await screen.findByRole("alert");
  expect(screen.queryByText("制作依頼文ができました")).toBeNull();
  // 押した回数と成功・失敗を、機能の種類だけで数える。保存済みの読み込みは数えない。
  const aiEvents = vi
    .mocked(captureAnalyticsEvent)
    .mock.calls.filter(([event]) => event.startsWith("ai_"));
  expect(aiEvents).toEqual([
    ["ai_requested", { feature: "outcome-artifact" }],
    ["ai_finished", { feature: "outcome-artifact", result: "success" }],
    ["ai_requested", { feature: "outcome-artifact" }],
    ["ai_finished", { feature: "outcome-artifact", result: "failed" }],
  ]);
});
it("作った調査の手順は、ほかの入口へ移って戻っても消えず、作り直さない（ADR 0063）", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty()))
    .mockResolvedValueOnce(Response.json(reflectionResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "調査の手順を作る" }),
  );
  await screen.findByText(reflectionPlanFixture().method);
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "次のアクションに戻る" }));
  fireEvent.click(screen.getByRole("button", { name: "ほかの AI で形にする" }));
  fireEvent.click(screen.getByRole("button", { name: "次のアクションに戻る" }));
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  expect(screen.getByText(reflectionPlanFixture().method)).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "調査の手順を作る" }),
  ).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("保存済みの手順があるときの生成の失敗では、手順が残っていると伝える", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(reflectionResponseFixture()))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  fireEvent.change(await screen.findByRole("textbox", { name: "別の準備物" }), {
    target: { value: "進行台本" },
  });
  fireEvent.click(screen.getByRole("button", { name: "制作依頼文を作る" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "生成できませんでした。保存済みの手順は残っています。もう一度お試しください。",
  );
});
describe("AI で続ける", () => {
  it("目的と行き先を選ぶと、決定内容を入れた依頼文でその AI を開き、文もコピーする", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json(reflectionResponseFixture())),
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<OutcomeReflection roomId="room" />);
    fireEvent.click(
      screen.getByRole("button", { name: "ほかの AI で形にする" }),
    );
    fireEvent.click(
      await screen.findByRole("radio", { name: /事業計画のたたき台/ }),
    );
    const link = screen.getByRole("link", { name: /^ChatGPT で開く/ });
    const href = new URL(link.getAttribute("href") ?? "");
    expect(href.origin).toBe("https://chatgpt.com");
    const prompt = href.searchParams.get("q") ?? "";
    expect(prompt).toContain("空きコマに学び合う仲間と出会える勉強マッチ");
    expect(prompt).toContain("リーンキャンバス");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByText(/選んだ AI のサービスに渡ります/)).toBeVisible();
    fireEvent.click(link);
    expect(writeText).toHaveBeenCalledWith(prompt);
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_handoff_opened", {
      purpose: "business-plan",
      service: "chatgpt",
      delivery: "send",
    });
  });

  it("文を渡せない行き先では、コピーして開き、貼り付けるよう案内する", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json(reflectionResponseFixture())),
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<OutcomeReflection roomId="room" />);
    fireEvent.click(
      screen.getByRole("button", { name: "ほかの AI で形にする" }),
    );
    fireEvent.click(
      await screen.findByRole("radio", { name: /画面のたたき台/ }),
    );
    const link = screen.getByRole("link", { name: /^Stitch で開く/ });
    expect(link).toHaveAttribute("href", "https://stitch.google.com/");
    fireEvent.click(link);
    expect(
      await screen.findByText(
        "文をコピーしました。Stitch の入力欄に貼り付けてください。",
      ),
    ).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("スマートフォン向けの画面のたたき台"),
    );
  });

  it("制作依頼文ができたら、その文で ChatGPT などを開ける", async () => {
    const response = reflectionResponseFixture({
      selectedArtifact: "質問リスト",
      prompt: {
        revision: 1,
        artifact: "質問リスト",
        content: "質問リストを作成してください。",
        generatedAt: Date.now(),
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(response)));
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    render(<OutcomeReflection roomId="room" />);
    fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
    const link = await screen.findByRole("link", { name: /^Claude で開く/ });
    expect(link).toHaveAttribute(
      "href",
      `https://claude.ai/new?q=${encodeURIComponent("質問リストを作成してください。")}`,
    );
    fireEvent.click(link);
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_handoff_opened", {
      purpose: "artifact-brief",
      service: "claude",
      delivery: "fill",
    });
  });
});
it("共通手順の更新失敗では表示を保ち、再取得するまで版を自動で切り替えない", async () => {
  const next = reflectionResponseFixture({
    shared: reflectionSharedFixture({
      revision: 2,
      result: reflectionPlanFixture({ method: "別の調査方法" }),
    }),
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(reflectionResponseFixture()))
    .mockResolvedValueOnce(
      Response.json(
        {
          error: "共通の調査手順が更新されています。最新版を取得してください。",
        },
        { status: 409 },
      ),
    )
    .mockResolvedValueOnce(Response.json(next));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "調査条件を編集" }),
  );
  expect(
    screen.getByRole("textbox", { name: "誰の困りごとを調べたい？" }),
  ).toHaveFocus();
  fireEvent.change(
    screen.getByRole("textbox", { name: "誰の困りごとを調べたい？" }),
    { target: { value: "社会人" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "補足して手順を作る" }));
  fireEvent.click(screen.getByRole("button", { name: "共通の手順を更新する" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("最新版を取得");
  fireEvent.click(screen.getByRole("button", { name: "変更をやめる" }));
  expect(screen.getByText(reflectionPlanFixture().method)).toBeVisible();
  expect(screen.queryByText("別の調査方法")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "最新版を取得" }));
  await screen.findByText("別の調査方法");
});
it("閲覧権限を失った応答では保存済みの手順も隠す", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(reflectionResponseFixture()))
      .mockResolvedValueOnce(new Response(null, { status: 404 })),
  );
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  await screen.findByText(reflectionPlanFixture().method);
  fireEvent.click(screen.getByRole("button", { name: "最新版を取得" }));
  await screen.findByRole("alert");
  expect(
    screen.queryByText(reflectionPlanFixture().method),
  ).not.toBeInTheDocument();
});
it("別の準備物へ候補と同じ語を含む独自名を入力しても入力値を消さず送信できる", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(reflectionResponseFixture()))
    .mockResolvedValueOnce(
      Response.json(
        reflectionResponseFixture({
          selectedArtifact: "モックアップの操作説明",
          prompt: {
            revision: 1,
            artifact: "モックアップの操作説明",
            content: "操作説明を作成してください。",
            generatedAt: Date.now(),
          },
        }),
      ),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(screen.getByRole("button", { name: "調査の準備物を選ぶ" }));
  const customInput = await screen.findByRole("textbox", {
    name: "別の準備物",
  });
  fireEvent.change(customInput, { target: { value: "モックアップ" } });
  expect(customInput).toHaveValue("モックアップ");
  expect(screen.getByRole("radio", { name: "モックアップ" })).not.toBeChecked();
  fireEvent.change(customInput, {
    target: { value: "モックアップの操作説明" },
  });
  expect(customInput).toHaveValue("モックアップの操作説明");
  fireEvent.click(screen.getByRole("button", { name: "制作依頼文を作る" }));
  await screen.findByRole("button", { name: "依頼文をコピー" });
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    action: "artifact",
    revision: 1,
    artifact: "モックアップの操作説明",
  });
});
it("調査の手順では、チームで決めたことを畳まずに出し、手順を AI の提案として分け、最後の手順で調査済みではないと伝える", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(async () =>
        Response.json(reflectionResponseFixture()),
      ),
  );
  render(<OutcomeReflection roomId="room" />);
  fireEvent.click(
    screen.getByRole("button", { name: "AI で調査の手順を作る" }),
  );
  const decided = await screen.findByRole("region", {
    name: "チームで決めたこと",
  });
  for (const source of reflectionSharedFixture().sources.filter(
    (source) => source.scene === null,
  ))
    expect(within(decided).getByText(source.content)).toBeVisible();
  const proposal = screen.getByRole("region", { name: "AI の提案" });
  expect(
    within(proposal).getByRole("heading", { name: "AI の提案" }),
  ).toBeVisible();
  expect(
    within(proposal).getByText(reflectionPlanFixture().method),
  ).toBeVisible();
  const steps = within(proposal).getByRole("article", { name: "調査の手順" });
  expect(
    within(steps).queryByText("手順を読むだけでは、調査済みにはなりません。"),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  expect(
    within(screen.getByRole("article", { name: "調査の手順" })).getByText(
      "手順を読むだけでは、調査済みにはなりません。",
    ),
  ).toBeVisible();
});
