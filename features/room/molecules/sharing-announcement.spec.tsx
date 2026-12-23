import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { buildSharingState } from "@/contracts/room-protocol.fixture";
import { SharingAnnouncement } from "./sharing-announcement";

const [first, second] = buildSharingState().order;

describe("SharingAnnouncement の「パスする」を押した後のフォーカス", () => {
  it.each([
    {
      label: "番が次の人へ移りボタンが消えた",
      after: { member: second, isDisconnected: false },
    },
    {
      label: "送信中でボタンが押せなくなった",
      after: { member: first, isDisconnected: true, passDisabled: true },
    },
  ])("$label とき、中央の表示へフォーカスを移す", ({ after }) => {
    const onPass = () => {};
    const { rerender } = render(
      <TooltipProvider>
        <SharingAnnouncement member={first} isDisconnected onPass={onPass} />
      </TooltipProvider>,
    );
    const pass = screen.getByRole("button", { name: /をパスする$/ });
    pass.focus();
    fireEvent.click(pass);

    rerender(
      <TooltipProvider>
        <SharingAnnouncement {...after} onPass={onPass} />
      </TooltipProvider>,
    );

    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(
      screen.getByTestId("sharing-current-presenter"),
    );
  });

  it("パスを押していない人のフォーカスは、番が移っても動かさない", () => {
    const { rerender } = render(
      <TooltipProvider>
        <button type="button">ほかの操作</button>
        <SharingAnnouncement member={first} isDisconnected onPass={() => {}} />
      </TooltipProvider>,
    );
    const other = screen.getByRole("button", { name: "ほかの操作" });
    other.focus();

    rerender(
      <TooltipProvider>
        <button type="button">ほかの操作</button>
        <SharingAnnouncement member={second} onPass={() => {}} />
      </TooltipProvider>,
    );

    expect(document.activeElement).toBe(other);
  });
});

describe("SharingAnnouncement の右の操作を押した後のフォーカス", () => {
  it.each([
    {
      label: "「次の人へ」を押して「自分の番に戻す」に替わった",
      before: "次の人へ",
      after: "自分の番に戻す",
    },
    {
      label: "「自分の番に戻す」を押して「次の人へ」に戻った",
      before: "自分の番に戻す",
      after: "次の人へ",
    },
  ])("$label とき、中央の表示へフォーカスを移す", ({ before, after }) => {
    const action = (name: string) => (
      <button key={name} type="button">
        {name}
      </button>
    );
    const { rerender } = render(
      <SharingAnnouncement member={first} action={action(before)} />,
    );
    const pressed = screen.getByRole("button", { name: before });
    pressed.focus();
    fireEvent.click(pressed);

    rerender(<SharingAnnouncement member={second} action={action(after)} />);

    expect(document.activeElement).toBe(
      screen.getByTestId("sharing-current-presenter"),
    );
  });

  it("押した操作が残っている間は、フォーカスを動かさない", () => {
    const { rerender } = render(
      <SharingAnnouncement
        member={first}
        action={<button type="button">次の人へ</button>}
      />,
    );
    const pressed = screen.getByRole("button", { name: "次の人へ" });
    pressed.focus();
    fireEvent.click(pressed);

    rerender(
      <SharingAnnouncement
        member={first}
        reactions={null}
        action={<button type="button">次の人へ</button>}
      />,
    );

    expect(document.activeElement).toBe(pressed);
  });
});

describe("SharingAnnouncement の中のリアクション", () => {
  it("ボタンの上では、名前付きのカーソルを配信しない範囲にする", () => {
    render(
      <SharingAnnouncement
        member={first}
        reactions={<button type="button">拍手を送る</button>}
      />,
    );
    expect(
      screen
        .getByRole("button", { name: "拍手を送る" })
        .closest("[data-cursor-private='true']"),
    ).not.toBeNull();
  });
});

describe("広い画面の札", () => {
  it("ひらめを乗せず、発表者と今することだけを出す", () => {
    render(<SharingAnnouncement member={first} />);
    const card = screen.getByTestId("sharing-current-presenter");
    expect(screen.queryByTestId("hirame")).not.toBeInTheDocument();
    expect(card).toHaveTextContent("話を聞いて、リアクションを送ろう");
  });

  it("発表者の接続が切れても、同じ札に知らせと「パスする」を出す", () => {
    render(
      <SharingAnnouncement member={first} isDisconnected onPass={() => {}} />,
    );
    const card = screen.getByTestId("sharing-current-presenter");
    expect(card).toHaveTextContent("接続が切れています");
    expect(card).toContainElement(
      screen.getByRole("button", { name: /をパスする$/ }),
    );
  });
});
