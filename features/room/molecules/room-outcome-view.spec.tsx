import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { nextStepFixture } from "@/contracts/outcome-follow-through.fixture";
import { createOutcomePng } from "../logic/outcome-png";
import { RoomOutcomeView } from "./room-outcome-view";

vi.mock("../logic/outcome-png", () => ({
  createOutcomePng: vi.fn(),
}));

const createOutcomePngMock = vi.mocked(createOutcomePng);

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

it("再コピーを待つ間は前の成功を消し、コピーと保存の二重操作を防ぐ", async () => {
  let complete!: () => void;
  const writeText = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  await screen.findByText(/コピーしました/);
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  expect(screen.queryByText(/コピーしました/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /コピー中/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: "テキストを保存" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /コピー中/ }));
  expect(writeText).toHaveBeenCalledTimes(2);
  await act(async () => complete());
  expect(screen.getByRole("status")).toHaveTextContent(/コピーしました/);
  // 持ち出せた回数を形式ごとに数える。成果の文は送らない。
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("outcome_exported", {
    format: "copy",
  });
});

it.each(["connected", "authorized"] as const)(
  "%s の失効後に復旧しても以前の保存・コピー結果を再表示しない",
  async (availability) => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    const props = { outcome: { issue: "課題", hmw: "問い", idea: "案" } };
    const view = render(
      <RoomOutcomeView {...props} {...{ [availability]: true }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
    await screen.findByText(/コピーしました/);
    view.rerender(
      <RoomOutcomeView {...props} {...{ [availability]: false }} />,
    );
    view.rerender(<RoomOutcomeView {...props} {...{ [availability]: true }} />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  },
);

it("失効したコピーの応答を待たず再試行でき、旧応答は新しい操作に影響しない", async () => {
  const completes: Array<() => void> = [];
  const writeText = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        completes.push(resolve);
      }),
  );
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  const success = vi.fn();
  const props = {
    outcome: { issue: "課題", hmw: "問い", idea: "案" },
    onExportSuccess: success,
  };
  const view = render(<RoomOutcomeView {...props} connected />);
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  view.rerender(<RoomOutcomeView {...props} connected={false} />);
  view.rerender(<RoomOutcomeView {...props} connected />);
  expect(screen.getByRole("button", { name: "成果をコピー" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  await act(async () => completes[0]());
  expect(screen.getByRole("button", { name: /コピー中/ })).toBeDisabled();
  expect(success).not.toHaveBeenCalled();
  await act(async () => completes[1]());
  expect(success).toHaveBeenCalledOnce();
  expect(screen.getByRole("status")).toHaveTextContent(/コピーしました/);
});

it("成果の持ち帰り前から感想を開け、コピー結果を先に確定して案内を予約する", async () => {
  const open = vi.fn(),
    schedulePrompt = vi.fn(),
    cancelPrompt = vi.fn();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected
      onBackToBoard={() => {}}
      onOpenFeedback={open}
      onExportSuccess={schedulePrompt}
      onExportFailure={cancelPrompt}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "フィードバック" }));
  expect(open).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  await screen.findByText(/コピーしました/);
  expect(schedulePrompt).toHaveBeenCalledOnce();
  writeText.mockRejectedValueOnce(new Error("denied"));
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  expect(cancelPrompt).toHaveBeenCalledOnce();
  await waitFor(() => expect(cancelPrompt).toHaveBeenCalledTimes(2));
  expect(schedulePrompt).toHaveBeenCalledOnce();
});

it("コピー応答を待つ間に切断したら案内を予約しない", async () => {
  let complete!: () => void;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    },
  });
  const schedulePrompt = vi.fn();
  const props = {
    outcome: { issue: "課題", hmw: "問い", idea: "案" },
    onBackToBoard: vi.fn(),
    onExportSuccess: schedulePrompt,
  };
  const view = render(<RoomOutcomeView {...props} connected />);
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  view.rerender(<RoomOutcomeView {...props} connected={false} />);
  complete();
  await waitFor(() =>
    expect(screen.queryByText(/コピーしました/)).not.toBeInTheDocument(),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(schedulePrompt).not.toHaveBeenCalled();
});

it("保存開始に失敗したら案内を取り消し、画面に失敗を示す", () => {
  const original = URL.createObjectURL;
  URL.createObjectURL = vi.fn(() => {
    throw new Error("unavailable");
  });
  const schedulePrompt = vi.fn(),
    cancelPrompt = vi.fn();
  try {
    render(
      <RoomOutcomeView
        outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
        connected
        onBackToBoard={vi.fn()}
        onExportSuccess={schedulePrompt}
        onExportFailure={cancelPrompt}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "テキストを保存" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "保存を開始できませんでした",
    );
    expect(cancelPrompt).toHaveBeenCalledOnce();
    expect(schedulePrompt).not.toHaveBeenCalled();
  } finally {
    URL.createObjectURL = original;
  }
});

it("コピー後の保存失敗では前の成功表示を残さない", async () => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
  const original = URL.createObjectURL;
  URL.createObjectURL = vi.fn(() => {
    throw new Error("unavailable");
  });
  try {
    render(
      <RoomOutcomeView
        outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
        connected
        onBackToBoard={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
    await screen.findByText(/コピーしました/);
    fireEvent.click(screen.getByRole("button", { name: "テキストを保存" }));
    expect(screen.queryByText(/コピーしました/)).not.toBeInTheDocument();
  } finally {
    URL.createObjectURL = original;
  }
});

it("完了直後は本人の保持期間と混同せず成果の保存期限を案内する", () => {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected
    />,
  );
  expect(screen.getByText(/保存期限は完了から180日間です。/)).toBeVisible();
  expect(screen.queryByText(/完了後30日間見返せます/)).not.toBeInTheDocument();
});

it("PNGを生成してダウンロードできる", async () => {
  const outcome = {
    issue: "課題",
    hmw: "問い",
    idea: "アイデア",
  };

  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  createOutcomePngMock.mockReset();
  createOutcomePngMock.mockResolvedValue(
    new Blob(["png"], { type: "image/png" }),
  );

  URL.createObjectURL = vi.fn(() => "blob:outcome.png");
  URL.revokeObjectURL = vi.fn();

  let downloadedFilename = "";

  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      downloadedFilename = this.download;
    });

  try {
    render(<RoomOutcomeView outcome={outcome} connected />);

    fireEvent.click(screen.getByRole("button", { name: "PNGで保存" }));

    await waitFor(() => {
      expect(downloadedFilename).toMatch(
        /^idea-boost-outcome-\d{4}-\d{2}-\d{2}\.png$/,
      );
    });

    expect(createOutcomePngMock).toHaveBeenCalledWith(outcome, "ja");
    expect(click).toHaveBeenCalledOnce();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("outcome_exported", {
      format: "png",
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "ダウンロードを開始しました",
    );
  } finally {
    click.mockRestore();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});

it("PNG生成に失敗しても再試行できる", async () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  createOutcomePngMock.mockReset();
  createOutcomePngMock
    .mockRejectedValueOnce(new Error("Canvas unavailable"))
    .mockResolvedValueOnce(new Blob(["png"], { type: "image/png" }));

  URL.createObjectURL = vi.fn(() => "blob:outcome.png");
  URL.revokeObjectURL = vi.fn();

  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});

  try {
    render(
      <RoomOutcomeView
        outcome={{ issue: "課題", hmw: "問い", idea: "アイデア" }}
        connected
      />,
    );

    const button = screen.getByRole("button", { name: "PNGで保存" });

    fireEvent.click(button);

    await screen.findByRole("alert");

    expect(button).toBeEnabled();
    expect(createOutcomePngMock).toHaveBeenCalledTimes(1);

    fireEvent.click(button);

    await waitFor(() => {
      expect(click).toHaveBeenCalledOnce();
    });

    expect(createOutcomePngMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent(
      "ダウンロードを開始しました",
    );
  } finally {
    click.mockRestore();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});

it("PNG生成中に閲覧権限が失効したら古いPNGを保存しない", async () => {
  let complete!: (blob: Blob) => void;

  createOutcomePngMock.mockReset();
  createOutcomePngMock.mockImplementationOnce(
    () =>
      new Promise<Blob>((resolve) => {
        complete = resolve;
      }),
  );

  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});

  const success = vi.fn();

  const props = {
    outcome: {
      issue: "課題",
      hmw: "問い",
      idea: "アイデア",
    },
    onExportSuccess: success,
  };

  const view = render(<RoomOutcomeView {...props} connected />);

  fireEvent.click(screen.getByRole("button", { name: "PNGで保存" }));

  expect(screen.getByRole("button", { name: "PNGを生成中…" })).toBeDisabled();

  view.rerender(<RoomOutcomeView {...props} connected={false} />);
  view.rerender(<RoomOutcomeView {...props} connected />);

  await act(async () => {
    complete(new Blob(["png"], { type: "image/png" }));
  });

  expect(click).not.toHaveBeenCalled();
  expect(success).not.toHaveBeenCalled();

  click.mockRestore();
});

it("PNG保存後は5秒間保存済みと表示し、その後元に戻る", async () => {
  let complete!: (blob: Blob) => void;

  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  createOutcomePngMock.mockReset();
  createOutcomePngMock.mockImplementationOnce(
    () =>
      new Promise<Blob>((resolve) => {
        complete = resolve;
      }),
  );

  URL.createObjectURL = vi.fn(() => "blob:outcome.png");
  URL.revokeObjectURL = vi.fn();

  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});

  vi.useFakeTimers();

  const view = render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "アイデア" }}
      connected
    />,
  );

  try {
    fireEvent.click(screen.getByRole("button", { name: "PNGで保存" }));

    expect(screen.getByRole("button", { name: "PNGを生成中…" })).toBeDisabled();

    await act(async () => {
      complete(new Blob(["png"], { type: "image/png" }));
    });

    expect(screen.getByRole("button", { name: "保存済み" })).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4999);
    });

    expect(screen.getByRole("button", { name: "保存済み" })).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    expect(screen.getByRole("button", { name: "PNGで保存" })).toBeVisible();
  } finally {
    view.unmount();
    click.mockRestore();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.useRealTimers();
  }
});

it("決めた次の一歩を、テキストの保存とコピーの文の次に試すことに入れる", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  const blobs: Blob[] = [];
  const original = URL.createObjectURL;
  URL.createObjectURL = vi.fn((blob: Blob) => {
    blobs.push(blob);
    return "blob:outcome";
  });
  const line =
    "次に試すこと\n・12月7日(月)になったら、山田が同じ学部の 5 人に、最近の空きコマをどう過ごしたか聞く（まだ）\n";
  try {
    render(
      <RoomOutcomeView
        outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
        connected
        nextSteps={[nextStepFixture()]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
    await screen.findByText(/コピーしました/);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining(line));
    fireEvent.click(screen.getByRole("button", { name: "テキストを保存" }));
    expect(await blobs[0].text()).toContain(line);
  } finally {
    URL.createObjectURL = original;
  }
});

function renderWithSections() {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected
      mockup={<section aria-label="画面案の区画">モック</section>}
      followThrough={<section aria-label="次の一歩">次の一歩</section>}
      reflection={<section aria-label="AI の区画">AI</section>}
    />,
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});
function stubMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
function follows(before: HTMLElement, after: HTMLElement) {
  return Boolean(
    before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

it("上から アイデア → モックアップ の段に並べ、道しるべも同じ順にする", () => {
  renderWithSections();
  const [idea] = screen.getAllByText("案");
  const mockup = screen.getByLabelText("画面案の区画");
  expect(follows(idea, mockup)).toBe(true);
  const nav = screen.getByRole("navigation", { name: "成果の進め方" });
  const names = ["アイデア", "画面案"];
  const buttons = within(nav).getAllByRole("button");
  expect(buttons).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    expect(buttons[index]).toHaveAccessibleName(name);
});

it("次の一歩と AI の道具は、段の下の折りたたみに入れる（消さない）。開いたことは覚えておく", () => {
  renderWithSections();
  const tools = screen.getByText("次の一歩と検証の道具").closest("details");
  expect(tools).not.toBeNull();
  expect(tools).not.toHaveAttribute("open");
  expect(tools).toContainElement(screen.getByLabelText("次の一歩"));
  expect(tools).toContainElement(screen.getByLabelText("AI の区画"));
  expect(
    follows(screen.getByLabelText("画面案の区画"), tools as HTMLElement),
  ).toBe(true);
  (tools as HTMLDetailsElement).open = true;
  fireEvent(tools as HTMLElement, new Event("toggle"));
  cleanup();
  renderWithSections();
  expect(
    screen.getByText("次の一歩と検証の道具").closest("details"),
  ).toHaveAttribute("open");
});

it("道しるべを押すと、その段へなめらかに動き、着いた段にフォーカスと目印を付ける", () => {
  stubMotion(false);
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  renderWithSections();
  const nav = screen.getByRole("navigation", { name: "成果の進め方" });
  fireEvent.click(within(nav).getByRole("button", { name: "画面案" }));
  const target = scrollIntoView.mock.contexts[0] as HTMLElement;
  expect(target).toContainElement(screen.getByLabelText("画面案の区画"));
  expect(scrollIntoView).toHaveBeenCalledWith({
    behavior: "smooth",
    block: "start",
  });
  expect(target).toHaveFocus();
  expect(target).toHaveAttribute("data-arrived", "true");
});

it("動きを減らす設定では、道しるべを押しても動きなしでその段へ移る", () => {
  stubMotion(true);
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  renderWithSections();
  const nav = screen.getByRole("navigation", { name: "成果の進め方" });
  fireEvent.click(within(nav).getByRole("button", { name: "画面案" }));
  expect(scrollIntoView).toHaveBeenCalledWith({
    behavior: "auto",
    block: "start",
  });
  expect(scrollIntoView.mock.contexts[0]).toContainElement(
    screen.getByLabelText("画面案の区画"),
  );
});

it("スクロールで見えている段を、道しるべの現在地にする", () => {
  let report: IntersectionObserverCallback = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        report = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  renderWithSections();
  const nav = screen.getByRole("navigation", { name: "成果の進め方" });
  const mockup = screen.getByLabelText("画面案の区画")
    .parentElement as HTMLElement;
  act(() =>
    report(
      [
        {
          target: mockup,
          isIntersecting: true,
          intersectionRatio: 0.6,
        } as unknown as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    ),
  );
  expect(within(nav).getByRole("button", { name: "画面案" })).toHaveAttribute(
    "aria-current",
    "step",
  );
  expect(
    within(nav).getByRole("button", { name: "アイデア" }),
  ).not.toHaveAttribute("aria-current");
});

it("段が 1 つだけのときは、道しるべを出さない", () => {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected
    />,
  );
  expect(
    screen.queryByRole("navigation", { name: "成果の進め方" }),
  ).not.toBeInTheDocument();
});

it("一般的な次の一歩の案内は、渡したときだけ止められる", () => {
  const view = render(
    <RoomOutcomeView outcome={{ issue: "課題", hmw: "問い", idea: "案" }} />,
  );
  expect(screen.getByRole("heading", { name: "次に試すこと" })).toBeVisible();
  view.rerender(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      nextStepsHint={false}
    />,
  );
  expect(screen.queryByRole("heading", { name: "次に試すこと" })).toBeNull();
});

it("1 人で決めた成果は、見出しで「チーム」と言わない（ADR 0037 の 1 人の例外）", () => {
  const view = render(
    <RoomOutcomeView outcome={{ issue: "課題", hmw: "問い", idea: "案" }} />,
  );
  expect(
    screen.getByRole("heading", { level: 1, name: "チームで決めた成果" }),
  ).toBeInTheDocument();
  view.rerender(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案", solo: true }}
    />,
  );
  expect(
    screen.getByRole("heading", { level: 1, name: "決めた成果" }),
  ).toBeInTheDocument();
});

it("採用したアイデアを 1 度だけ大きく出し、すぐ下に保存・共有、その下に課題と問いを置く", () => {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題A", hmw: "問いB", idea: "案C" }}
      connected
    />,
  );
  const idea = screen.getByText("案C");
  const copy = screen.getByRole("button", { name: "成果をコピー" });
  const issue = screen.getByText("課題A");
  const follows = Node.DOCUMENT_POSITION_FOLLOWING;
  expect(idea.compareDocumentPosition(copy) & follows).toBeTruthy();
  expect(copy.compareDocumentPosition(issue) & follows).toBeTruthy();
  expect(screen.getByText("問いB")).toBeInTheDocument();
});

it("決定のはんこは絵として見せ、読み上げは見出しの「採用したアイデア」1 回にする", () => {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題A", hmw: "問いB", idea: "案C" }}
      connected
    />,
  );
  expect(
    screen.getByRole("heading", { name: "採用したアイデア" }),
  ).toBeVisible();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
