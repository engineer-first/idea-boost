import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSharedOutcome } from "@/contracts/shared-outcomes.fixture";
import { SharedOutcomes } from "./shared-outcomes";

const record = buildSharedOutcome({ expiresAt: Date.now() + 86400000 * 10 });

function serve(deleteStatus = 200) {
  const calls: Array<{ url: string; method: string }> = [];
  let deleted = false;
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url: input, method });
    if (method === "DELETE") {
      if (deleteStatus === 200) deleted = true;
      return Response.json(
        deleteStatus === 200 ? { deleted: true } : { error: "x" },
        { status: deleteStatus },
      );
    }
    if (input.includes("/history"))
      return Response.json({ entries: [], nextCursor: null });
    if (input === `/api/shared-outcomes/${record.roomId}`)
      return Response.json(record);
    return Response.json({
      outcomes: deleted ? [] : [record],
      nextCursor: null,
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

async function openDetail() {
  fireEvent.click(await screen.findByRole("link", { name: /相談ルーム/ }));
  await screen.findByRole("heading", { name: "決定した3項目" });
}

describe("共有成果の詳細からルームのデータを削除する", () => {
  it("管理者資格がない人には削除のボタンを出さない", async () => {
    serve();
    render(<SharedOutcomes />);
    await openDetail();
    expect(
      screen.queryByRole("button", { name: "このルームのデータを削除" }),
    ).not.toBeInTheDocument();
  });

  it("取り消せないことを確かめてから削除し、一覧へ戻って削除したことを伝える", async () => {
    const calls = serve();
    render(<SharedOutcomes canDelete />);
    await openDetail();
    fireEvent.click(
      screen.getByRole("button", { name: "このルームのデータを削除" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("取り消せません");
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        url: `/api/admin/rooms/${record.roomId}/data`,
        method: "DELETE",
      }),
    );
    expect(
      await screen.findByText("ルームのデータを削除しました。"),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("保存期間内の成果はありません。"),
    ).toBeInTheDocument();
  });

  it("やめるを押すと削除しない", async () => {
    const calls = serve();
    render(<SharedOutcomes canDelete />);
    await openDetail();
    fireEvent.click(
      screen.getByRole("button", { name: "このルームのデータを削除" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "やめる" }));
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it.each([
    [
      "やめる",
      () => fireEvent.click(screen.getByRole("button", { name: "やめる" })),
    ],
    [
      "Esc",
      () =>
        fireEvent.keyDown(document.activeElement ?? document.body, {
          key: "Escape",
        }),
    ],
  ])(
    "確認を%sで閉じると、削除のボタンにフォーカスが戻る",
    async (_label, close) => {
      serve();
      render(<SharedOutcomes canDelete />);
      await openDetail();
      const trigger = screen.getByRole("button", {
        name: "このルームのデータを削除",
      });
      trigger.focus();
      fireEvent.click(trigger);
      await screen.findByRole("alertdialog");
      close();
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(trigger).toHaveFocus());
    },
  );

  it("削除に失敗したら確認の中で理由を伝え、詳細に留まる", async () => {
    serve(503);
    render(<SharedOutcomes canDelete />);
    await openDetail();
    fireEvent.click(
      screen.getByRole("button", { name: "このルームのデータを削除" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "削除する" }));
    expect(await screen.findByText(/削除できませんでした/)).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("保存日数の設定に合わせて、保存期間の説明を出す", async () => {
    serve();
    render(<SharedOutcomes retentionDays={30} />);
    await screen.findByRole("link", { name: /相談ルーム/ });
    expect(screen.getByText(/最後の利用から30日/)).toBeInTheDocument();
  });
});
