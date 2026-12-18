import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const discard = vi.hoisted(() => vi.fn());
vi.mock("@/lib/room-client/room-client", () => ({
  discardEarlyRoomSockets: discard,
}));

import { SignOutControl } from "./sign-out-control";

// 先に張った接続は張った本人のもの。同じタブで次の人が入っても引き継がせない。
it("ログアウトを送るとき、先に張ったルームの接続を捨てる", () => {
  render(<SignOutControl sessionKind="account" signOutAction={vi.fn()} />);
  const form = screen
    .getByRole("button", { name: "ログアウト" })
    .closest("form");
  if (!form) throw new Error("ログアウトのフォームが無い");
  fireEvent.submit(form);
  expect(discard).toHaveBeenCalledOnce();
});
