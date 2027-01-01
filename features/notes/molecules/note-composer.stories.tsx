import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useRef } from "react";
import { expect, fn, screen, userEvent } from "storybook/test";
import { useNoteComposer } from "../logic/use-note-composer";
import { NoteComposer, useComposerVoiceInput } from "./note-composer";

function Example({
  compact,
  disabled,
  writesQuestion,
  onAdd,
}: {
  compact: boolean;
  disabled: boolean;
  writesQuestion: boolean;
  onAdd: (content: string) => string | null;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const voiceInput = useComposerVoiceInput();
  const composer = useNoteComposer({
    notes: [],
    listedNotes: [],
    canCreateNote: true,
    canSend: !disabled,
    creationPending: false,
    creationReceipt: undefined,
    context: undefined,
    draftKey: undefined,
    draftPhase: undefined,
    onAdd,
    onCreated: () => {},
  });
  return (
    <div className="w-80 p-4">
      <NoteComposer
        composer={composer}
        voiceInput={voiceInput}
        textareaRef={textareaRef}
        helpId="note-composer-help"
        disabled={disabled}
        editingDisabled={disabled}
        writesQuestion={writesQuestion}
        compact={compact}
      />
      <p id="note-composer-help" className="sr-only">
        Enter で追加
      </p>
    </div>
  );
}

const meta = {
  title: "Notes/NoteComposer",
  component: Example,
  args: {
    compact: false,
    disabled: false,
    writesQuestion: false,
    onAdd: fn((_content: string): string | null => "operation-1"),
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

/** Enter で付箋にし、欄をすぐ空ける。 */
export const Send: Story = {
  play: async ({ args }) => {
    const input = screen.getByRole("textbox");
    await userEvent.type(input, "朝の準備に時間がかかる{Enter}");
    await expect(args.onAdd).toHaveBeenCalledExactlyOnceWith(
      "朝の準備に時間がかかる",
    );
    await expect(input).toHaveValue("");
  },
};

/** 長い文は、欄が伸びてから中でスクロールする。 */
export const LongText: Story = {
  play: async () => {
    await userEvent.type(
      screen.getByRole("textbox"),
      "朝の準備に時間がかかる。".repeat(12),
    );
  },
};

export const Question: Story = { args: { writesQuestion: true } };
export const Compact: Story = { args: { compact: true } };
export const Disabled: Story = { args: { disabled: true } };
