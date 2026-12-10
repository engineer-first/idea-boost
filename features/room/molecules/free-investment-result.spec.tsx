import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { FreeInvestmentResult } from "@/contracts/free-investment";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { FreeInvestmentResultPanel } from "./free-investment-result";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const members: ProtocolMember[] = [{ userId: A, name: "はな", color: "blue" }];
const result: FreeInvestmentResult = {
  presentationId: "55555555-5555-4555-8555-555555555555",
  budget: 20,
  closedAt: 1,
  totals: [
    {
      turnIndex: 0,
      presenterUserId: A,
      name: "はな",
      amount: 12,
      imageIds: [],
    },
    { turnIndex: 2, presenterUserId: B, name: "", amount: 5, imageIds: [] },
  ],
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <TooltipProvider>{children}</TooltipProvider>
);

describe("FreeInvestmentResultPanel", () => {
  it("発表を閉じた後も、案ごとの合計だけを見返せる。抜けた人の案も出す", () => {
    const onDismiss = vi.fn();
    render(
      <FreeInvestmentResultPanel
        result={result}
        members={members}
        onDismiss={onDismiss}
      />,
      { wrapper },
    );
    fireEvent.click(screen.getByRole("button", { name: "投資の結果" }));
    const dialog = screen.getByRole("dialog", { name: "投資の結果" });
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("はな");
    expect(rows[0]).toHaveTextContent("$12");
    expect(rows[1]).toHaveTextContent("抜けた人");
    expect(rows[1]).toHaveTextContent("$5");
    fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("どの案にも開かなかったときは、そう伝える", () => {
    render(
      <FreeInvestmentResultPanel
        result={{ ...result, totals: [] }}
        members={members}
        onDismiss={vi.fn()}
      />,
      { wrapper },
    );
    fireEvent.click(screen.getByRole("button", { name: "投資の結果" }));
    expect(screen.getByText("投資した案はありません")).toBeInTheDocument();
  });
});
