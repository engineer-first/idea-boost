import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import messages from "@/messages/ja/app.json";
import { type InviteStatusKind, inviteCopy } from "../logic/invite-copy";
import { InviteStatusView } from "./invite-status-view";

const headings: Record<InviteStatusKind, string> = {
  invalid: messages.invite.invalidHeading,
  not_found: messages.invite.notFoundHeading,
  ended: messages.invite.endedHeading,
  expired: messages.invite.expiredHeading,
  locked: messages.invite.lockedHeading,
  unavailable: messages.invite.unavailableHeading,
};
const kinds = Object.keys(headings) as InviteStatusKind[];
describe("InviteStatusView", () => {
  it.each(kinds)(
    "%s はホームリンクを表示し、再試行リンクは unavailable だけに表示する",
    (kind) => {
      const props =
        kind === "unavailable"
          ? ({ kind, retryHref: "/invite/ABC234" } as const)
          : { kind };
      render(<InviteStatusView {...props} />);
      expect(
        screen.getByRole("heading", { name: headings[kind] }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: inviteCopy.homeLabel }),
      ).toHaveAttribute("href", "/home");
      const retry = screen.queryByRole("link", { name: inviteCopy.retryLabel });
      if (kind === "unavailable") {
        expect(retry).toHaveAttribute("href", "/invite/ABC234");
      } else {
        expect(retry).not.toBeInTheDocument();
      }
    },
  );
});
