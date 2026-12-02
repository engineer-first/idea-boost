import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/session/current-user", () => ({
  getCurrentUser: async () => ({ id: "owner" }),
}));
vi.mock("@/lib/api-client", () => ({
  apiFetch: async () => new Response(null, { status: 403 }),
}));
vi.mock("@/features/admin", () => ({ AdminNav: () => null }));

import AccessPage, { metadata } from "./page";

it("見出しとタイトルを、管理画面のタブの名前「閲覧できる人」とそろえる", async () => {
  expect(metadata.title).toBe("閲覧できる人 | Idea Boost");
  render(await AccessPage());
  expect(
    screen.getByRole("heading", { level: 1, name: "閲覧できる人" }),
  ).toBeInTheDocument();
});
