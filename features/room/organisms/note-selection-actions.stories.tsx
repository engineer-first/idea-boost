import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { NoteSelectionActions } from "./note-selection-actions";

const selected = [
  buildNote({ id: "a", x: 120, y: 0 }),
  buildNote({ id: "b", x: 360, y: 40 }),
];

const meta = {
  title: "Room/NoteSelectionActions",
  component: NoteSelectionActions,
  args: {
    live: undefined,
    camera: { x: 0, y: 200, zoom: 1 },
    boxes: selected,
    selected,
    disabled: false,
    onDuplicate: fn(),
    onPlace: fn(),
    onDelete: fn(),
    branch: {
      notes: selected,
      branches: [],
      autoLayout: false,
      onConnect: fn(),
      onDisconnect: fn(),
      onUsed: fn(),
    },
  },
  decorators: [
    (Story) => (
      <div className="relative h-80">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NoteSelectionActions>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Above: Story = { name: "付箋の上" };
export const Below: Story = {
  name: "上に入りきらず、付箋の下",
  args: { camera: { x: 0, y: 40, zoom: 1 } },
};
