import type { AiConnectionsResponse } from "./ai-connections";

const URL = "https://ideaboost.dev/api/mcp";

/** つなぐ先だけがあり、まだ何もつないでいない人。 */
export function emptyAiConnectionsFixture(
  overrides: Partial<AiConnectionsResponse> = {},
): AiConnectionsResponse {
  return { url: URL, signInRequired: false, connections: [], ...overrides };
}

/** Claude と Cursor をつないだ人。Cursor はまだトークンを受け取った記録が無い。 */
export function connectedAiConnectionsFixture(): AiConnectionsResponse {
  return emptyAiConnectionsFixture({
    connections: [
      {
        name: "Claude",
        connectedAt: Date.UTC(2026, 11, 1, 3),
        lastUsedAt: Date.UTC(2026, 11, 9, 3),
      },
      {
        name: "Cursor",
        connectedAt: Date.UTC(2026, 11, 8, 3),
        lastUsedAt: null,
      },
    ],
  });
}
