import { describe, expect, it } from "vitest";
import type { BoardImage } from "@/contracts/board-image";
import type { FreeInvestmentResult } from "@/contracts/free-investment";
import {
  boardMaterialsFromRoom,
  prdBoardMaterialsText,
} from "./prd-board-materials";

const image = (id: string, seq: number, kind: BoardImage["kind"]) =>
  ({ id, seq, kind, x: 0, y: 0, width: 100, height: 100 }) as BoardImage;
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const P = "33333333-3333-4333-8333-333333333333";

describe("boardMaterialsFromRoom", () => {
  it("画面は番号の順に、コードの画面は読めた要約を添え、投資の合計は発表の順と画面の番号で名前なしにする", () => {
    const result: FreeInvestmentResult = {
      presentationId: "44444444-4444-4444-8444-444444444444",
      budget: 20,
      closedAt: 1,
      totals: [
        {
          turnIndex: 1,
          presenterUserId: P,
          name: "ハル",
          amount: 7,
          imageIds: [B, "55555555-5555-4555-8555-555555555555"],
        },
      ],
    };
    const materials = boardMaterialsFromRoom(
      [image(B, 2, "code"), image(A, 1, "image")],
      { [B]: "見出し: 返却する" },
      result,
    );
    expect(materials).toEqual({
      screens: [
        { number: 1, kind: "image" },
        { number: 2, kind: "code", summary: "見出し: 返却する" },
      ],
      investment: {
        budget: 20,
        totals: [{ order: 2, screens: [2], amount: 7 }],
      },
    });
    expect(JSON.stringify(materials)).not.toContain("ハル");
  });
  it("画面も投資の結果も無ければ null", () => {
    expect(boardMaterialsFromRoom([], {}, null)).toBeNull();
  });
});

describe("prdBoardMaterialsText", () => {
  const t = (key: string, values?: Record<string, string | number>) =>
    `${key}${values ? JSON.stringify(values) : ""}`;
  it("画面と投資の合計を行に書き、長い要約は 1 行に詰めて切る", () => {
    const text = prdBoardMaterialsText(
      {
        screens: [
          { number: 1, kind: "image" },
          { number: 2, kind: "code", summary: `見出し\n  ${"あ".repeat(200)}` },
        ],
        investment: {
          budget: 20,
          totals: [
            { order: 1, screens: [2], amount: 12 },
            { order: 2, screens: [], amount: 0 },
          ],
        },
      },
      t,
    );
    const lines = text.split("\n");
    expect(lines[0]).toBe("screensHeading");
    expect(lines[1]).toBe('- image{"number":1}');
    expect(lines[2]).toMatch(/^- code\{"number":2,"summary":"見出し あ+…"\}$/);
    expect(lines[2].length).toBeLessThan(160);
    expect(lines[3]).toBe('investmentHeading{"budget":20}');
    expect(lines[4]).toBe('- total{"order":1,"screens":"2","amount":12}');
    expect(lines[5]).toBe('- totalNoScreens{"order":2,"amount":0}');
  });
});
