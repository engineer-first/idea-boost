// RoomDO・AccountDO を日本に近い場所へ作るための配置ヒント。
//
// Durable Object は最初の get() を受けたときに作られ、その後は場所を変えない。
// 何も指定しないと最初のアクセス元の近くに作られるため、海外からの最初のアクセスや
// Cloudflare 側の経路しだいで日本から遠い場所に置かれることがある。
// `apac-ne`（アジア太平洋の北東）を渡し、日本の利用者に近い場所を希望する。
//
// これは希望（best effort）で保証ではない。Cloudflare は「ヒントの場所から遅延が
// 小さいデータセンター」に作るとしており、日本国内に置くことは約束しない。
// 既に作られた DO の場所は変わらない（ヒントは最初の get() だけが使われる）。
// 詳細は docs/operations/data-location.md。
export const DURABLE_OBJECT_LOCATION_HINT: DurableObjectLocationHint =
  "apac-ne";

/**
 * 名前から DO の stub を、配置ヒントつきで取得する。
 * RoomDO（ルーム ID）と AccountDO（ユーザー ID）はこの関数だけで取得する。
 */
export function namedDurableObject<
  T extends Rpc.DurableObjectBranded | undefined,
>(namespace: DurableObjectNamespace<T>, name: string): DurableObjectStub<T> {
  return namespace.get(namespace.idFromName(name), {
    locationHint: DURABLE_OBJECT_LOCATION_HINT,
  });
}

/**
 * Cloudflare の一覧が返す ID（16 進）から、既にある DO の stub を取得する。
 * 名前空間の違う ID は例外になる。一時の処理（room-ai-leftovers-api.ts）と一緒に外す。
 */
export function existingDurableObject<
  T extends Rpc.DurableObjectBranded | undefined,
>(namespace: DurableObjectNamespace<T>, id: string): DurableObjectStub<T> {
  return namespace.get(namespace.idFromString(id), {
    locationHint: DURABLE_OBJECT_LOCATION_HINT,
  });
}
