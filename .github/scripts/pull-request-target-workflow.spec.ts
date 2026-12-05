// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const directory = new URL("../workflows/", import.meta.url);

// 2026-12-02 から GitHub は public リポジトリの pull_request_target を、
// Actions のポリシーで許可しない限り起動前に止める（startup_failure）。
// https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target
describe("pull_request_target を使わない", () => {
  for (const name of readdirSync(directory).filter((name) =>
    name.endsWith(".yml"),
  )) {
    it(`${name} は既定で止められる pull_request_target で起動しない`, () => {
      const workflow = parse(
        readFileSync(new URL(name, directory), "utf8"),
      ) as { on?: unknown };
      const triggers =
        typeof workflow.on === "string"
          ? [workflow.on]
          : Array.isArray(workflow.on)
            ? workflow.on
            : Object.keys((workflow.on ?? {}) as object);
      expect(triggers).not.toContain("pull_request_target");
    });
  }
});
