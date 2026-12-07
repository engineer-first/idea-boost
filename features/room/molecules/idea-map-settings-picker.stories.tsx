import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import {
  IdeaMapSettingsPicker,
  type IdeaMapSettingsPickerProps,
} from "./idea-map-settings-picker";

function Editable(props: IdeaMapSettingsPickerProps) {
  const [settings, setSettings] = useState<IdeaMapSettings>(props.settings);
  return (
    <IdeaMapSettingsPicker
      {...props}
      settings={settings}
      onChange={setSettings}
    />
  );
}

const meta = {
  title: "Room/IdeaMapSettingsPicker",
  component: IdeaMapSettingsPicker,
  args: { settings: DEFAULT_IDEA_MAP_SETTINGS, onChange: () => {} },
  render: (args) => <Editable {...args} />,
} satisfies Meta<typeof IdeaMapSettingsPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "いまの軸" };
export const Custom: Story = {
  name: "自分で書いた軸・十字の背景",
  args: {
    settings: { axisLabels: { y: "おいしさ", x: "安さ" }, background: "cross" },
  },
};
export const Disabled: Story = {
  name: "変えられない",
  args: { disabled: true },
};
