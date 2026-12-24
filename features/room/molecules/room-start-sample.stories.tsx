import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { type ReactNode, useEffect } from "react";
import type { RoomStartChoice } from "@/contracts/room-start-choice";
import { useRoomStartChoice } from "../logic/room-start-choice";
import { RoomStartChoiceProvider } from "./room-start-choice-provider";
import { RoomStartSample } from "./room-start-sample";

function Choose({
  choice,
  children,
}: {
  choice: RoomStartChoice;
  children: ReactNode;
}) {
  const { setChoice } = useRoomStartChoice();
  useEffect(() => setChoice(choice), [choice, setChoice]);
  return children;
}

// ホームで置く大きさで見る。画面の幅が 1200px 以上のときは、流れの表を付け、枠を持たずにくり返す形に
// なるので、置き場所の高さも渡す。狭い画面の幅は 440px とスマホ縦の 358px。
const meta = {
  title: "Room/RoomStartSample",
  component: RoomStartSample,
  parameters: { choice: "thorough" satisfies RoomStartChoice },
  decorators: [
    (Story, context) => (
      <RoomStartChoiceProvider>
        <Choose choice={context.parameters.choice}>
          <div
            style={{
              width: context.parameters.sampleWidth ?? 440,
              height: context.parameters.sampleHeight,
            }}
          >
            <Story />
          </div>
        </Choose>
      </RoomStartChoiceProvider>
    ),
  ],
} satisfies Meta<typeof RoomStartSample>;
export default meta;
type Story = StoryObj<typeof meta>;

// 主ボタンだけで作るときの絵。課題からアイデアまでの盤面を、ステップの順に 1 周送って最後の決定で止まる。
export const Default: Story = {};

// 投票だけで決める：グループ化と 2軸評価の盤面を通らない。
export const VoteOnly: Story = { parameters: { choice: "quick" } };

// アイデアだけ出す：アイデアのフェーズの盤面だけを送る。
export const IdeasOnly: Story = { parameters: { choice: "ideas-only" } };

// フリーボード：決まった形がないので付箋を散らす。
export const FreeBoard: Story = { parameters: { choice: "free-board" } };

export const Narrow: Story = { parameters: { sampleWidth: 358 } };

export const FreeBoardNarrow: Story = {
  parameters: { choice: "free-board", sampleWidth: 358 },
};

// マインドマップは、テーマを真ん中に置いて右へ枝を伸ばした形を見せる。
export const MindMap: Story = { parameters: { choice: "mind-map" } };

export const MindMapNarrow: Story = {
  parameters: { choice: "mind-map", sampleWidth: 358 },
};

// PC の幅：左上に流れの全体の表、横にいまのステップの名前、下に枠の無い盤面。くり返し送る。
export const Whiteboard: Story = {
  parameters: { sampleWidth: 840, sampleHeight: 600 },
};

// 最近のルームがあって低くなった置き場所でも、盤面が高さに収まる。
export const WhiteboardShort: Story = {
  parameters: { sampleWidth: 840, sampleHeight: 440 },
};

export const WhiteboardFreeBoard: Story = {
  parameters: { choice: "free-board", sampleWidth: 840, sampleHeight: 600 },
};
