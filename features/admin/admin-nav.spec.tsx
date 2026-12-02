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

function placeRects(
  list: HTMLElement,
  link: HTMLElement,
  rects: { list: [number, number]; link: [number, number] },
): void {
  const rect = ([left, right]: [number, number]) =>
    ({ left, right, width: right - left }) as DOMRect;
  list.getBoundingClientRect = () => rect(rects.list);
  link.getBoundingClientRect = () => rect(rects.link);
}

it("狭い幅でタブ列の外にある今のタブを、見える位置まで横に送る", () => {
  const { rerender } = render(<AdminNav current="overview" />);
  const list = screen.getByRole("list");
  const link = screen.getByRole("link", { name: "削除の記録" });
  // 幅 360 の画面で、タブ列（16〜344）の右の外に「削除の記録」がある。
  placeRects(list, link, { list: [16, 344], link: [420, 520] });
  rerender(<AdminNav current="deletions" />);
  expect(list.scrollLeft).toBe(520 - 344);
});

it("今のタブが見えているときは、タブ列を動かさない", () => {
  const { rerender } = render(<AdminNav current="overview" />);
  const list = screen.getByRole("list");
  const link = screen.getByRole("link", { name: "閲覧の記録" });
  placeRects(list, link, { list: [32, 1248], link: [500, 600] });
  rerender(<AdminNav current="audit" />);
  expect(list.scrollLeft).toBe(0);
});
