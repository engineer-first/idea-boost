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

it("AI を使う環境では、整理のステップに入ったときに付箋の本文を AI で先に処理することも示す", () => {
  render(<PrivacyView />);
  expect(
    screen.getByRole("heading", { name: "AIを使う場面" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      /ステップに入ったとき（つなぎ直したときを含む）に先に処理します/,
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/フリーボードでは、「AI でグループ分け」を押したときだけ/),
  ).toBeInTheDocument();
});

it("AI を使う環境では、1人のルームで共有前の付箋も AI で処理することを示す", () => {
  render(<PrivacyView />);
  expect(
    screen.getByText(/共有する前の付箋の本文.*Workers AIで処理します/),
  ).toBeInTheDocument();
});

it("AI を出さない環境（AI_FEATURES=disabled）では、AI で文を作る説明の代わりに AI を使わないことを示す", () => {
  render(<PrivacyView aiFeatures={false} />);
  expect(
    screen.queryByRole("heading", { name: "AIを使う場面" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "AIは使いません" }),
  ).toBeInTheDocument();
  // 外部の AI を開くボタンも出さないので、その説明も出さない。
  expect(
    screen.queryByRole("heading", { name: "成果を外部のAIで続けるとき" }),
  ).not.toBeInTheDocument();
});

it("保存期間は既定で 180 日と示す", () => {
  render(<PrivacyView />);
  expect(
    screen.getByRole("heading", {
      name: "完了したルームは完了から180日間見返せます",
    }),
  ).toBeInTheDocument();
});

it("保存期間を短くした環境（OUTCOME_RETENTION_DAYS=30）では、その日数を示す", () => {
  render(<PrivacyView outcomeRetentionDays={30} />);
  expect(
    screen.getByRole("heading", {
      name: "完了したルームは完了から30日間見返せます",
    }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/180日/)).not.toBeInTheDocument();
});

it("会が終わったら消す環境（OUTCOME_RETENTION_DAYS=0）では、24 時間で消えることを示す", () => {
  render(<PrivacyView outcomeRetentionDays={0} />);
  expect(
    screen.getByRole("heading", {
      name: "完了したルームは完了から24時間見返せます",
    }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/180日/)).not.toBeInTheDocument();
});

it("運営者が成果を閲覧すると、本文なしで記録し、365 日で消すことを示す", () => {
  render(<PrivacyView />);
  expect(
    screen.getByText(
      /だれが・いつ・どのルームかを、本文を含めずに記録し、365日で削除します/,
    ),
  ).toBeInTheDocument();
});

it("声で書く説明では、端末の中で文字にできるブラウザでも声を送ることがあり、その前に知らせることを示す", () => {
  render(<PrivacyView />);
  const section = screen.getByRole("heading", { name: "声で書くとき" })
    .parentElement as HTMLElement;
  expect(section).toHaveTextContent(
    /端末の中で文字にできるブラウザでも、.*送ることがあります。どのブラウザでも、そのブラウザで初めて送る前に必ずお知らせします/,
  );
  // 送る場合が残るので、言い切らない。
  expect(section).not.toHaveTextContent("音声を送りません");
});
