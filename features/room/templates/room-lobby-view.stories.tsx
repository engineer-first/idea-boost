import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { fn } from "storybook/test";
import { Toaster, useToasterPosition } from "@/components/ui/sonner";
import type { BoardMode } from "@/contracts/board-mode";
import { defaultFlowSteps, type FlowSteps } from "@/contracts/flow-steps";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import { buildLobbyPhase } from "@/contracts/phase.fixture";
import { recipeConsultationFixture } from "@/contracts/recipe-consult.fixture";
import { buildMembers } from "@/contracts/room-protocol.fixture";
import { getRoomRecipe, roomRecipeFlowSteps } from "@/contracts/room-recipes";
import type { StartPhase } from "@/contracts/start-phase";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import { skippedStepsOf } from "../logic/flow-step-order";
import { buildRoomNameControls } from "../logic/room-name.fixture";
import { findCurrentRoomRecipe } from "../logic/room-recipe";
import { buildLobbyMembers } from "../organisms/lobby-members.fixture";
import { RoomLobbyView, type RoomLobbyViewProps } from "./room-lobby-view";

const ME = "11111111-1111-4111-8111-111111111111";
const LOBBY_PHASE = buildLobbyPhase();

const avatarControls = {
  pending: false,
  disabled: false,
  error: null,
  cycle: fn(),
};

const stepMinutesControls = {
  stepMinutes: {},
  disabled: false,
  change: fn(),
};

const baseArgs: RoomLobbyViewProps = {
  roomName: buildRoomNameControls(),
  avatarChange: avatarControls,
  stepMinutes: stepMinutesControls,
  members: buildMembers(3, ME),
  currentUserId: ME,

  phase: LOBBY_PHASE,
  inviteCode: "AB12CD",
  inviteUrl: "https://idea-flow.example/invite/AB12CD",
  connectionStatus: "open",
  isStarting: false,
  onStart: fn(),
  onLeave: fn(),
  isLeaving: false,
};

const meta = {
  title: "Room/RoomLobbyView",
  component: RoomLobbyView,
  parameters: { layout: "fullscreen" },
  args: baseArgs,
  decorators: [
    (Story) => (
      <div style={{ height: "100vh" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RoomLobbyView>;

export default meta;
type Story = StoryObj<typeof meta>;

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------

export const HostSolo: Story = {
  name: "操作中の参加者・1 人",
  args: { members: buildMembers(1, ME) },
};

export const HostSoloWithAiInvite: Story = {
  name: "操作中の参加者・1 人・AI の空き席とキャラの名乗り",
  args: {
    members: buildMembers(1, ME),
    onInviteAi: fn(),
    introduceCharacter: true,
  },
};

export const HostSix: Story = {
  name: "操作中の参加者・6 人",
  args: { members: buildMembers(6, ME) },
};

// 前のルームから退出した知らせなどの通知が、右下の「スタート」「退出する」を覆わず上中央に出ることを見る。
// 位置は container（RoomLobby）と同じく上中央に替える。
function DepartureToast() {
  useToasterPosition("top-center");
  useEffect(() => {
    const id = toast.success("朝の相談から退出しました", {
      duration: Infinity,
    });
    return () => {
      toast.dismiss(id);
    };
  }, []);
  return <Toaster />;
}

export const WithNotification: Story = {
  name: "通知が出ている・6 人",
  args: { members: buildMembers(6, ME) },
  decorators: [
    (Story) => (
      <>
        <Story />
        <DepartureToast />
      </>
    ),
  ],
};

// ---------------------------------------------------------------------------
// 参加者（ゲスト）
// ---------------------------------------------------------------------------

export const GuestTwo: Story = {
  name: "参加者・2 人",
  args: { members: buildMembers(2, ME) },
};

export const GuestSix: Story = {
  name: "参加者・6 人",
  args: { members: buildMembers(6, ME) },
};

// ---------------------------------------------------------------------------
// 処理中・接続
// ---------------------------------------------------------------------------

export const Starting: Story = {
  name: "開始処理中",
  args: { isStarting: true },
};

// 接続直後は snapshot 前なので、テーマ見出しは高さだけ保った空欄になる。
export const Connecting: Story = {
  name: "接続中",
  args: {
    connectionStatus: "connecting",
    roomName: buildRoomNameControls({
      loaded: false,
      name: null,
      draft: "",
      disabled: true,
    }),
  },
};

export const Reconnecting: Story = {
  name: "再接続中",
  args: { connectionStatus: "closed" },
};

export const Leaving: Story = {
  name: "退出処理中",
  args: { isLeaving: true },
};

// ---------------------------------------------------------------------------
// カタログ（状態網羅）
// ---------------------------------------------------------------------------

export const AllParticipationStates: Story = {
  name: "一覧: 参加人数",
  render: () => {
    const states: { label: string; count: number }[] = [
      { label: "操作中の参加者・1 人", count: 1 },
      { label: "操作中の参加者・3 人", count: 3 },
      { label: "操作中の参加者・6 人", count: 6 },
      { label: "操作中の参加者・12 人", count: 12 },
      { label: "操作中の参加者・20 人", count: 20 },
      { label: "参加者・2 人", count: 2 },
      { label: "参加者・6 人", count: 6 },
      { label: "参加者・15 人", count: 15 },
    ];
    return (
      <div className="flex flex-col gap-10 p-4">
        {states.map(({ label, count }) => (
          <div key={label} className="flex flex-col gap-2">
            <span className="font-mono text-xs text-muted-foreground">
              {label}
            </span>
            <div className="min-h-[640px] overflow-hidden rounded-xl border border-border">
              <RoomLobbyView {...baseArgs} members={buildMembers(count, ME)} />
            </div>
          </div>
        ))}
      </div>
    );
  },
};

export const AllInteractionStates: Story = {
  name: "一覧: 役割・接続",
  render: () => {
    const states: { label: string; props: Partial<RoomLobbyViewProps> }[] = [
      { label: "Host", props: {} },
      { label: "Guest", props: {} },
      { label: "Starting", props: { isStarting: true } },
      { label: "Connecting", props: { connectionStatus: "connecting" } },
      { label: "Reconnecting", props: { connectionStatus: "closed" } },
      { label: "Leaving", props: { isLeaving: true } },
    ];
    return (
      <div className="flex flex-col gap-10 p-4">
        {states.map(({ label, props }) => (
          <div key={label} className="flex flex-col gap-2">
            <span className="font-mono text-xs text-muted-foreground">
              {label}
            </span>
            <div className="min-h-[640px] overflow-hidden rounded-xl border border-border">
              <RoomLobbyView {...baseArgs} {...props} />
            </div>
          </div>
        ))}
      </div>
    );
  },
};

export const Connected: Story = { args: { connectionStatus: "open" } };

// 前のルームから抜けて入ったときは、同じ欄に赤くない案内を出す。
export const ArrivedFromOtherRoom: Story = {
  args: {
    connectionStatus: "open",
    failureNotice: {
      message: "朝の相談から退出しました",
      onDismiss: fn(),
      tone: "info",
    },
  },
};

// 設定を変えられなかったときは、閉じるか状態が届き直すまで上の帯で知らせる。
export const SettingFailed: Story = {
  args: {
    connectionStatus: "open",
    failureNotice: {
      message: "時間を変えられませんでした。もう一度お試しください。",
      onDismiss: fn(),
    },
  },
};

export const AuthRequired: Story = {
  args: { connectionStatus: "auth-required" },
};

export const Unavailable: Story = {
  args: { connectionStatus: "unavailable" },
};

export const UnnamedRoom: Story = {
  args: { roomName: buildRoomNameControls({ name: null, draft: "" }) },
};

export const MemberDisconnected: Story = {
  name: "参加者が通信切断中",
  args: { connectedUserIds: [ME] },
};
export const AvatarChanging: Story = {
  name: "顔を変更中",
  args: {
    avatarChange: {
      pending: true,
      disabled: true,
      error: null,
      cycle: fn(),
    },
  },
};

export const HostFour: Story = {
  name: "円卓風・4人",
  args: {
    onInviteAi: fn(),
    members: buildLobbyMembers(4, ME),
    roomName: buildRoomNameControls({ name: "チームのアイデア会議" }),
    displayName: {
      open: false,
      draft: "はな",
      pending: false,
      error: null,
      disabled: false,
      request: fn(),
      onDraftChange: fn(),
      onOpenChange: fn(),
      onConfirm: fn(),
    },
  },
};

// 左端の顔が背景の飾りに最も近づく並び。名前・「あなた」が飾りに重ならないことを見る。
export const HostThreeWithAiInvite: Story = {
  name: "操作中の参加者・3 人・AI の空き席",
  args: { ...HostFour.args, members: buildLobbyMembers(3, ME) },
};

export const HostTwenty: Story = {
  name: "最大20人",
  args: {
    onInviteAi: fn(),
    ...HostFour.args,
    members: buildLobbyMembers(20, ME),
  },
};

export const BackgroundSolo: Story = {
  name: "背景・1人",
  args: {
    ...HostFour.args,
    roomName: buildRoomNameControls({ name: null }),
    members: [
      { ...buildLobbyMembers(1, ME)[0], name: "りおまる", avatarId: "face-04" },
    ],
  },
};

export const LongNames: Story = {
  name: "20人・長い同名と通信切断",
  args: {
    ...HostTwenty.args,
    members: buildLobbyMembers(20, ME).map((member) => ({
      ...member,
      name: "アイデアを考えているメンバー",
    })),
    connectedUserIds: [ME],
  },
};

// 長いテーマ。スマホ縦（360）で語の途中や1文字だけで折り返さないことを見る。
export const LongTheme: Story = {
  name: "長いテーマ",
  args: {
    roomName: buildRoomNameControls({
      name: "朝練の生徒が通学バスで毎日座れず重い荷物で立ち続ける問題",
    }),
  },
};

export const AvatarError: Story = {
  name: "顔の変更に失敗",
  args: {
    ...HostFour.args,
    avatarChange: {
      ...avatarControls,
      error: "送信できませんでした。もう一度お試しください。",
    },
  },
};

export const Empty: Story = { args: { members: [] } };

// 開始待ちで AI に流れを相談した後。左の枠の一番下に、返ってきた見本のカードが出る。
export const RecipeConsulted: Story = {
  name: "AI に流れを相談した後",
  args: {
    recipeConsult: {
      state: { remaining: 1, consultations: [recipeConsultationFixture] },
      pending: false,
      failed: false,
      disabled: false,
      consult: fn(),
      apply: fn(),
      applyDisabled: false,
      currentRecipeId: null,
    },
  },
};

// 2 回とも返事が来ずに使い切った後。押せない相談の欄は出さず、見本のチップから選ぶ。
export const RecipeConsultUsedUp: Story = {
  name: "AI の相談を使い切った後（返事なし）",
  args: {
    recipeConsult: {
      state: { remaining: 0, consultations: [] },
      pending: false,
      failed: false,
      disabled: true,
      consult: fn(),
      apply: fn(),
      applyDisabled: false,
      currentRecipeId: null,
    },
  },
};

// 作った直後のルームと同じ 14 ステップから始め、並べ替え・足す・外す・時間・種類・見本が
// どれもその場で効く開始待ち。流れの見え方と、変えた後の見え方を本物に近い形で確かめる。
function ArrangeableLobby(props: RoomLobbyViewProps) {
  const [steps, setSteps] = useState<FlowSteps>(() => defaultFlowSteps([], 1));
  const [minutes, setMinutes] = useState<StepMinutesMap>({});
  const [startPhase, setStartPhase] = useState<StartPhase>(1);
  const [boardMode, setBoardMode] = useState<BoardMode>("flow");
  const [axes, setAxes] = useState<IdeaMapSettings>(DEFAULT_IDEA_MAP_SETTINGS);
  const skipped = skippedStepsOf(steps, startPhase, []);
  const skipTo = (next: typeof skipped) =>
    setSteps(defaultFlowSteps(next, startPhase));
  return (
    <RoomLobbyView
      {...props}
      stepMinutes={{
        stepMinutes: minutes,
        disabled: false,
        change: (step, value) =>
          setMinutes((current) => ({ ...current, [step]: value })),
      }}
      ideaMapSettings={{
        ideaMapSettings: axes,
        disabled: false,
        change: setAxes,
      }}
      skippedSteps={{
        skippedSteps: skipped,
        disabled: false,
        toggle: (key) =>
          skipTo(
            skipped.includes(key)
              ? skipped.filter((candidate) => candidate !== key)
              : [...skipped, key],
          ),
        replace: skipTo,
      }}
      flowSteps={{ flowSteps: steps, disabled: false, arrange: setSteps }}
      startPhase={{
        startPhase,
        disabled: false,
        change: (next) => {
          setStartPhase(next);
          setSteps(defaultFlowSteps([], next));
        },
      }}
      boardMode={{ boardMode, disabled: false, change: setBoardMode }}
      noteStyle={{ noteStyle: "sticky", disabled: false, change: fn() }}
      recipeConsult={{
        state: { remaining: 2, consultations: [] },
        pending: false,
        failed: false,
        disabled: false,
        consult: fn(),
        applyDisabled: false,
        currentRecipeId: findCurrentRoomRecipe(skipped, minutes, steps, 1),
        apply: (id) => {
          const recipe = getRoomRecipe(id);
          setSteps(
            roomRecipeFlowSteps(recipe, 1) ??
              defaultFlowSteps(recipe.skippedSteps, 1),
          );
          setMinutes(recipe.stepMinutes);
        },
      }}
    />
  );
}

export const Arrangeable: Story = {
  name: "流れを組み替えられる開始待ち",
  args: { ...HostFour.args, members: buildLobbyMembers(3, ME) },
  render: (args) => <ArrangeableLobby {...args} />,
};

export const ArrangeableTwenty: Story = {
  name: "流れを組み替えられる開始待ち・20人",
  args: { ...HostTwenty.args },
  render: (args) => <ArrangeableLobby {...args} />,
};
