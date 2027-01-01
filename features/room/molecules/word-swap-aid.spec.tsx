import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useWordSwaps } from "../logic/use-word-swaps";
import { useWritingAidDraft } from "../logic/use-writing-aid-draft";
import { WordSwapAid } from "./word-swap-aid";

const PROBLEM = "昼休みの列が長い";
const sent: Extract<ClientMessage, { type: "word-swaps:open" }>[] = [];
const onAdd = vi.fn(() => "op-1");
let connected = true;
let receive: (message: ServerMessage) => void;

beforeEach(() => {
  sent.length = 0;
  connected = true;
  onAdd.mockClear();
});

afterEach(() => vi.useRealTimers());

function Harness() {
  const swaps = useWordSwaps({
    problem: PROBLEM,
    send: (message) => {
      if (message.type === "word-swaps:open") sent.push(message);
      return connected;
    },
  });
  receive = swaps.applyMessage;
  const draft = useWritingAidDraft({
    draftKey: "2",
    disabled: false,
    notes: [],
    pending: false,
    onAdd,
  });
  return (
    <WordSwapAid
      swaps={{ problem: PROBLEM, state: swaps.state, onOpen: swaps.open }}
      draft={draft}
    />
  );
}

const reply = (
  result:
    | { status: "failed"; retryable: boolean }
    | { status: "ready"; parts: never[] | object[] },
) =>
  act(async () =>
    receive({
      type: "word-swaps:result",
      requestId: sent.at(-1)?.requestId,
      ...result,
    } as ServerMessage),
  );
const READY = {
  status: "ready" as const,
  parts: [
    { kind: "when", words: ["昼休み", "雨の日", "試験の前"] },
    { text: "の" },
    { kind: "what", words: ["列", "会計", "席さがし"] },
    { text: "が長い" },
  ],
};
const open = async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(screen.getByRole("button", { name: "言葉をつまむ" }));
  return user;
};
const word = (name: string) => screen.getByRole("button", { name });

it("押すたびに言葉が替わって一巡し、問いは人が書いた文だけを付箋にする", async () => {
  const user = await open();
  await reply(READY);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

  await user.click(word("いつ「昼休み」を入れ替える"));
  await user.click(word("何「列」を入れ替える"));
  await user.type(
    screen.getByRole("textbox", {
      name: "困る所がここなら、どんな問いになる？",
    }),
    "どうすれば、雨の日もすぐ払える？",
  );
  // 言葉を替えても、書きかけは残る。
  await user.click(word("いつ「雨の日」を入れ替える"));
  expect(
    screen.getByRole("textbox", { name: "この時なら、どんな問いになる？" }),
  ).toHaveValue("どうすれば、雨の日もすぐ払える？");
  await user.click(word("いつ「試験の前」を入れ替える"));
  expect(word("いつ「昼休み」を入れ替える")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "貼る" }));
  expect(onAdd).toHaveBeenCalledExactlyOnceWith(
    "どうすれば、雨の日もすぐ払える？",
  );
  await user.click(screen.getByRole("button", { name: "元の文" }));
  expect(word("何「列」を入れ替える")).toBeInTheDocument();
  // 押したボタンは消えるので、フォーカスは最初の言葉へ移す。
  expect(word("いつ「昼休み」を入れ替える")).toHaveFocus();
});

it("待つ間に閉じて開いても重ねて頼まず、できた後は頼み直さない", async () => {
  const user = await open();
  // 待つ・できたは、同じ 1 つの読み上げ枠の中身だけを替えて知らせる。
  const status = screen.getByRole("status");
  expect(status).toHaveTextContent("考えています");
  const reopen = async () => {
    await user.click(screen.getByRole("button", { name: "閉じる" }));
    await user.click(screen.getByRole("button", { name: "言葉をつまむ" }));
  };
  await reopen();
  expect(sent).toHaveLength(1);
  await reply(READY);
  expect(status).toHaveTextContent("気になる言葉を押す");
  await reopen();
  expect(sent).toHaveLength(1);
});

it("失敗したら人がもう一度頼め、上限に達したら押す所を出さない", async () => {
  const user = await open();
  await reply({ status: "failed", retryable: true });
  await user.click(screen.getByRole("button", { name: "もう一度" }));
  expect(sent).toHaveLength(2);
  expect(screen.getByRole("region", { name: "言葉をつまむ" })).toHaveFocus();
  await reply({ status: "failed", retryable: false });
  expect(screen.getByText("言葉を出せませんでした")).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "もう一度" }),
  ).not.toBeInTheDocument();
});

it("返事が届かないとき・送れないときは、待つのをやめてもう一度頼める", async () => {
  vi.useFakeTimers();
  render(<Harness />);
  const press = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  press("言葉をつまむ");
  act(() => vi.advanceTimersByTime(12_000));
  expect(sent).toHaveLength(1);
  connected = false;
  press("もう一度");
  expect(sent).toHaveLength(2);
  expect(screen.getByRole("button", { name: "もう一度" })).toBeVisible();
  connected = true;
  press("もう一度");
  expect(sent).toHaveLength(3);
  expect(screen.getByRole("status")).toHaveTextContent("考えています");
});
