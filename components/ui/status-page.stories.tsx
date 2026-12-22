import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "./button";
import { StatusNotes } from "./status-notes";
import { StatusPage } from "./status-page";

const meta = {
  title: "UI/StatusPage",
  component: StatusPage,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-dvh flex-col overflow-hidden">
        <Story />
      </div>
    ),
  ],
  args: { heading: "見出し", description: "何が起きたかと、次にすること。" },
} satisfies Meta<typeof StatusPage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Waiting: Story = {
  args: {
    art: <StatusNotes kind="waiting" />,
    description: undefined,
    busy: true,
  },
};
export const Missing: Story = {
  args: {
    art: <StatusNotes kind="missing" />,
    children: (
      <>
        <Button>主なボタン</Button>
        <Button variant="ghost">補助のボタン</Button>
      </>
    ),
  },
};
export const Failed: Story = {
  args: { children: <Button>主なボタン</Button> },
};
