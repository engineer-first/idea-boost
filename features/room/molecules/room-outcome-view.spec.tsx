import {
  act,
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
      followThrough={<section aria-label="次の一歩">次の一歩</section>}
      reflection={<section aria-label="AI の区画">AI</section>}
    />,
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
});
function stubMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

it("AI の区画は、決めたアイデアのすぐ後、次の一歩より前に並ぶ", () => {
  renderWithSections();
  expect(
    screen
      .getByLabelText("AI の区画")
      .compareDocumentPosition(screen.getByLabelText("次の一歩")) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it("PRD の区画があれば、AI の区画の後・次の一歩の前に置き、道しるべにも段を足す", () => {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected
      followThrough={<section aria-label="次の一歩">次の一歩</section>}
      reflection={<section aria-label="AI の区画">AI</section>}
      prd={<section aria-label="PRD の区画">PRD</section>}
    />,
  );
  const prd = screen.getByLabelText("PRD の区画");
  expect(
    screen.getByLabelText("AI の区画").compareDocumentPosition(prd) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    prd.compareDocumentPosition(screen.getByLabelText("次の一歩")) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const nav = screen.getByRole("navigation", { name: "成果の進め方" });
  const names = ["アイデア", "AI で形にする", "PRD", "次の一歩", "保存・共有"];
  const buttons = within(nav).getAllByRole("button");
  expect(buttons).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    expect(buttons[index]).toHaveAccessibleName(name);
});

it("進め方の道しるべに、ある段だけを上から順に並べる", () => {
  renderWithSections();
  const nav = screen.getByRole("navigation", { name: "成果の進め方" });
  const names = ["アイデア", "AI で形にする", "次の一歩", "保存・共有"];
  const buttons = within(nav).getAllByRole("button");
  expect(buttons).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    expect(buttons[index]).toHaveAccessibleName(name);
});

it("道しるべを押すと、その段へなめらかに動き、着いた段にフォーカスと目印を付ける", () => {
  stubMotion(false);
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  renderWithSections();
  const nav = screen.getByRole("navigation", { name: "成果の進め方" });
  fireEvent.click(within(nav).getByRole("button", { name: "次の一歩" }));
  const target = scrollIntoView.mock.contexts[0] as HTMLElement;
  expect(target).toContainElement(screen.getByLabelText("次の一歩"));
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
  fireEvent.click(within(nav).getByRole("button", { name: "AI で形にする" }));
  expect(scrollIntoView).toHaveBeenCalledWith({
    behavior: "auto",
    block: "start",
  });
  expect(scrollIntoView.mock.contexts[0]).toContainElement(
    screen.getByLabelText("AI の区画"),
  );
});

it("AI を使えない環境（AI の区画が無い）では、道しるべに AI の段を出さない", () => {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected
    />,
  );
  expect(
    screen.queryByRole("button", { name: "AI で形にする" }),
  ).not.toBeInTheDocument();
});

it("ログインから戻ったときなど、アドレスの step の段へ移り、印をアドレスから外す", async () => {
  stubMotion(false);
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  window.history.replaceState(null, "", "/completed-rooms/room?step=prd&x=1");
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected
      prd={<section aria-label="PRD の区画">PRD</section>}
    />,
  );
  await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
  expect(scrollIntoView.mock.contexts[0]).toContainElement(
    screen.getByLabelText("PRD の区画"),
  );
  expect(window.location.search).toBe("?x=1");
  window.history.replaceState(null, "", "/");
});
