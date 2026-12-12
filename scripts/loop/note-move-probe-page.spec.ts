import { afterEach, describe, expect, it } from "vitest";
import { voteStickerCount } from "./note-move-probe-page.mjs";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("付箋に貼った投票シールを数える", () => {
  it("付箋の外の札の層に描かれたシールも、その付箋のシールとして数える", () => {
    document.body.innerHTML = `
      <div data-testid="note-card" data-note-id="n1"></div>
      <div data-testid="board-vote-badge-n1">
        <span data-vote-sticker-id="s1"></span>
        <span data-vote-sticker-id="s2"></span>
      </div>
      <div data-testid="note-card" data-note-id="n2"></div>
      <div data-testid="board-vote-badge-n2">
        <span data-vote-sticker-id="s3"></span>
      </div>`;
    const card = document.querySelector('[data-note-id="n1"]') as Element;
    expect(voteStickerCount(card)).toBe(2);
  });

  it("札が付箋の中にあるときも数える", () => {
    document.body.innerHTML = `
      <div data-testid="note-card" data-note-id="n1">
        <span data-vote-sticker-id="s1"></span>
      </div>`;
    const card = document.querySelector('[data-note-id="n1"]') as Element;
    expect(voteStickerCount(card)).toBe(1);
  });
});
