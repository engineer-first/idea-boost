import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PrivacyView } from "./privacy-view";

it("運営が成果を読む環境では、運営者の閲覧と、個人情報・機密を書かない注意を示す", () => {
  render(<PrivacyView />);
  expect(
    screen.getByRole("heading", { name: "権限を持つ運営者が閲覧します" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/機密情報を書かないでください/)).toBeInTheDocument();
});

it("運営が成果を読まない環境（OPERATOR_OUTCOME_ACCESS=disabled）では、運営者の閲覧と分析を示さない", () => {
  render(<PrivacyView operatorOutcomeAccess={false} />);
  expect(
    screen.queryByRole("heading", { name: "権限を持つ運営者が閲覧します" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(/外部のツール（AIを含む）で分析/),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "運営者は共有成果を閲覧しません" }),
  ).toBeInTheDocument();
});

it("AI を出さない環境（AI_FEATURES=disabled）では、AI で文を作る説明の代わりに AI を使わないことを示す", () => {
  render(<PrivacyView aiFeatures={false} />);
  expect(
    screen.queryByRole("heading", { name: "押したときだけAIで文を作ります" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "AIは使いません" }),
  ).toBeInTheDocument();
});
