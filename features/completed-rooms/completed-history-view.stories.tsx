import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import type { CompletedScene } from "@/contracts/completed-rooms";
import {
  completedBoardFixture,
  completedRoomFixture,
} from "@/contracts/completed-rooms.fixture";
import { completedSceneBoardsFixture } from "./completed-history.fixture";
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
      <div className="mx-auto max-w-5xl p-4">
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
