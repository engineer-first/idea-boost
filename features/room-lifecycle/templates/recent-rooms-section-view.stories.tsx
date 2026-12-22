import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { CSSProperties } from "react";
import { fn } from "storybook/test";
import { RecentRoomsSectionView } from "./recent-rooms-section-view";

const NOW = Date.UTC(2026, 10, 26, 3);
const DAY = 24 * 60 * 60 * 1000;
// PC の幅で付箋になるときの色と影。アプリではホームの画面（app/home）が渡す。
const HOME_NOTE_STYLE = {
  "--home-note-active": "#FFE86D",
  "--home-note-completed": "#D1F09F",
  "--home-note-shadow": "0 11px 13px -10px rgb(15 23 31 / 40%)",
  "--home-note-shadow-lifted": "0 18px 20px -14px rgb(15 23 31 / 50%)",
} as CSSProperties;

const meta = {
  title: "RoomLifecycle/RecentRoomsSectionView",
  component: RecentRoomsSectionView,
  args: {
    rooms: [
      {
        roomId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        label: "3年2組 Aチーム",
        status: "active",
        createdAt: NOW - 2 * DAY,
        expiresAt: NOW + 180 * DAY,
      },
      {
        roomId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        label: "通学路の危ない場所を地図で共有するアプリ",
        status: "completed",
        completedAt: Date.UTC(2026, 10, 20),
        createdAt: Date.UTC(2026, 10, 18),
        expiresAt: NOW + 174 * DAY,
      },
      {
        roomId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        label: "学食の混み具合が分かる掲示板",
        status: "completed",
        completedAt: Date.UTC(2026, 10, 12),
        createdAt: Date.UTC(2026, 10, 12),
        expiresAt: NOW + 6 * 60 * 60 * 1000,
      },
    ],
    now: NOW,
    onOpenActive: fn(),
    onRetry: fn(),
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-2xl p-4" style={HOME_NOTE_STYLE}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RecentRoomsSectionView>;
export default meta;
type Story = StoryObj<typeof meta>;
/** 1200px 以上の画面では、1 件ずつの付箋になる。 */
export const Rooms: Story = {};
/** 長い名前は、狭い幅では 1 行、PC の幅の付箋では 2 行で切る。 */
export const LongNames: Story = {
  args: {
    rooms: [
      {
        roomId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        label:
          "新入生が一週間で友だちを三人つくれるようになるために先輩ができることを全員で考える会",
        status: "active",
        createdAt: NOW - 2 * DAY,
        expiresAt: NOW + 12 * DAY,
      },
      {
        roomId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        label: "Supercalifragilisticexpialidocious_no_break_long_room_name",
        status: "completed",
        completedAt: Date.UTC(2026, 10, 20),
        createdAt: Date.UTC(2026, 10, 18),
        expiresAt: NOW + 28 * DAY,
      },
    ],
  },
};
/** 日付が無い古い記録でも、名前と状態だけのカードとして崩れない。 */
export const WithoutDates: Story = {
  args: {
    rooms: [
      {
        roomId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        label: "3年2組 Aチーム",
        status: "active",
      },
      {
        roomId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        label: "通学路の危ない場所を地図で共有するアプリ",
        status: "completed",
        completedAt: Date.UTC(2026, 10, 20),
        expiresAt: NOW + 174 * DAY,
      },
    ],
  },
};
export const Opening: Story = { args: { opening: true } };
export const OpenFailed: Story = {
  args: { message: "このルームには戻れません。" },
};
export const LoadFailed: Story = { args: { rooms: [], loadFailed: true } };
