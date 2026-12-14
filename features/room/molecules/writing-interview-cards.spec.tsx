import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { WritingInterviewCards } from "./writing-interview-cards";

const prompts = [
  "使う人は、どこで手が止まる？",
  "反対する人は、何を心配する？",
  "ほかの業界なら、どう解く？",
];

it("インタビューを 3 枚のカードで出し、ボタンや入力欄は置かない", () => {
  render(<WritingInterviewCards prompts={prompts} />);
  const list = screen.getByRole("list", { name: "インタビュー" });
  const items = within(list).getAllByRole("listitem");
  expect(items.map((item) => item.textContent)).toEqual(prompts);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});
