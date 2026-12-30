import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useRef, useState } from "react";
import { fn } from "storybook/test";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { installFakeSpeechRecognition } from "../logic/fake-speech-recognition.fixture";
import { VoiceInputSettingProvider } from "../molecules/voice-input-setting";
import {
  PrivateNotesToolbar,
  type PrivateNotesToolbarProps,
} from "./private-notes-toolbar";

const singleNote = buildNote({
  id: "single-note",
  visibility: "private",
  content: "追加した付箋の下書き",
});

const manyNotes = Array.from({ length: 8 }, (_, index) =>
  buildNote({
    id: `many-note-${index + 1}`,
    visibility: "private",
    content: `付箋 ${index + 1}`,
  }),
);

const meta = {
  title: "Notes/PrivateNotesToolbar",
  component: PrivateNotesToolbar,
  args: {
    notes: [
      buildNote({
        visibility: "private",
        content: "利用者の困りごとを書き出す",
      }),
      buildNote({
        id: "note-2",
        visibility: "private",
        content: "別の視点も考える",
      }),
    ],
    disabled: false,
    selectedNoteId: null,
    canDeleteNote: true,
    canCreateNote: true,
    canMoveNote: true,
    canEditNote: true,
    onSelect: fn(),
    onAdd: fn(),
    onContentChange: fn(),
    onDelete: fn(),
    onDragStart: fn(),
  },
} satisfies Meta<typeof PrivateNotesToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {};

export const SharingStep: Story = {
  args: {
    canCreateNote: false,
    canDeleteNote: false,
    sharingHint: "自分の番で発表できます",
  },
};

/** 自分の番でない人が付箋を一覧の外へ運ぼうとしている間。高さは SharingStep と同じ。 */
export const SharingStepPublishBlocked: Story = {
  args: {
    canCreateNote: false,
    canDeleteNote: false,
    sharingHint: "自分の番になったら出せます",
    sharingHintEmphasized: true,
  },
};

export const Collapsed: Story = {
  args: { defaultExpanded: false },
};

export const Empty: Story = {
  args: { notes: [] },
};

export const WritingWorkspace: Story = {
  args: { presentation: "workspace" },
  render: (args) => (
    <div className="h-[720px] w-full">
      <PrivateNotesToolbar {...args} />
    </div>
  ),
};

export const EmptyWritingWorkspace: Story = {
  args: { presentation: "workspace", notes: [] },
  render: (args) => (
    <div className="h-[720px] w-full">
      <PrivateNotesToolbar {...args} />
    </div>
  ),
};

export const WritingWorkspaceWithExamples: Story = {
  args: {
    presentation: "workspace",
    exampleNotes: [
      "（例）どうすれば、小さいタスクを忘れずに取り組めるだろう？",
      "（例）どうすれば、買い物を忘れずに安くできるだろう？",
    ],
  },
  render: (args) => (
    <div className="h-[720px] w-full">
      <PrivateNotesToolbar {...args} />
    </div>
  ),
};

export const Single: Story = {
  args: { notes: [singleNote] },
};

export const Many: Story = {
  args: { notes: manyNotes },
};

export const DraggingPlaceholder: Story = {
  args: {
    notes: manyNotes.slice(0, 4),
    dropPlaceholder: {
      noteId: "many-note-2",
    },
  },
};

export const Disconnected: Story = {
  args: { disabled: true },
};

export const ResultStep: Story = {
  args: { editingDisabled: true },
};

const delayedNewNote = buildNote({
  id: "delayed-new-note",
  visibility: "private",
  content: "",
});
const longNote = buildNote({
  id: "long-note",
  visibility: "private",
  content: "改行を含めた長文の下書き。\n".repeat(120).slice(0, 2000),
});

function DelayedAdditionExample(args: PrivateNotesToolbarProps) {
  const [notes, setNotes] = useState([singleNote]);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [receipt, setReceipt] = useState<
    { operationId: string; noteId: string } | undefined
  >();
  const pendingContentRef = useRef("");
  useEffect(() => {
    if (!adding) return;
    const timer = window.setTimeout(() => {
      const insertedNote = {
        ...delayedNewNote,
        content: pendingContentRef.current,
      };
      setNotes((current) => [...current, insertedNote]);
      setReceipt({
        operationId: "delayed-addition",
        noteId: insertedNote.id,
      });
      setAdding(false);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [adding]);
  return (
    <PrivateNotesToolbar
      {...args}
      notes={notes}
      selectedNoteId={selectedNoteId}
      noteCreationPending={adding}
      noteCreationReceipt={receipt}
      onAdd={(content) => {
        if (adding || notes.some((note) => note.id === delayedNewNote.id))
          return null;
        pendingContentRef.current = content ?? "";
        setAdding(true);
        return "delayed-addition";
      }}
      onSelect={setSelectedNoteId}
      onContentChange={(id, content) =>
        setNotes((current) =>
          current.map((note) => (note.id === id ? { ...note, content } : note)),
        )
      }
    />
  );
}

export const DelayedAddition: Story = {
  parameters: {
    docs: {
      description: {
        story:
          "入力欄へ本文を書いてEnterを押すと、追加応答を1.8秒遅らせます。待ち時間に別の操作をしたときは、その操作と入力中の本文を優先します。サーバー保存の検証には使いません。",
      },
    },
  },
  render: (args) => <DelayedAdditionExample {...args} />,
};

export const LongText: Story = { args: { notes: [longNote, ...manyNotes] } };

export const DraftAwaitingConfirmation: Story = {
  args: {
    notes: [singleNote],
    draftValue: () => "入力した本文。サーバー受理の確認はまだです。",
  },
  parameters: {
    docs: {
      description: {
        story:
          "ACK前の下書きを持つ表示用の例です。受理済みや共有済みは示しません。",
      },
    },
  },
};

export const EmptyWritingWorkspaceWithExamples: Story = {
  ...WritingWorkspaceWithExamples,
  args: { ...WritingWorkspaceWithExamples.args, notes: [] },
};

/** 端末内で声を文字にできるブラウザでは、入力欄の右端にマイクを出す（VOICE_INPUT が有効な環境）。 */
export const WithVoiceInput: Story = {
  beforeEach: () =>
    installFakeSpeechRecognition({ availability: "available", autoStart: true })
      .restore,
  decorators: [
    (Story) => (
      <VoiceInputSettingProvider enabled>
        <Story />
      </VoiceInputSettingProvider>
    ),
  ],
};

/** たたんだ入力欄（追加執筆）で、マイクを押して聞いている間。右端に波が並んでも入力欄が潰れないか。 */
export const WithVoiceInputListeningCollapsed: Story = {
  args: { workspaceCollapsible: true, presentation: "workspace" },
  beforeEach: () =>
    installFakeSpeechRecognition({ availability: "available", autoStart: true })
      .restore,
  decorators: WithVoiceInput.decorators,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "声で書く" }),
    );
  },
};

/** たたんだ入力欄で、声を送ることを伝えている間（マイクの許可を待つ所で止める）。スマホ幅でも入力欄が潰れないか。 */
export const WithVoiceInputSendingNoticeCollapsed: Story = {
  args: { workspaceCollapsible: true, presentation: "workspace" },
  beforeEach: () => {
    window.localStorage.clear();
    const speech = installFakeSpeechRecognition({
      availability: "unavailable",
    });
    const { mediaDevices } = navigator;
    const getUserMedia = mediaDevices.getUserMedia;
    mediaDevices.getUserMedia = () => new Promise(() => {});
    return () => {
      mediaDevices.getUserMedia = getUserMedia;
      speech.restore();
    };
  },
  decorators: [
    (Story) => (
      <VoiceInputSettingProvider enabled endpoint="/api/rooms/room-1/voice">
        <Story />
      </VoiceInputSettingProvider>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "声で書く" }),
    );
  },
};

/** マイクを拒否された後。入力欄の右端に理由を出す。 */
let deniedSpeech: ReturnType<typeof installFakeSpeechRecognition> | undefined;
export const WithVoiceInputDenied: Story = {
  beforeEach: () => {
    deniedSpeech = installFakeSpeechRecognition({ availability: "available" });
    return deniedSpeech.restore;
  },
  decorators: WithVoiceInput.decorators,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "声で書く" }),
    );
    const recognition = deniedSpeech?.last();
    recognition?.emitError("not-allowed");
    recognition?.emitEnd();
  },
};
