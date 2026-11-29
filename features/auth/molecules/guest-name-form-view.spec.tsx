import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { guestIdentityNotice } from "../logic/guest-identity-copy";
import { GuestNameFormView } from "./guest-name-form-view";

const language = vi.hoisted(() => ({ value: "ja" as "ja" | "en" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => language.value,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: language.value,
        messages: { app: language.value === "en" ? appEn : appJa },
        namespace: namespace as never,
      }),
  };
});

afterEach(() => {
  language.value = "ja";
});

// ゲストの記録が別の端末へ引き継がれないことを伝える文は、名前の欄の説明だけにある。
it.each([
  ["ja", guestIdentityNotice],
  [
    "en",
    "You can continue in this browser. Your guest identity will not carry over to another browser or device.",
  ],
] as const)(
  "名前の欄の説明で、ゲストの記録がこのブラウザに残ることを伝える（%s）",
  (locale, notice) => {
    language.value = locale;
    render(
      <GuestNameFormView
        name=""
        pending={false}
        error={null}
        onNameChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.getByText(notice)).toBeInTheDocument();
  },
);

it("15文字では案内せず16文字でエラーを示して開始を止める", () => {
  const props = {
    name: "あ".repeat(15),
    pending: false,
    error: null,
    onNameChange: vi.fn(),
    onSubmit: vi.fn(),
  };
  const { rerender } = render(<GuestNameFormView {...props} />);
  expect(screen.queryByText(/15文字以内/)).not.toBeInTheDocument();
  rerender(<GuestNameFormView {...props} name={"あ".repeat(16)} />);
  expect(screen.getByRole("alert")).toHaveTextContent("15文字以内");
  expect(screen.getByRole("button")).toBeDisabled();
});
