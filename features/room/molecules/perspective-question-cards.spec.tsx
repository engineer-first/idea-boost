import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { PerspectiveQuestionCards } from "./perspective-question-cards";

const questions = [
  "使う人は、どこで手が止まる？",
  "反対する人は、何を心配する？",
  "ほかの業界なら、どう解く？",
];

it("別の立場からの問いを 3 枚のカードで出し、ボタンや入力欄は置かない", () => {
  render(<PerspectiveQuestionCards questions={questions} />);
  const list = screen.getByRole("list", { name: "別の立場からの問い" });
  const items = within(list).getAllByRole("listitem");
  expect(items.map((item) => item.textContent)).toEqual(questions);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});
