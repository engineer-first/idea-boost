import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SharingReactionDisplay } from "./sharing-reaction-display";
import {
  buildReactionSenders,
  buildSharingReactionDisplayFixture,
} from "./sharing-reaction-display.fixture";

describe("SharingReactionDisplay", () => {
  it.each([
    ["like", "いいね"],
    ["clap", "拍手"],
    ["surprised", "おお！"],
    ["insight", "なるほど"],
    ["question", "どうして？"],
  ] as const)(
    "受信した%sを対応する画像と読み上げ名で表示する",
    (kind, label) => {
      render(
        <SharingReactionDisplay
          reactions={buildSharingReactionDisplayFixture(1, [kind])}
        />,
      );
      const reaction = screen.getByRole("img", { name: label });
      const image = within(reaction).getByRole("presentation");
      expect(decodeURIComponent(image.getAttribute("src") ?? "")).toContain(
        `/reactions/${kind}-3d.webp`,
      );
    },
  );

  const [reaction] = buildSharingReactionDisplayFixture();
  const label = () => screen.getByTestId("reaction-label");

  it("1人の反応には名前を出し、1回のうちは数を出さない", () => {
    render(
      <SharingReactionDisplay
        reactions={[{ ...reaction, senders: buildReactionSenders(1, 1) }]}
      />,
    );
    expect(label()).toHaveTextContent(/^あおい$/);
  });

  it("連打した数を名前の横に出す", () => {
    render(
      <SharingReactionDisplay
        reactions={[
          { ...reaction, count: 12, senders: buildReactionSenders(1, 1) },
        ]}
      />,
    );
    expect(label()).toHaveTextContent("あおい×12");
  });

  it("複数人が合わさったら、名前の代わりに3人までの顔と残りの人数を出す", () => {
    render(
      <SharingReactionDisplay
        reactions={[
          { ...reaction, count: 6, senders: buildReactionSenders(6) },
        ]}
      />,
    );
    expect(screen.getAllByTestId("avatar")).toHaveLength(3);
    expect(label()).toHaveTextContent("+3×6");
  });

  it("送った人が退出していたら、名前を出さず反応だけを残す", () => {
    render(
      <SharingReactionDisplay reactions={[{ ...reaction, senders: [] }]} />,
    );
    expect(screen.getByRole("img", { name: "いいね" })).toBeVisible();
    expect(screen.queryByTestId("reaction-label")).not.toBeInTheDocument();
  });
});
