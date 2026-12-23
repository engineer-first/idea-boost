import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import appJa from "@/messages/ja/app.json";
import { CompletedRoomsView } from "./completed-rooms-view";

const meta = {
  title: "CompletedRooms/List",
  component: CompletedRoomsView,
  parameters: { layout: "fullscreen" },
  args: {
    rooms: [completedRoomFixture()],
    loading: false,
    error: null,
    hasMore: true,
    onRefresh: fn(),
    onRetry: fn(),
    onMore: fn(),
  },
  decorators: [
    (Story) => (
      <div className="h-screen">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CompletedRoomsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Success: Story = {};
export const Loading: Story = {
  args: { rooms: [], loading: true, hasMore: false },
};
export const Empty: Story = { args: { rooms: [], hasMore: false } };
export const Unavailable: Story = {
  args: {
    rooms: [],
    error: "過去の成果を取得できませんでした。再取得をお試しください。",
    hasMore: false,
  },
};
export const LongContent: Story = {
  args: {
    rooms: [
      completedRoomFixture({
        idea: "長い採用アイデアの文章が続きます。".repeat(70),
      }),
    ],
  },
};

const nextPageRooms = [completedRoomFixture()];
export const EmptyPageWithMore: Story = {
  args: { rooms: [], hasMore: true },
  render: (args) => {
    const [loaded, setLoaded] = useState(false);
    return (
      <CompletedRoomsView
        {...args}
        rooms={loaded ? nextPageRooms : []}
        hasMore={!loaded}
        onMore={() => setLoaded(true)}
      />
    );
  },
};

export const EmptyThenIndexed: Story = {
  args: { rooms: [], hasMore: false },
  render: (args) => {
    const [rooms, setRooms] = useState(args.rooms);
    const [loading, setLoading] = useState(false);
    return (
      <CompletedRoomsView
        {...args}
        rooms={rooms}
        loading={loading}
        onRefresh={() => {
          setLoading(true);
          setTimeout(() => {
            setRooms(nextPageRooms);
            setLoading(false);
          }, 500);
        }}
      />
    );
  },
};
export const Refreshing: Story = {
  args: { loading: true },
};

export const IdentityUnavailable: Story = {
  args: {
    rooms: [],
    hasMore: false,
    error: appJa.completedRooms.identityError,
  },
};

export const WithAccountLinkSlot: Story = {
  name: "末尾に連携の補助領域あり",
  args: {
    accountLink: (
      <aside
        aria-label="連携スロット"
        className="text-sm text-muted-foreground"
      >
        ページから渡された連携の補助領域
      </aside>
    ),
  },
};

// 何件もたまった一覧。テーマを決めた回と、決めていない回が混ざる。
const THEMES = [
  "空きコマの過ごし方を良くするには",
  undefined,
  // 上限の30文字。付箋の幅に入らない分は「…」で省く。
  "忘れ物をした人が授業の前にあわてず友だちにも頼らず済むには",
];
const IDEAS = [
  "空きコマに学び合う仲間と出会える勉強マッチ",
  "学食の混み具合が、行く前にひと目で分かる札",
  "忘れ物をしたら、近くの人が貸してくれる掲示板",
  "朝の支度を、家族で分け合うタイマー",
  "サークルの予定調整を、10 秒で終わらせる投票",
  "雨の日だけ開く、校内のボードゲーム部屋",
  "使わなくなった教科書を、次の学年へ渡すロッカー",
];
export const Many: Story = {
  args: {
    rooms: IDEAS.map((idea, index) =>
      completedRoomFixture({
        roomId: `11111111-1111-4111-8111-11111111111${index}`,
        theme: THEMES[index % THEMES.length],
        idea,
        completedAt: 1790683200000 - index * 9 * 86400000,
        expiresAt: 1790683200000 - index * 9 * 86400000 + 180 * 86400000,
      }),
    ),
  },
};
