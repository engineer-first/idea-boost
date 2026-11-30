import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import {
  Card,
  CardFeedback,
  CardForm,
  ConfirmRemoveButton,
  TextField,
} from "./follow-through-card";

/** 次の一歩の各カードが使う、枠・入力・保存ボタン・知らせ・消す確認。 */
function Sample({
  feedback,
  stale,
  dirty,
}: {
  feedback: "saved" | "error" | "outdated" | null;
  stale: boolean;
  dirty: boolean;
}) {
  return (
    <Card title="カードの見出し" description="カードの説明文。">
      <CardForm dirty={dirty} saving={null} onSubmit={fn()}>
        <TextField label="入力欄" value="書いた内容" onChange={fn()} />
      </CardForm>
      <ConfirmRemoveButton
        label="「書いた内容」を消す"
        title="「書いた内容」を消しますか？"
        description="この成果を見られる参加者全員の一覧から消え、元に戻せません。"
        cancel="消さない"
        confirm="消す"
        busy={false}
        onConfirm={fn()}
      />
      <CardFeedback
        section="hypothesis"
        feedback={feedback ? { section: "hypothesis", kind: feedback } : null}
        stale={stale}
        dirty={dirty}
        onReset={fn()}
      />
    </Card>
  );
}

const meta = {
  title: "Room/FollowThroughCard",
  component: Sample,
  args: { feedback: null, stale: false, dirty: true },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-3xl p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Sample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Dirty: Story = {};
export const Saved: Story = { args: { feedback: "saved", dirty: false } };
export const SaveError: Story = { args: { feedback: "error" } };
export const Outdated: Story = { args: { feedback: "outdated" } };
export const Stale: Story = { args: { stale: true } };
