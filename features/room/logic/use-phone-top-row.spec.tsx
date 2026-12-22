import { render } from "@testing-library/react";
import { useRef } from "react";
import { expect, it, vi } from "vitest";
import { usePhoneStepBarBottom } from "./use-phone-top-row";

function Board({ hasBar }: { hasBar: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  usePhoneStepBarBottom(ref);
  return (
    <div data-testid="room-board-view-root">
      {hasBar ? <div ref={ref} data-testid="bar" /> : null}
    </div>
  );
}

it("タイマーのゲージが無くても上の帯の下端を渡し、帯が動いたら測り直し、無くなったら消す", () => {
  let bottom = 128;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return new DOMRect(
        0,
        0,
        390,
        (this as HTMLElement).dataset.testid === "bar" ? bottom : 0,
      );
    },
  );
  const value = () =>
    document.documentElement.style.getPropertyValue(
      "--board-phone-step-bar-bottom",
    );
  const view = render(<Board hasBar />);
  expect(value()).toBe("128px");
  bottom = 96;
  view.rerender(<Board hasBar />);
  expect(value()).toBe("96px");
  view.rerender(<Board hasBar={false} />);
  expect(value()).toBe("");
  view.rerender(<Board hasBar />);
  view.unmount();
  expect(value()).toBe("");
});
