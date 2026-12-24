import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useMemo, useRef, useState } from "react";
import type { ServerMessage } from "@/contracts/room-protocol";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import { applyTouchOps, type TouchWriting } from "@/contracts/touch-screen-ops";
import { useTouchScreens } from "../logic/use-touch-screens";
import { TouchScreenCard } from "./touch-screen-card";

const cardId = "61111111-1111-4111-8111-111111111111";

/** 直した形をすぐ返す、見本のルーム。 */
function Board({
  disabled,
  writings = [],
}: {
  disabled?: boolean;
  writings?: TouchWriting[];
}) {
  const [snapshot] = useState(
    () =>
      ({
        type: "snapshot",
        touchScreens: [{ cardId, revision: 0, pages: touchPagesFixture() }],
        touchWritings: writings,
      }) as unknown as ServerMessage,
  );
  const saved = useRef({ pages: touchPagesFixture(), revision: 0 });
  const receive = useRef<(message: ServerMessage) => void>(() => {});
  const screens = useTouchScreens({
    connected: !disabled,
    send: (message) => {
      if (message.type !== "touch-screen:edit") return true;
      const next = applyTouchOps(saved.current.pages, message.ops);
      if (next)
        saved.current = {
          pages: next.pages,
          revision: saved.current.revision + 1,
        };
      queueMicrotask(() =>
        receive.current({
          type: "touch-screen:updated",
          screen: { cardId, ...saved.current },
          operationId: message.operationId,
        }),
      );
      return true;
    },
  });
  receive.current = screens.applyMessage;
  useMemo(
    () => screens.applyMessage(snapshot),
    [snapshot, screens.applyMessage],
  );
  const controls = screens.controlsOf(cardId);
  return controls ? (
    <TouchScreenCard controls={controls} disabled={disabled} />
  ) : null;
}

const meta = {
  title: "Room/TouchScreenCard",
  component: Board,
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-canvas p-6">
        <div className="w-[280px] rounded-lg bg-card p-3 shadow-tool">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof Board>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Play: Story = { name: "使ってみる" };

export const Picked: Story = {
  name: "選んで最後の画面まで進む",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "軽め" }));
    await userEvent.click(
      canvas.getByRole("button", { name: "近くの 3 軒を見る" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: /定食 こみち/ }));
  },
};

export const Edit: Story = {
  name: "直す",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "直す" }));
    await userEvent.click(
      canvas.getByRole("textbox", { name: "ボタンの文字" }),
    );
  },
};

export const SomeoneWriting: Story = {
  name: "ほかの人が書いている",
  args: { writings: [{ cardId, key: "c1.o1" }] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "直す" }));
    await userEvent.click(
      canvas.getByRole("textbox", { name: /書いています/ }),
    );
  },
};

export const DeadEnd: Story = {
  name: "次へ進むボタンを消した",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "直す" }));
    await userEvent.click(
      canvas.getByRole("textbox", { name: "ボタンの文字" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "消す" }));
  },
};

export const Disconnected: Story = {
  name: "つながっていない",
  args: { disabled: true },
};
