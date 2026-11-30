import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import { withFollowThroughFetch } from "@/contracts/outcome-follow-through.fixture";
import { CompletedRoomDetail } from "./completed-room-detail";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it.each([401, 404])(
  "詳細の%sは本人確認・保存期限の説明を表示する",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      withFollowThroughFetch(
        vi.fn().mockResolvedValue(Response.json({}, { status })),
      ),
    );
    render(<CompletedRoomDetail roomId={completedRoomFixture().roomId} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      status === 401
        ? "本人情報を確認できないため、成果を表示できません。成果を残したときと同じブラウザで開いてください。"
        : "保存期限が過ぎたか、この成果を閲覧できる本人ではありません。",
    );
    expect(alert).not.toHaveTextContent(/ログイン|Google|アカウント/);
  },
);
it("管理者が消した成果は、消したことと日付を出し、再取得を出さない", async () => {
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: "この成果は、管理者が削除しました。",
            reason: "deleted_by_admin",
            // 2026-12-01 10:00 JST
            deletedAt: Date.UTC(2026, 11, 1, 1),
          },
          { status: 410 },
        ),
      ),
    ),
  );
  render(<CompletedRoomDetail roomId={completedRoomFixture().roomId} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "この成果は、管理者が削除しました（2026年12月1日）。",
  );
  expect(
    screen.queryByRole("button", { name: "再取得" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "過去の成果の一覧へ" }),
  ).toBeInTheDocument();
});
it("場面を開いたときに管理者が消していたら、本文を隠して消したことを出す", async () => {
  const room = completedRoomFixture();
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(room))
        .mockResolvedValueOnce(
          Response.json(
            {
              error: "この成果は、管理者が削除しました。",
              reason: "deleted_by_admin",
              deletedAt: Date.UTC(2026, 11, 1, 1),
            },
            { status: 410 },
          ),
        ),
    ),
  );
  render(<CompletedRoomDetail roomId={room.roomId} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "検討の経緯を見る" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "この成果は、管理者が削除しました（2026年12月1日）。",
  );
  expect(screen.queryByText(room.idea)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "再取得" }),
  ).not.toBeInTheDocument();
});
it("404 のときは今までどおり再取得を出す", async () => {
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(
      vi.fn().mockResolvedValue(Response.json({}, { status: 404 })),
    ),
  );
  render(<CompletedRoomDetail roomId={completedRoomFixture().roomId} />);
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "再取得" })).toBeInTheDocument();
});
it.each([401, 404])(
  "場面の%sは本文と出力を隠し同じ説明を表示する",
  async (status) => {
    const room = completedRoomFixture();
    vi.stubGlobal(
      "fetch",
      withFollowThroughFetch(
        vi
          .fn()
          .mockResolvedValueOnce(Response.json(room))
          .mockResolvedValueOnce(Response.json({}, { status })),
      ),
    );
    render(<CompletedRoomDetail roomId={room.roomId} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "検討の経緯を見る" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      status === 401
        ? "本人情報を確認できないため、成果を表示できません。成果を残したときと同じブラウザで開いてください。"
        : "保存期限が過ぎたか、この成果を閲覧できる本人ではありません。",
    );
    expect(alert).not.toHaveTextContent(/ログイン|Google|アカウント/);
    expect(
      screen.queryByRole("button", { name: "成果をコピー" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "テキストを保存" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(room.idea)).not.toBeInTheDocument();
  },
);
const EXTERNAL_AI =
  /(chatgpt\.com|claude\.ai|gemini\.google\.com|perplexity\.ai|v0\.app|bolt\.new|stitch\.withgoogle\.com)/;
it.each([
  ["有効", true],
  ["無効（AI_FEATURES=disabled）", false],
])(
  "AI が%sの環境では、成果の AI（採用案を次に進める）を出す: %s",
  async (_label, aiFeatures) => {
    const shown = aiFeatures;
    const room = completedRoomFixture();
    const fetch = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL) =>
        String(input).includes("/reflection")
          ? Response.json({}, { status: 404 })
          : Response.json(room),
      );
    vi.stubGlobal("fetch", withFollowThroughFetch(fetch));
    render(
      <CompletedRoomDetail roomId={room.roomId} aiFeatures={aiFeatures} />,
    );
    await screen.findByText(room.idea);
    if (shown) {
      expect(
        await screen.findByRole("region", { name: "採用案を次に進める" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "AI で続ける" }),
      ).toBeInTheDocument();
    } else {
      expect(
        screen.queryByRole("region", { name: "採用案を次に進める" }),
      ).not.toBeInTheDocument();
      expect(
        await screen.findByRole("region", { name: "次の一歩" }),
      ).toBeInTheDocument();
      // 外部 AI へつなぐ「AI で続ける」と、そこから開く AI のリンクも出さない。
      expect(
        screen.queryByRole("button", { name: "AI で続ける" }),
      ).not.toBeInTheDocument();
      expect(
        screen
          .queryAllByRole("link")
          .filter((link) => EXTERNAL_AI.test(link.getAttribute("href") ?? "")),
      ).toEqual([]);
      expect(
        fetch.mock.calls.some(([input]) =>
          String(input).includes("/reflection"),
        ),
      ).toBe(false);
    }
  },
);
it("成果の操作を押しても「次の一歩」と「採用案を次に進める」の欄は1つのまま", async () => {
  const room = completedRoomFixture();
  const fetch = vi
    .fn()
    .mockImplementation(async (input: RequestInfo | URL) =>
      String(input).includes("/reflection")
        ? Response.json({}, { status: 404 })
        : Response.json(room),
    );
  vi.stubGlobal("fetch", withFollowThroughFetch(fetch));
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  render(<CompletedRoomDetail roomId={room.roomId} aiFeatures />);
  await screen.findByText(room.idea);
  await screen.findAllByRole("region", { name: "次の一歩" });
  await screen.findAllByRole("region", { name: "採用案を次に進める" });
  fireEvent.click(screen.getByRole("button", { name: "検討の経緯を見る" }));
  fireEvent.click(screen.getByRole("button", { name: "検討の経緯を見る" }));
  expect(
    await screen.findAllByRole("region", { name: "次の一歩" }),
  ).toHaveLength(1);
  expect(
    screen.getAllByRole("region", { name: "採用案を次に進める" }),
  ).toHaveLength(1);
  expect(
    error.mock.calls.some((args) => String(args[0]).includes("same key")),
  ).toBe(false);
  error.mockRestore();
});
