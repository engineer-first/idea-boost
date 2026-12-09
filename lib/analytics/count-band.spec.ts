// 人数は数そのものではなく帯で送る（定時まとめで分けるのに足り、ルームを特定しにくい）。
import { describe, expect, it } from "vitest";
import { countBand } from "./count-band";

describe("countBand", () => {
  it.each([
    [0, "0"],
    [1, "1"],
    [2, "2"],
    [3, "3-4"],
    [4, "3-4"],
    [5, "5-8"],
    [8, "5-8"],
    [9, "9-plus"],
    [40, "9-plus"],
  ])("%i 人は %s", (count, band) => {
    expect(countBand(count)).toBe(band);
  });
});
