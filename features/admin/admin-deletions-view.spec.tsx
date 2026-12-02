import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { buildDataDeletionRecord } from "@/contracts/data-deletion.fixture";
import { AdminDeletionsView } from "./admin-deletions-view";

it("消したもの・理由・削除した人を記録ごとに表示し、期限切れには削除した人を出さない", () => {
  render(
    <AdminDeletionsView
      state="ready"
      nextHref="/admin/deletions?cursor=1"
      records={[
        buildDataDeletionRecord({ id: 2, target: "completed_room" }),
        buildDataDeletionRecord({
          id: 1,
          target: "progress_history",
          cause: "expired",
          requestedBy: null,
          requestedByEmail: null,
        }),
      ]}
    />,
  );
  const [, requested, expired] = screen.getAllByRole("row");
  expect(within(requested).getByText("完了ルームの見返し")).toBeInTheDocument();
  expect(within(requested).getByText("管理者による削除")).toBeInTheDocument();
  expect(
    within(requested).getByText("admin@example.co.jp"),
  ).toBeInTheDocument();
  expect(within(expired).getByText("進行記録")).toBeInTheDocument();
  expect(within(expired).getByText("保存期間の終了")).toBeInTheDocument();
  expect(within(expired).getByText("—")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "古い記録を見る" })).toHaveAttribute(
    "href",
    "/admin/deletions?cursor=1",
  );
});

it("記録が無いとき・権限が無いときを区別して伝える", () => {
  const { rerender } = render(
    <AdminDeletionsView state="ready" records={[]} nextHref={null} />,
  );
  expect(screen.getByText("削除の記録はまだありません。")).toBeInTheDocument();
  rerender(<AdminDeletionsView state="forbidden" />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "管理者の資格がありません",
  );
});

it("記録が画面を超えてもキーボードでスクロールできるよう、記録の領域に Tab で入れて名前が付いている", () => {
  render(<AdminDeletionsView state="ready" records={[]} nextHref={null} />);
  const region = screen.getByRole("main", { name: "削除の記録" });
  expect(region).toHaveAttribute("tabindex", "0");
});

it("ルームを共有成果の一覧と同じ表示 ID で出し、内部の ID はマウスを乗せたときだけ見せる。表示 ID の無い前からの記録は内部の ID で出す", () => {
  render(
    <AdminDeletionsView
      state="ready"
      nextHref={null}
      records={[
        buildDataDeletionRecord({
          id: 2,
          roomId: "48adc061-b573-482c-8f86-b17143a89d11",
          roomDisplayId: "440D0CB2",
        }),
        buildDataDeletionRecord({
          id: 1,
          roomId: "123e4567-e89b-42d3-a456-426614174000",
          roomDisplayId: null,
        }),
      ]}
    />,
  );
  const [header, current, old] = screen.getAllByRole("row");
  expect(within(header).getByText("ルーム")).toBeInTheDocument();
  const room = within(current).getByText("ルーム #440D0CB2");
  expect(room).toHaveAttribute("title", "48adc061-b573-482c-8f86-b17143a89d11");
  expect(current).not.toHaveTextContent("48adc061");
  expect(old).toHaveTextContent("123e4567-e89b-42d3-a456-426614174000");
});

it("狭い幅で横にスクロールする記録の表に、キーボードで入れて名前が付いている", () => {
  render(
    <AdminDeletionsView
      state="ready"
      nextHref={null}
      records={[buildDataDeletionRecord({ id: 1 })]}
    />,
  );
  const region = screen.getByRole("region", { name: "削除の記録の表" });
  expect(region).toHaveAttribute("tabindex", "0");
  expect(within(region).getByRole("table")).toBeInTheDocument();
});
