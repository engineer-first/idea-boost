import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it, onTestFinished, vi } from "vitest";
import { useElementWidth } from "./use-element-width";

function Probe({ shown }: { shown: boolean }) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const width = useElementWidth(element);
  return (
    <>
      {shown ? <div ref={setElement} /> : null}
      <output data-testid="width">{width}</output>
    </>
  );
}

it("見張る要素を描かない間は 0、描き直したら新しい要素の幅を測る", () => {
  const spy = vi
    .spyOn(HTMLElement.prototype, "clientWidth", "get")
    .mockReturnValue(1000);
  onTestFinished(() => spy.mockRestore());
  const { rerender } = render(<Probe shown />);
  expect(screen.getByTestId("width")).toHaveTextContent("1000");
  rerender(<Probe shown={false} />);
  expect(screen.getByTestId("width")).toHaveTextContent("0");
  rerender(<Probe shown />);
  expect(screen.getByTestId("width")).toHaveTextContent("1000");
});
