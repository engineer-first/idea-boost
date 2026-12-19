import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Hirame } from "./hirame";

const pupils = () =>
  Array.from(
    screen.getByTestId("hirame").querySelectorAll<SVGGElement>("[data-pupil]"),
  );

function runFramesImmediately() {
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
    run(0);
    return 0;
  });
}

describe("ひらめ", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("装飾として読み上げから外し、ふだんは瞳のある目を開けている", () => {
    render(<Hirame />);
    expect(screen.getByTestId("hirame")).toHaveAttribute("aria-hidden", "true");
    expect(pupils()).toHaveLength(2);
  });

  it("にっこりの間は、瞳の代わりに弧の目になる", () => {
    render(<Hirame mood="happy" />);
    expect(pupils()).toHaveLength(0);
  });

  it("カーソルの方を見る。さかさまのときも、画面で見てカーソルの方を見る", () => {
    runFramesImmediately();
    const { rerender } = render(<Hirame />);
    fireEvent.pointerMove(window, { clientX: 500, clientY: 0 });
    expect(pupils()[0].style.transform).toBe("translate(4.6px)");
    rerender(<Hirame upsideDown />);
    fireEvent.pointerMove(window, { clientX: 500, clientY: 0 });
    expect(pupils()[0].style.transform).toBe("translate(-4.6px)");
  });

  it("動きを減らす設定では、カーソルを追わない", () => {
    runFramesImmediately();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<Hirame />);
    fireEvent.pointerMove(window, { clientX: 500, clientY: 0 });
    expect(pupils()[0].style.transform).toBe("");
  });
});
