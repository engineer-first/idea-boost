import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { GUEST_IDENTITY_CHOICE_MESSAGE } from "../logic/guest-identity-message";
import { GuestIdentityUnavailable } from "./guest-identity-unavailable";

it.each([
  "/login?next=%2Frooms%2Froom-id&guest_next=%2Fhome",
  "/login?next=%2Frooms%2Froom-id%2Fstart%3Fentry%3Dtoken%26tab%3Dtab-id&guest_next=%2Fhome",
])("ログイン先%sがある場合は選択リンクと補足を表示する", (loginHref) => {
  render(<GuestIdentityUnavailable loginHref={loginHref} />);
  expect(screen.getByRole("link", { name: "始め方を選ぶ" })).toHaveAttribute(
    "href",
    loginHref,
  );
  expect(screen.getByText(GUEST_IDENTITY_CHOICE_MESSAGE)).toBeInTheDocument();
  // 進む道は「始め方を選ぶ」の 1 つだけにする。
  expect(screen.getAllByRole("link")).toHaveLength(1);
});
