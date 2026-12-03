import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { buildAdminOverview } from "@/contracts/admin-overview.fixture";
import { presetPeriod } from "./admin-content";
import { AdminOverview } from "./admin-overview";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());
// 2026-03-31 23:30 JST（UTC では 3/31 14:30）。日本時間の「今日」で期間を作る。
const NOW = Date.parse("2026-03-31T23:30:00+09:00");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

function serveOverview(body = buildAdminOverview(), status = 200) {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get("/api/admin/overview", ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return HttpResponse.json(body, { status });
    }),
  );
  return queries;
}

describe("presetPeriod", () => {
  it("今日（日本時間）を終了日にして、日数分さかのぼる", () => {
    expect(presetPeriod(30, Date.parse("2026-03-31T00:30:00+09:00"))).toEqual({
      from: "2026-03-02",
      to: "2026-03-31",
    });
    expect(presetPeriod(7, NOW)).toEqual({
      from: "2026-03-25",
      to: "2026-03-31",
    });
  });
});

describe("管理の概要", () => {
  it("読み込み中を示したあと、直近30日の利用状況と意見の数を表示する", async () => {
    const queries = serveOverview();
    render(<AdminOverview />);
    expect(screen.getByRole("status")).toHaveTextContent("読み込んでいます");
    const rooms = await screen.findByRole("figure", { name: "使われたルーム" });
    expect(rooms).toHaveTextContent("12");
    expect(queries[0].get("from")).toBe("2026-03-02");
    expect(queries[0].get("to")).toBe("2026-03-31");
    expect(
      screen.getByRole("figure", { name: "アイデアまで決めたルーム" }),
    ).toHaveTextContent("9件（75%）");
    expect(
      screen.getByRole("figure", { name: "1ルームの平均参加人数" }),
    ).toHaveTextContent("4.6人");
    expect(
      screen.getByRole("figure", { name: "届いた意見" }),
    ).toHaveTextContent("7件");
    expect(screen.getByText(/14日以内に消える成果が2件/)).toBeInTheDocument();
    // 時間帯の棒グラフは表としても読める。
    expect(
      screen.getByRole("table", { name: "時間帯ごとのルーム数" }),
    ).toHaveTextContent("14時5");
  });

  it("期間を切り替えると、その期間で取り直す", async () => {
    const queries = serveOverview();
    render(<AdminOverview />);
    await screen.findByRole("figure", { name: "使われたルーム" });
    fireEvent.click(screen.getByRole("button", { name: "直近7日" }));
    await waitFor(() => expect(queries.at(-1)?.get("from")).toBe("2026-03-25"));
    expect(screen.getByRole("button", { name: "直近7日" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("成果も意見も閲覧できない人には、数字を出さず権限がないことを伝える", async () => {
    serveOverview(
      buildAdminOverview({
        permissions: {
          readSharedOutcomes: false,
          readFeedback: false,
          manageAccess: false,
        },
        usage: null,
        feedback: null,
      }),
    );
    render(<AdminOverview />);
    expect(
      await screen.findByText(/管理の権限がありません/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("figure", { name: "使われたルーム" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "CSV で書き出す" }),
    ).not.toBeInTheDocument();
  });

  it("運営が成果を読まない設定の環境では、件数と時間帯だけを出し、決定・人数・書き出しを出さない", async () => {
    serveOverview(buildAdminOverview({ outcomeContent: false }));
    render(<AdminOverview />);
    expect(
      await screen.findByRole("figure", { name: "使われたルーム" }),
    ).toHaveTextContent("12");
    expect(
      screen.getByText(/運営は成果の本文を見られない設定/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("table", { name: "時間帯ごとのルーム数" }),
    ).toBeInTheDocument();
    for (const name of ["アイデアまで決めたルーム", "1ルームの平均参加人数"])
      expect(screen.queryByRole("figure", { name })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "CSV で書き出す" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/14日以内に消える成果/)).not.toBeInTheDocument();
  });

  it("取得に失敗したら再試行でき、成功すると数字を表示する", async () => {
    let fail = true;
    server.use(
      http.get("/api/admin/overview", () =>
        fail
          ? HttpResponse.json({ error: "x" }, { status: 503 })
          : HttpResponse.json(buildAdminOverview()),
      ),
    );
    render(<AdminOverview />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("取得できませんでした");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
    expect(
      await screen.findByRole("figure", { name: "使われたルーム" }),
    ).toHaveTextContent("12");
  });

  it.each([
    [401, "ログインしてください。"],
    [400, "期間を確認してください。"],
  ])(
    "ログインや期間で断られた（%i）ときは、押しても変わらない再試行を出さない",
    async (status, message) => {
      serveOverview(buildAdminOverview(), status);
      render(<AdminOverview />);
      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(
        screen.queryByRole("button", { name: "再試行" }),
      ).not.toBeInTheDocument();
    },
  );
});

describe("成果の書き出し", () => {
  it("説明は、CSV と Markdown それぞれに入る中身を形式ごとに示す", async () => {
    serveOverview();
    render(<AdminOverview />);
    expect(
      await screen.findByText(
        "期間内の成果を、社内の報告書や表計算ソフトに貼れる形で保存します。CSV には決定した3つ（課題・問い・アイデア）が、Markdown には決定した3つと共有付箋が入ります。",
      ),
    ).toBeInTheDocument();
  });

  it("選んだ形式と期間で書き出し、ファイルとして保存させる", async () => {
    serveOverview();
    const formats: string[] = [];
    server.use(
      http.get("/api/admin/outcomes/export", ({ request }) => {
        const params = new URL(request.url).searchParams;
        formats.push(`${params.get("format")}:${params.get("from")}`);
        return new HttpResponse("ルーム名\r\n", {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition":
              'attachment; filename="idea-boost-outcomes-2026-03-02_2026-03-31.csv"',
          },
        });
      }),
    );
    const createObjectURL = vi.fn(() => "blob:export");
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }),
    );
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    render(<AdminOverview />);
    fireEvent.click(
      await screen.findByRole("button", { name: "CSV で書き出す" }),
    );
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(formats.at(-1)).toBe("csv:2026-03-02");
    expect(createObjectURL).toHaveBeenCalled();
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe(
      "idea-boost-outcomes-2026-03-02_2026-03-31.csv",
    );
    click.mockRestore();
  });

  it("件数が多すぎて書き出せないときは、理由を表示する", async () => {
    serveOverview();
    server.use(
      http.get("/api/admin/outcomes/export", () =>
        HttpResponse.json(
          { error: "書き出せるのは1回200件までです。期間を分けてください。" },
          { status: 422 },
        ),
      ),
    );
    render(<AdminOverview />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Markdown で書き出す" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "期間を分けてください",
    );
  });

  it("期間内に成果がないときは書き出しボタンを押せない", async () => {
    serveOverview(
      buildAdminOverview({
        usage: {
          ...(buildAdminOverview().usage as NonNullable<
            ReturnType<typeof buildAdminOverview>["usage"]
          >),
          rooms: 0,
          decidedRooms: 0,
        },
      }),
    );
    render(<AdminOverview />);
    expect(
      await screen.findByRole("button", { name: "CSV で書き出す" }),
    ).toBeDisabled();
  });

  it("期間の説明は、この環境の成果の保存期間に合わせる", async () => {
    serveOverview();
    const { rerender } = render(<AdminOverview retentionDays={30} />);
    expect(
      await screen.findByText(/成果は30日で消えるため/),
    ).toBeInTheDocument();
    rerender(<AdminOverview retentionDays={0} />);
    expect(
      screen.getByText(/成果は完了から24時間で消えるため/),
    ).toBeInTheDocument();
  });
});
