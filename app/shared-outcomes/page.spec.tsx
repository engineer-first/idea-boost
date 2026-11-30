import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const { getCurrentUser, redirect, getDeploymentSettings, apiFetch } =
  vi.hoisted(() => ({
    apiFetch: vi.fn(),
    getDeploymentSettings: vi.fn(() => ({
      operatorOutcomeAccess: true,
      aiFeatures: true,
      allowedEmailDomains: null,
    })),
    getCurrentUser: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(url);
    }),
  }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/deployment-settings", () => ({ getDeploymentSettings }));
vi.mock("@/lib/api-client", () => ({ apiFetch }));
vi.mock("@/features/shared-outcomes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/shared-outcomes")>()),
  SharedOutcomes: ({ canDelete }: { canDelete?: boolean }) => (
    <p>{canDelete ? "SharedOutcomes:canDelete" : "SharedOutcomes"}</p>
  ),
}));

import SharedOutcomesPage from "./page";

it("ログイン後も共有された成果と検索条件へ戻れる", async () => {
  getCurrentUser.mockResolvedValue(null);
  const roomId = "123e4567-e89b-42d3-a456-426614174000";
  await expect(
    SharedOutcomesPage({
      searchParams: Promise.resolve({
        roomId,
        q: "受付",
        status: "confirmed",
        from: "2026-09-01",
        to: "2026-09-30",
      }),
    }),
  ).rejects.toThrow();
  const next = new URL(
    redirect.mock.calls.at(-1)?.[0] ?? "",
    "https://app.test",
  ).searchParams.get("next");
  const params = new URL(next ?? "", "https://app.test").searchParams;
  expect(params.get("roomId")).toBe(roomId);
  expect(params.get("q")).toBe("受付");
  expect(params.get("status")).toBe("confirmed");
  expect(params.get("from")).toBe("2026-09-01");
  expect(params.get("to")).toBe("2026-09-30");
});

it("運営が成果を読まない設定の環境では、一覧を出さずにその設定であることを伝える", async () => {
  getCurrentUser.mockResolvedValue({ sub: "u" });
  getDeploymentSettings.mockReturnValue({
    operatorOutcomeAccess: false,
    aiFeatures: true,
    allowedEmailDomains: null,
  });
  render(await SharedOutcomesPage({ searchParams: Promise.resolve({}) }));
  expect(
    screen.getByText(/この環境では、運営は成果を見られない設定です/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "共有成果" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("SharedOutcomes")).not.toBeInTheDocument();
});

it("管理者資格がある人にだけ削除できることを渡し、確かめられないときは渡さない", async () => {
  getCurrentUser.mockResolvedValue({ sub: "u" });
  getDeploymentSettings.mockReturnValue({
    operatorOutcomeAccess: true,
    aiFeatures: true,
    allowedEmailDomains: null,
  });
  apiFetch.mockResolvedValueOnce(
    Response.json({
      permissions: {
        readSharedOutcomes: true,
        readFeedback: false,
        manageAccess: true,
      },
      outcomeContent: true,
      retentionDays: 180,
    }),
  );
  const { unmount } = render(
    await SharedOutcomesPage({ searchParams: Promise.resolve({}) }),
  );
  expect(screen.getByText("SharedOutcomes:canDelete")).toBeInTheDocument();
  unmount();
  apiFetch.mockRejectedValueOnce(new Error("down"));
  render(await SharedOutcomesPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText("SharedOutcomes")).toBeInTheDocument();
});
