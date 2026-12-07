// 運営チームのメンバーが 1 回開くと、その端末を流入の数字から除ける（外す URL もある）。
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setTeamDevice } from "@/lib/analytics/team-device";
import { TeamDevice } from "./team-device";

vi.mock("@/lib/analytics/team-device", () => ({
  setTeamDevice: vi.fn(),
}));

afterEach(() => {
  vi.mocked(setTeamDevice).mockReset();
});

it("開くとこの端末をチームの端末として覚え、覚えたと伝える", async () => {
  vi.mocked(setTeamDevice).mockResolvedValue("saved");
  render(<TeamDevice isTeam />);
  expect(
    await screen.findByRole("heading", {
      name: "この端末をチームの端末として覚えました",
    }),
  ).toBeInTheDocument();
  expect(setTeamDevice).toHaveBeenCalledWith(true);
});

it("外す URL では印を外し、外したと伝える", async () => {
  vi.mocked(setTeamDevice).mockResolvedValue("saved");
  render(<TeamDevice isTeam={false} />);
  expect(
    await screen.findByRole("heading", {
      name: "この端末をチームの端末から外しました",
    }),
  ).toBeInTheDocument();
  expect(setTeamDevice).toHaveBeenCalledWith(false);
});

it("計測していない環境・端末では、何も変えていないと伝える", async () => {
  vi.mocked(setTeamDevice).mockResolvedValue("not-measured");
  render(<TeamDevice isTeam />);
  expect(
    await screen.findByRole("heading", {
      name: "この端末は計測していません",
    }),
  ).toBeInTheDocument();
});
