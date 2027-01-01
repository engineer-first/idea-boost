import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useRef } from "react";
import { expect, fn, screen, userEvent } from "storybook/test";
import { useCandidateAction } from "../logic/use-candidate-action";
import { CandidateActionOverlay } from "./candidate-action-overlay";

function Example({
  excluded,
  onAction,
}: {
  excluded: boolean;
  onAction: () => void;
}) {
  const noteRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLButtonElement>(null);
  const action = useCandidateAction({
    noteId: "note-1",
    excluded,
    available: true,
    suppressed: false,
    isSelected: true,
    isHovered: false,
    disabled: false,
    pending: false,
    noteRef,
    surfaceRef,
    onAction,
    onDismiss: () => {},
  });
  return (
    <div
      ref={noteRef}
      className="m-10 size-40 border border-line-strong bg-card"
    >
      <button
        ref={surfaceRef}
        type="button"
        aria-label="付箋"
        className="size-full"
        onContextMenu={(event) => {
          event.preventDefault();
          action.openMenu();
        }}
      />
      <CandidateActionOverlay
        action={action}
        noteId="note-1"
        content="朝の準備に時間がかかる"
        excluded={excluded}
        noteRef={noteRef}
        surfaceRef={surfaceRef}
      />
    </div>
  );
}

const meta = {
  title: "Notes/CandidateActionOverlay",
  component: Example,
  args: { excluded: false, onAction: fn() },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 選んだ付箋の外に「除外」を出す。 */
export const Exclude: Story = {
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: /朝の準備/ }),
    );
    await expect(args.onAction).toHaveBeenCalledOnce();
  },
};

/** 除外した付箋には「戻す」を出す。 */
export const Restore: Story = { args: { excluded: true } };

/** 右クリック・Shift+F10 で開くメニュー。 */
export const Menu: Story = {
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("button", { name: "付箋" }),
    });
    await expect(await screen.findByRole("menuitem")).toBeVisible();
  },
};
