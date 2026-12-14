import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBoardImageInput } from "./use-board-image-input";

const png = new File([new Uint8Array([1])], "a.png", { type: "image/png" });
function transfer(files: File[], text = "") {
  return {
    files,
    types: files.length > 0 ? ["Files"] : ["text/plain"],
    getData: (type: string) => (type === "text/plain" ? text : ""),
  };
}
function paste(target: EventTarget, data: ReturnType<typeof transfer>) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: data });
  target.dispatchEvent(event);
  return event;
}
function drop(type: "dragover" | "drop", data: ReturnType<typeof transfer>) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { dataTransfer: data });
  document.body.dispatchEvent(event);
  return event;
}
afterEach(() => {
  document.body.innerHTML = "";
});

describe("useBoardImageInput", () => {
  it("板で貼った画像を置き、いつもの貼り付けを止める", () => {
    const onSources = vi.fn();
    renderHook(() =>
      useBoardImageInput({ enabled: true, onSources, onRejected: vi.fn() }),
    );
    const event = paste(document.body, transfer([png]));
    expect(event.defaultPrevented).toBe(true);
    expect(onSources).toHaveBeenCalledWith(
      [{ kind: "image", blob: png }],
      "paste",
    );
  });

  it("書いている欄への貼り付けとふつうの文は奪わない", () => {
    const onSources = vi.fn();
    renderHook(() =>
      useBoardImageInput({ enabled: true, onSources, onRejected: vi.fn() }),
    );
    const textarea = document.createElement("textarea");
    document.body.append(textarea);
    expect(paste(textarea, transfer([png])).defaultPrevented).toBe(false);
    expect(paste(document.body, transfer([], "メモ")).defaultPrevented).toBe(
      false,
    );
    expect(onSources).not.toHaveBeenCalled();
  });

  it("使えないときは何もしない", () => {
    const onSources = vi.fn();
    renderHook(() =>
      useBoardImageInput({ enabled: false, onSources, onRejected: vi.fn() }),
    );
    expect(paste(document.body, transfer([png])).defaultPrevented).toBe(false);
    expect(drop("dragover", transfer([png])).defaultPrevented).toBe(false);
  });

  it("落としたファイルを置き、受けられない形式があれば知らせる", async () => {
    const onSources = vi.fn();
    const onRejected = vi.fn();
    renderHook(() =>
      useBoardImageInput({ enabled: true, onSources, onRejected }),
    );
    expect(drop("dragover", transfer([png])).defaultPrevented).toBe(true);
    const text = new File(["x"], "a.txt", { type: "text/plain" });
    expect(drop("drop", transfer([png, text])).defaultPrevented).toBe(true);
    await waitFor(() =>
      expect(onSources).toHaveBeenCalledWith(
        [{ kind: "image", blob: png }],
        "drop",
      ),
    );
    expect(onRejected).toHaveBeenCalledWith("drop");
  });
});
