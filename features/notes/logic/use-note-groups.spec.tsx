// useNoteGroups（永続グループの状態とプロトコル化）の単体テスト。
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildGroup } from "@/contracts/room-protocol.fixture";
import { useNoteGroups } from "./use-note-groups";

describe("useNoteGroups", () => {
  const send = vi.fn();

  beforeEach(() => {
    send.mockReset();
  });

  function setup() {
    return renderHook(() => useNoteGroups({ send }));
  }

  it("snapshot で groups を復元する（未指定なら空）", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildPhaseStep(1),

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        groups: [buildGroup()],
      }),
    );
    expect(result.current.groups).toHaveLength(1);

    act(() =>
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildPhaseStep(1),

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    expect(result.current.groups).toHaveLength(0);
  });

  it("group:updated は既存を置換し、未知なら追加する", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "group:updated",
        group: buildGroup({ id: "g1", name: "A" }),
      }),
    );
    act(() =>
      result.current.applyMessage({
        type: "group:updated",
        group: buildGroup({ id: "g1", name: "B" }),
      }),
    );
    expect(result.current.groups).toEqual([
      expect.objectContaining({ id: "g1", name: "B" }),
    ]);
  });

  it("group:deleted で該当グループを取り除く", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "group:updated",
        group: buildGroup({ id: "g1" }),
      }),
    );
    act(() =>
      result.current.applyMessage({ type: "group:deleted", groupId: "g1" }),
    );
    expect(result.current.groups).toHaveLength(0);
  });

  it("createGroup は楽観追加して group:create を送る", () => {
    const { result } = setup();
    act(() => result.current.createGroup("課題A", ["note-1", "note-2"]));

    expect(result.current.groups).toHaveLength(1);
    const created = result.current.groups[0];
    expect(created).toMatchObject({
      name: "課題A",
      noteIds: ["note-1", "note-2"],
    });

    expect(send).toHaveBeenCalledTimes(1);
    const sent = send.mock.calls[0]?.[0];
    expect(sent).toMatchObject({
      type: "group:create",
      group: expect.objectContaining({
        id: created?.id,
        name: "課題A",
        noteIds: ["note-1", "note-2"],
      }),
    });
  });

  it("renameGroup は楽観反映して group:update-name を送る", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "group:updated",
        group: buildGroup({ id: "g1", name: "旧名" }),
      }),
    );

    act(() => result.current.renameGroup("g1", "新名"));

    expect(result.current.groups[0]?.name).toBe("新名");
    expect(send).toHaveBeenCalledWith({
      type: "group:update-name",
      groupId: "g1",
      name: "新名",
    });
  });

  it("フリーボード（exclusive）では付箋を前のグループから抜き、流れに沿う整理では抜かない", () => {
    const a = "11111111-1111-4111-8111-111111111111";
    const b = "22222222-2222-4222-8222-222222222222";
    const c = "33333333-3333-4333-8333-333333333333";
    const d = "44444444-4444-4444-8444-444444444444";
    const snapshot = (groups: ReturnType<typeof buildGroup>[]) => ({
      type: "snapshot" as const,
      phaseRevision: 0,
      notes: [],
      members: [],
      phase: buildPhaseStep(1),
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" as const },
      serverNow: Date.now(),
      groups,
    });
    const flow = setup();
    act(() =>
      flow.result.current.applyMessage(
        snapshot([buildGroup({ noteIds: [a, b, c] })]),
      ),
    );
    act(() => flow.result.current.createGroup("新しい", [a, d]));
    expect(flow.result.current.groups[0]?.noteIds).toEqual([a, b, c]);

    const free = setup();
    act(() =>
      free.result.current.applyMessage(
        snapshot([buildGroup({ noteIds: [a, b, c] })]),
      ),
    );
    act(() =>
      free.result.current.createGroup("新しい", [a, d], { exclusive: true }),
    );
    expect(free.result.current.groups.map((group) => group.noteIds)).toEqual([
      [b, c],
      [a, d],
    ]);
  });
});
