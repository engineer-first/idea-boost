import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import type { ClientMessage } from "@/contracts/room-protocol";
import {
  RoomSharingReactionControls,
  RoomSharingReactionDisplay,
  RoomSharingReactions,
  type RoomSharingReactionsProps,
  type SharingReactionMessageHandler,
} from "./room-sharing-reactions";
import {
  buildRoomSharingReactionEvent,
  buildRoomSharingReactionsFixture,
  reactionMembers,
} from "./room-sharing-reactions.fixture";

function setup(overrides: Partial<RoomSharingReactionsProps> = {}) {
  const messageRef = createRef<SharingReactionMessageHandler>();
  const send = vi.fn<(message: ClientMessage) => boolean>(() => true);
  const props = {
    ...buildRoomSharingReactionsFixture(),
    messageRef,
    send,
    children: (
      <>
        <RoomSharingReactionControls />
        <RoomSharingReactionDisplay
          members={reactionMembers}
          currentUserId={reactionMembers[1].userId}
        />
      </>
    ),
    ...overrides,
  };
  return {
    ...render(<RoomSharingReactions {...props} />),
    props,
    messageRef,
    send,
  };
}

afterEach(() => vi.useRealTimers());

function Board({ onRender }: { onRender: () => void }) {
  onRender();
  return <div>共有キャンバス</div>;
}

describe("RoomSharingReactions", () => {
  it("選んだ種類を送信し、受信した反応をbridge経由で表示して3秒後に消す", () => {
    vi.useFakeTimers();
    const { messageRef, send } = setup();
    fireEvent.click(screen.getByRole("button", { name: "リアクション" }));
    const question = screen.getByRole("button", {
      name: "どうして？のリアクションを送る",
    });
    fireEvent.click(question);
    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "reaction:send",
      kind: "question",
      phaseRevision: 3,
    });
    // 連打できるよう、送った直後もボタンを止めない。
    expect(question).toHaveAttribute("aria-disabled", "false");
    act(() => {
      messageRef.current?.applyMessage(buildRoomSharingReactionEvent());
    });
    expect(screen.getByRole("img", { name: "どうして？" })).toBeVisible();
    act(() => vi.advanceTimersByTime(400));
    expect(question).toHaveAttribute("aria-disabled", "false");
    act(() => vi.advanceTimersByTime(2600));
    expect(
      screen.queryByRole("img", { name: "どうして？" }),
    ).not.toBeInTheDocument();
    expect(question).toBeVisible();
  });

  it("相手の名前は参加者の一覧から引き、自分は「あなた」と出す", () => {
    const { messageRef } = setup();
    const event = buildRoomSharingReactionEvent("like", 1);
    act(() => messageRef.current?.applyMessage(event));
    expect(screen.getByTestId("reaction-label")).toHaveTextContent("あおい");
    act(() =>
      messageRef.current?.applyMessage({
        ...buildRoomSharingReactionEvent("clap", 2),
        senderId: reactionMembers[1].userId,
      }),
    );
    expect(screen.getByText("あなた")).toBeVisible();
    expect(screen.queryByText("はると")).not.toBeInTheDocument();
  });

  it.each([
    {
      label: "外部の操作制限",
      disabled: true,
      connectionStatus: "open" as const,
      blocked: false,
    },
    {
      label: "切断",
      disabled: false,
      connectionStatus: "closed" as const,
      blocked: false,
    },
    {
      label: "ルームの操作制限",
      disabled: false,
      connectionStatus: "open" as const,
      blocked: true,
    },
  ])(
    "$label があると送信ボタンを無効にする",
    ({ disabled, connectionStatus, blocked }) => {
      const { send } = setup({
        connectionStatus,
        blocked,
        children: <RoomSharingReactionControls disabled={disabled} />,
      });
      const trigger = screen.getByRole("button", { name: "リアクション" });
      expect(trigger).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(trigger);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each(["phase", "connection"] as const)(
    "%s が変わると受信済みの反応を消す",
    (change) => {
      const { props, messageRef, rerender } = setup();
      act(() => {
        messageRef.current?.applyMessage(buildRoomSharingReactionEvent());
      });
      expect(screen.getByRole("img", { name: "どうして？" })).toBeVisible();
      rerender(
        <RoomSharingReactions
          {...props}
          {...(change === "phase"
            ? { phase: buildPhaseStep(2, 2), phaseRevision: 4 }
            : { connectionStatus: "closed" as const })}
        />,
      );
      expect(
        screen.queryByRole("img", { name: "どうして？" }),
      ).not.toBeInTheDocument();
      act(() => {
        messageRef.current?.applyMessage(
          buildRoomSharingReactionEvent("question", 2),
        );
      });
      expect(
        screen.queryByRole("img", { name: "どうして？" }),
      ).not.toBeInTheDocument();
    },
  );

  it("受信・送信待機・消去の更新で無関係なchildrenの描画処理を繰り返さない", () => {
    vi.useFakeTimers();
    const drawBoard = vi.fn();
    const { messageRef } = setup({
      children: (
        <>
          <Board onRender={drawBoard} />
          <RoomSharingReactionControls />
          <RoomSharingReactionDisplay
            members={reactionMembers}
            currentUserId={reactionMembers[1].userId}
          />
        </>
      ),
    });
    expect(drawBoard).toHaveBeenCalledTimes(1);
    act(() => {
      messageRef.current?.applyMessage(buildRoomSharingReactionEvent());
    });
    expect(screen.getByRole("img", { name: "どうして？" })).toBeVisible();
    expect(drawBoard).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "リアクション" }));
    const question = screen.getByRole("button", {
      name: "どうして？のリアクションを送る",
    });
    fireEvent.click(question);
    expect(question).toHaveAttribute("aria-disabled", "false");
    expect(drawBoard).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(400));
    expect(question).toHaveAttribute("aria-disabled", "false");
    expect(drawBoard).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(2600));
    expect(
      screen.queryByRole("img", { name: "どうして？" }),
    ).not.toBeInTheDocument();
    expect(drawBoard).toHaveBeenCalledTimes(1);
  });
});
