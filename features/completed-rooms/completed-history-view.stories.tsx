import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { fn, userEvent, within } from "storybook/test";
import type { CompletedScene } from "@/contracts/completed-rooms";
import {
  completedBoardFixture,
  completedRoomFixture,
} from "@/contracts/completed-rooms.fixture";
import {
  completedMapBoardFixture,
  completedSceneBoardsFixture,
} from "./completed-history.fixture";
import {
  CompletedHistoryView,
  type CompletedHistoryViewProps,
} from "./completed-history-view";
import type { SceneBoards } from "./use-completed-scene-boards";

const scenes = completedRoomFixture().scenes;
const loaded = completedSceneBoardsFixture(scenes);
function withFirst(
  status: CompletedScene["status"],
  board: SceneBoards[keyof SceneBoards],
): Pick<CompletedHistoryViewProps, "scenes" | "boards"> {
  const first = { ...scenes[0], status };
  return {
    scenes: [first, ...scenes.slice(1)],
    boards: { ...loaded, [first.kind]: board },
  };
}

const meta = {
  title: "CompletedRooms/History",
  component: CompletedHistoryView,
  args: {
    scenes,
    boards: loaded,
    selectedIndex: 0,
    onSelect: fn(),
    onRetry: fn(),
  },
  // 帯を押すと、その場面へ移る。
  render: function Render(args) {
    const [selectedIndex, setSelectedIndex] = useState(args.selectedIndex);
    return (
      <CompletedHistoryView
        {...args}
        selectedIndex={selectedIndex}
        onSelect={(index) => {
          args.onSelect(index);
          setSelectedIndex(index);
        }}
      />
    );
  },
  decorators: [
    (Story) => (
      <div className="p-3">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CompletedHistoryView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Grouping: Story = {};
// 決める前（2 軸に置いた）と後（決めた）。帯の絵は採用の緑の縁で見分ける。
export const IdeaDecision: Story = { args: { selectedIndex: 4 } };
// 付箋を押すと、その場に全文を出す。上半分の付箋は付箋の下へ向けて、下半分の付箋は上へ向けて開き、
// 長い全文でも左上の名前の札の下に収める。狭い幅では盤面の下端いっぱいに出す。
const longIdeaDecision = (() => {
  const state = loaded["idea-decision"];
  if (state?.status !== "loaded" || !state.response.board) return loaded;
  const board = state.response.board;
  return {
    ...loaded,
    "idea-decision": {
      ...state,
      response: {
        ...state.response,
        board: {
          ...board,
          // 下半分の付箋は、付箋そのものが上へ伸びない程度の長さにして、全文を上へ向けて開かせる。
          notes: board.notes.map((note, index) => ({
            ...note,
            content: `${note.content}。${"全文が長くても、名前の札に隠れず読めます。".repeat(index === 0 ? 12 : 1)}`,
          })),
        },
      },
    },
  } satisfies SceneBoards;
})();
const openNote =
  (index: number) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const stage = within(canvasElement).getByRole("region");
    const notes = await within(stage).findAllByRole("button", {
      expanded: false,
    });
    await userEvent.click(notes[index]);
  };
export const FullTextUpper: Story = {
  args: { selectedIndex: 4, boards: longIdeaDecision },
  play: openNote(0),
};
export const FullTextLower: Story = {
  args: { selectedIndex: 4, boards: longIdeaDecision },
  play: openNote(1),
};
export const FullTextNarrow: Story = {
  args: { selectedIndex: 4, boards: longIdeaDecision },
  parameters: { viewport: { defaultViewport: "mobile1" } },
  play: openNote(0),
};
// 開いた直後。いまの場面を読み、残りは帯の絵のために順に読む。
export const Prefetching: Story = {
  args: {
    boards: {
      "problem-grouping": loaded["problem-grouping"],
      "problem-decision": { status: "loading" },
    },
  },
};
export const SceneLoading: Story = {
  args: { boards: { "problem-grouping": { status: "loading" } } },
};
export const SceneError: Story = {
  args: { boards: { ...loaded, "problem-grouping": { status: "error" } } },
};
export const Pending: Story = {
  args: withFirst("pending", {
    status: "loaded",
    response: { scene: { ...scenes[0], status: "pending" }, board: null },
  }),
};
export const Failed: Story = { args: withFirst("failed", undefined) };
export const Missing: Story = { args: withFirst("missing", undefined) };
export const BeforeRecording: Story = {
  args: withFirst("before-recording", undefined),
};
export const EmptyBoard: Story = {
  args: {
    boards: {
      ...loaded,
      "problem-grouping": {
        status: "loaded",
        response: {
          scene: scenes[0],
          board: completedBoardFixture({ notes: [], groups: [] }),
        },
      },
    },
  },
};
// フリーボードから進んで決めた部屋。場面は 1 つなので帯を出さない。
export const SingleScene: Story = {
  args: {
    scenes: [scenes[4]],
    boards: { "idea-decision": loaded["idea-decision"] },
  },
};
// 2 軸に置いた場面。四隅に散った 4 枚は、1 画面の盤面に押さずに読める大きさで出す。
const mappingIndex = scenes.findIndex((scene) => scene.kind === "idea-mapping");
function withMapping(board: ReturnType<typeof completedMapBoardFixture>) {
  return {
    selectedIndex: mappingIndex,
    boards: {
      ...loaded,
      "idea-mapping": {
        status: "loaded",
        response: { scene: scenes[mappingIndex], board },
      },
    },
  } satisfies Partial<CompletedHistoryViewProps>;
}
const sample = (index: number) =>
  `見本の案 ${index + 1}：昼休みに試せる小さな工夫`;
export const MappingSpread: Story = {
  args: withMapping(
    completedMapBoardFixture(
      [
        [5, 95],
        [95, 95],
        [30, 70],
        [50, 3],
      ],
      sample,
    ),
  ),
};
// 付箋が多い 2 軸は、盤面を縦に伸ばし、置き場ごと縦に動かして全体を見る。
export const MappingCrowded: Story = {
  args: withMapping(completedMapBoardFixture(24, sample)),
};
// スマホ幅でも、2 軸の付箋は押さずに読める大きさで描き、はみ出す分は盤面を横に動かして見る。
export const MappingSpreadPhone: Story = {
  ...MappingSpread,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
export const MappingCrowdedPhone: Story = {
  ...MappingCrowded,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
