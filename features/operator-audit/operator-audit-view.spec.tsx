import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildOperatorAuditEntry } from "@/contracts/operator-audit.fixture";
import { OperatorAuditView } from "./operator-audit-view";

describe("OperatorAuditView", () => {
  it("記録ごとに、誰が・何を・どのルームか誰に対して行ったかを表示する", () => {
    render(
      <OperatorAuditView
        entries={[
          buildOperatorAuditEntry({
            id: 2,
            action: "access:grant",
            actorEmail: "manager@example.test",
            permission: "feedback:read",
            targetUserId: "22222222-2222-4222-8222-222222222222",
            targetEmail: "reader@example.test",
          }),
          buildOperatorAuditEntry({
            id: 1,
            action: "shared_outcomes:read",
            actorEmail: "reader@example.test",
            roomId: "0f0e0d0c-0b0a-4000-8000-000000000001",
            roomDisplayId: "440D0CB2",
          }),
          buildOperatorAuditEntry({
            id: 0,
            action: "progress_history:read",
            roomId: "0f0e0d0c-0b0a-4000-8000-000000000002",
          }),
        ]}
        nextHref={null}
      />,
    );
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("manager@example.test");
    expect(rows[0]).toHaveTextContent("権限の付与");
    expect(rows[0]).toHaveTextContent("reader@example.test");
    expect(rows[0]).toHaveTextContent("意見の閲覧");
    expect(rows[1]).toHaveTextContent("成果の詳細を閲覧");
    // 共有成果の一覧と同じ表示 ID で出し、内部の ID はマウスを乗せたときだけ見せる。
    expect(rows[1]).toHaveTextContent("ルーム #440D0CB2");
    expect(rows[1]).not.toHaveTextContent("0f0e0d0c");
    expect(screen.getByText("ルーム #440D0CB2")).toHaveAttribute(
      "title",
      "0f0e0d0c-0b0a-4000-8000-000000000001",
    );
    // 表示 ID を持たない前からの記録は、内部の ID のまま出す。
    expect(rows[2]).toHaveTextContent(
      "ルーム 0f0e0d0c-0b0a-4000-8000-000000000002",
    );
  });

  it("記録が無いときは空の案内を出し、続きがあるときだけ古い記録へのリンクを出す", () => {
    const { rerender } = render(
      <OperatorAuditView entries={[]} nextHref={null} />,
    );
    expect(screen.getByText("保持期間内の記録はありません。")).toBeVisible();
    expect(screen.queryByRole("link", { name: "さらに古い記録" })).toBeNull();
    rerender(
      <OperatorAuditView
        entries={[buildOperatorAuditEntry()]}
        nextHref="/admin/audit?cursor=1"
      />,
    );
    expect(
      screen.getByRole("link", { name: "さらに古い記録" }),
    ).toHaveAttribute("href", "/admin/audit?cursor=1");
  });

  it("記録が画面を超えてもキーボードでスクロールできるよう、記録の領域に Tab で入れて名前が付いている", () => {
    render(
      <OperatorAuditView
        entries={[buildOperatorAuditEntry()]}
        nextHref={null}
      />,
    );
    const region = screen.getByRole("main", { name: "運営の閲覧記録" });
    expect(region).toHaveAttribute("tabindex", "0");
  });
  it("狭い幅で横にスクロールする記録の表に、キーボードで入れて名前が付いている", () => {
    render(
      <OperatorAuditView
        entries={[buildOperatorAuditEntry()]}
        nextHref={null}
      />,
    );
    const region = screen.getByRole("region", { name: "運営の閲覧記録の表" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByRole("table")).toBeInTheDocument();
  });
});
