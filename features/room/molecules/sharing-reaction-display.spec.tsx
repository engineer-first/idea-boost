import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SharingReactionDisplay } from "./sharing-reaction-display";
import { buildSharingReactionDisplayFixture } from "./sharing-reaction-display.fixture";

const pictures = () =>
  Array.from(document.querySelectorAll<HTMLImageElement>("[data-sprite]"));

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
          reactions={buildSharingReactionDisplayFixture(1, { kinds: [kind] })}
        />,
      );
      const reaction = screen.getByRole("img", { name: label });
      const image = within(reaction).getByRole("presentation");
      expect(decodeURIComponent(image.getAttribute("src") ?? "")).toContain(
        `/reactions/${kind}-3d.webp`,
      );
    },
  );

  it("連打した回数だけ絵を並べ、読み上げは1度だけにする", () => {
    render(
      <SharingReactionDisplay
        reactions={buildSharingReactionDisplayFixture(1, { count: 5 })}
      />,
    );
    expect(pictures()).toHaveLength(5);
    expect(screen.getAllByRole("img", { name: "いいね" })).toHaveLength(1);
  });

  it("どれだけ届いても、名前も回数も文字で出さない", () => {
    render(
      <SharingReactionDisplay
        reactions={buildSharingReactionDisplayFixture(40, { count: 6 })}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(/^$/);
    expect(screen.queryByTestId("avatar")).not.toBeInTheDocument();
  });

  it("枠を渡すと、画面全体ではなくその中に浮かべる", () => {
    const frame = document.createElement("div");
    document.body.append(frame);
    const reactions = buildSharingReactionDisplayFixture(1);
    const { rerender } = render(
      <SharingReactionDisplay container={null} reactions={reactions} />,
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    rerender(
      <SharingReactionDisplay container={frame} reactions={reactions} />,
    );
    expect(within(frame).getByRole("status")).toBeInTheDocument();
    frame.remove();
  });

  it("数を増やせない分を、絵の大きさで出す", () => {
    render(
      <SharingReactionDisplay
        reactions={buildSharingReactionDisplayFixture(40, { count: 6 })}
      />,
    );
    expect(pictures()).toHaveLength(18);
    for (const picture of pictures())
      expect(Number(picture.style.scale)).toBeGreaterThan(1.2);
  });
});
