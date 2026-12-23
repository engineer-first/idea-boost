import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GUEST_IDENTITY_CHOICE_MESSAGE } from "../logic/guest-identity-message";
import { GuestEntryRefreshView } from "./guest-entry-refresh-view";

it("セッションが残る場合はログインへ戻さずホームから始める", () => {
  render(
    <GuestEntryRefreshView state="identity_unavailable" onRetry={vi.fn()} />,
  );
  expect(
    screen.getByRole("link", { name: "ホームから新しく始める" }),
  ).toHaveAttribute("href", "/home");
  expect(
    screen.queryByRole("link", { name: "始め方を選ぶ" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(GUEST_IDENTITY_CHOICE_MESSAGE),
  ).not.toBeInTheDocument();
});
