import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { AdminNav } from "./admin-nav";

it("管理用の画面へのリンクを並べ、今いる画面を示す", () => {
  render(<AdminNav current="audit" />);
  const nav = screen.getByRole("navigation", { name: "管理メニュー" });
  expect(
    [...nav.querySelectorAll("a")].map((link) => link.getAttribute("href")),
  ).toEqual([
    "/admin",
    "/shared-outcomes",
    "/feedback",
    "/admin/access",
    "/admin/audit",
    "/admin/deletions",
  ]);
  expect(screen.getByRole("link", { name: "閲覧の記録" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

it("運営が成果を読まない設定の環境では、共有成果へのリンクを出さない", () => {
  render(<AdminNav current="overview" outcomes={false} />);
  expect(
    screen.queryByRole("link", { name: "共有成果" }),
  ).not.toBeInTheDocument();
});
