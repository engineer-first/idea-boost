import { describe, expect, it } from "vitest";
import { EMPTY_FOLLOW_THROUGH_PLAN } from "@/contracts/outcome-follow-through";
import {
  applyNextStepChange,
  buildCheckInIcs,
  checkInReturnPath,
  defaultCheckInDate,
  draftHypothesis,
  formatHypothesis,
} from "./follow-through";

describe("仮説の一文", () => {
  it("決まった課題と案から、誰と代わりの手段を空けた下書きを作る", () => {
    expect(
      draftHypothesis({
        issue: "席が見つからない",
        question: "どうすれば",
        idea: "空席マップ",
      }),
    ).toEqual({
      who: "",
      problem: "席が見つからない",
      method: "空席マップ",
      alternative: "",
      difference: "",
    });
  });

  it("空いた所は穴のまま見せて一文にする", () => {
    const hypothesis = {
      who: "初めて来た学生",
      problem: "席が見つからない",
      method: "空席マップ",
      alternative: "",
      difference: "着く前に分かる",
    };
    expect(formatHypothesis(hypothesis, "ja")).toBe(
      "もし初めて来た学生の席が見つからないを空席マップで助ければ、［代わりの手段］より選ばれる。なぜなら着く前に分かる。",
    );
    expect(formatHypothesis(hypothesis, "en")).toBe(
      "If we help 初めて来た学生 with 席が見つからない through 空席マップ, they will choose it over [current alternative], because 着く前に分かる.",
    );
  });
});

describe("チェックイン", () => {
  it("既定は日本時間で今日から7日後", () => {
    // 2026-11-30 23:30 JST
    expect(defaultCheckInDate(Date.UTC(2026, 10, 30, 14, 30))).toBe(
      "2026-12-07",
    );
  });

  it("戻り先は同じ成果画面で、戻ってきたと分かる印を付ける", () => {
    expect(checkInReturnPath("8b0d5a9e-5f43-4f1f-9d0a-2f7f5d1e2a11")).toBe(
      "/completed-rooms/8b0d5a9e-5f43-4f1f-9d0a-2f7f5d1e2a11?checkin=1",
    );
  });

  it("終日の予定を1件だけ持つ ics を作り、本文は入れずリンクだけ載せる", () => {
    const ics = buildCheckInIcs({
      date: "2026-12-07",
      url: "https://example.test/completed-rooms/x?checkin=1",
      title: "次の一歩を見返す, Idea Boost",
      description: "やったこと；学びを書く",
      uid: "uid-1",
      now: Date.UTC(2026, 10, 30, 14, 30),
    });
    expect(ics.split("\r\n")).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Idea Boost//Check-in//JA",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:uid-1",
      "DTSTAMP:20261130T143000Z",
      "DTSTART;VALUE=DATE:20261207",
      "DTEND;VALUE=DATE:20261208",
      "SUMMARY:次の一歩を見返す\\, Idea Boost",
      "DESCRIPTION:やったこと；学びを書く\\n\\nhttps://example.test/compl",
      " eted-rooms/x?checkin=1",
      "URL:https://example.test/completed-rooms/x?checkin=1",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ]);
  });
});

describe("次の一歩の変更", () => {
  const a = {
    id: "8b0d5a9e-5f43-4f1f-9d0a-2f7f5d1e2a11",
    owner: "山田",
    action: "聞く",
    due: null,
    status: "planned",
  } as const;
  const b = { ...a, id: "4c6f1d2e-8a1b-4c3d-9e7f-0a1b2c3d4e5f", owner: "佐藤" };

  it("ほかの人が足した一歩を残したまま、自分の変更を当て直す", () => {
    expect(
      applyNextStepChange([a, b], { kind: "add", step: { ...a, id: "c" } }),
    ).toEqual([a, b, { ...a, id: "c" }]);
    expect(
      applyNextStepChange([a, b], { kind: "status", id: a.id, status: "done" }),
    ).toEqual([{ ...a, status: "done" }, b]);
    expect(applyNextStepChange([a, b], { kind: "remove", id: a.id })).toEqual([
      b,
    ]);
  });

  it("もう無い一歩への変更や、上限を超える追加はしない", () => {
    expect(
      applyNextStepChange([b], { kind: "status", id: a.id, status: "done" }),
    ).toBeNull();
    expect(applyNextStepChange([b], { kind: "remove", id: a.id })).toBeNull();
    expect(applyNextStepChange([a], { kind: "add", step: a })).toBeNull();
    expect(
      applyNextStepChange(
        Array.from({ length: 10 }, (_, index) => ({ ...a, id: String(index) })),
        { kind: "add", step: { ...a, id: "x" } },
      ),
    ).toBeNull();
  });
});
