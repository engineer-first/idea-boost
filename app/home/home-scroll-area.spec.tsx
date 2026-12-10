import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { HomeScrollArea } from "./home-scroll-area";

afterEach(() => sessionStorage.clear());

it("ホームを離れて開き直すと、離れたときのスクロール位置から見せる", async () => {
  const first = render(
    <HomeScrollArea className="home">
      <p>中身</p>
    </HomeScrollArea>,
  );
  const area = screen.getByTestId("home-view");
  area.scrollTop = 320;
  fireEvent.scroll(area);
  first.unmount();

  render(
    <HomeScrollArea className="home">
      <p>中身</p>
    </HomeScrollArea>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("home-view").scrollTop).toBe(320),
  );
});
