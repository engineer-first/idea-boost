#!/usr/bin/env bash
# preview:cf 相当の環境（Next.js Worker + api-worker、サービスバインディング
# 有効）を実際に起動し、GET /api/health が 200 で ok:true を返すことを確認する。
#
# CI の build ジョブ（npm run build:cf）は OpenNext のビルドが成功するかしか
# 見ておらず、wrangler.jsonc の services 設定（サービスバインディング）が
# 正しく配線されているかはビルド成功では検証できない。このスクリプトは
# その隙間を埋める。
#
# CI とローカルの両方から `npm run smoke` で同じ手順を実行する。CI がここで
# 落ちたら、まずローカルで `npm run smoke` を動かして再現するのが最短の
# デバッグ経路になる（同じスクリプトを通るので、CI 固有の環境差分を疑う前に
# ロジック側の問題を切り分けられる）。
set -euo pipefail

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$PROJECT_DIR" || exit 1

PORT="${SMOKE_PORT:-8788}"
URL="http://localhost:${PORT}/api/health"
LOG_FILE="$(mktemp)"
PID=""
SMOKE_API_CONFIG=""

cleanup() {
  if [[ -n "$PID" ]]; then
    kill "$PID" 2>/dev/null || true
    wait "$PID" 2>/dev/null || true
  fi
  if [[ -n "$SMOKE_API_CONFIG" ]]; then
    rm -f "$SMOKE_API_CONFIG"
  fi
}
trap cleanup EXIT

if [[ ! -f workers/.dev.vars ]]; then
  echo "==> workers/.dev.vars が無いのでサンプルからコピーします"
  cp workers/.dev.vars.example workers/.dev.vars
fi

echo "==> Building (OpenNext / Cloudflare)"
npm run build:cf

echo "==> Starting preview server on :${PORT} (Next.js + api-worker, service binding)"
# 複数構成では --local が先頭Workerだけに適用されるため、疎通で使わないAIを除く。
# 同じディレクトリへ一時構成を置き、entrypoint・D1・DO・秘密設定の参照は維持する。
SMOKE_API_CONFIG="$(node --input-type=module <<'NODE'
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';
const source = 'workers/wrangler.jsonc';
const { config, error } = ts.parseConfigFileTextToJson(source, readFileSync(source, 'utf8'));
if (error) throw new Error('smoke用のWorker構成を読み取れません。');
delete config.ai;
const target = `workers/.wrangler-smoke-${randomUUID()}.json`;
writeFileSync(target, JSON.stringify(config), { flag: 'wx' });
process.stdout.write(target);
NODE
)"
npx wrangler dev --local -c wrangler.jsonc -c "$SMOKE_API_CONFIG" --port "$PORT" \
  >"$LOG_FILE" 2>&1 &
PID=$!

echo "==> Waiting for server to become ready"
ready=false
for _ in $(seq 1 30); do
  if curl -sf "$URL" >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done

if [[ "$ready" != "true" ]]; then
  echo "server did not become ready within 30s" >&2
  echo "---- wrangler log ----" >&2
  cat "$LOG_FILE" >&2
  exit 1
fi

echo "==> Checking service binding: Next.js Worker -> api-worker"
body="$(curl -sf "$URL")"
echo "response: ${body}"

if [[ "$body" != *'"ok":true'* ]]; then
  echo "unexpected response from ${URL}: ${body}" >&2
  exit 1
fi

echo "==> OK: service binding is wired correctly"

# /api/health は Worker の起動と経路だけを見る。OpenNext の実行時エラーやルーティング崩れで
# 利用者が入口から入れない状態は、画面を開かないと分からない。
for path in / /login; do
  # 200 のヘッダー後に本文の受信が止まった場合も失敗とするため、curl の終了コードも見る。
  curl_exit=0
  status="$(curl -sS --connect-timeout 5 --max-time 20 -o /dev/null -w '%{http_code}' "http://localhost:${PORT}${path}")" || curl_exit=$?
  if [[ "$curl_exit" != "0" || "$status" != "200" ]]; then
    echo "curl exit code for ${path}: ${curl_exit}" >&2
    echo "unexpected status from ${path}: ${status}" >&2
    echo "---- wrangler log ----" >&2
    cat "$LOG_FILE" >&2
    exit 1
  fi
  echo "==> OK: ${path} rendered (200)"
done

# 公開の前から開いていた画面は、前の版で決まった ID で操作を送る（ADR 0080）。ファイル名と関数名だけから
# 計算した ID で、いまビルドしたサーバーの操作に届くことを確かめる。名前が空なので、ゲストは作られない。
echo "==> Checking Server Action IDs are the same across builds"
action_id="$(node --no-warnings --input-type=module -e '
import { stableActionId } from "./scripts/stable-action-ids.mts";
process.stdout.write(stableActionId("40", "features/auth/logic/guest-identity-actions.ts", "prepareGuestIdentity"));
')"
action_result="$(curl -sS --connect-timeout 5 --max-time 20 -w '\nstatus=%{http_code}' \
  -H "Next-Action: ${action_id}" -H "Origin: http://localhost:${PORT}" \
  -H 'Accept: text/x-component' -H 'Content-Type: text/plain;charset=UTF-8' \
  --data '[{"name":""}]' "http://localhost:${PORT}/login")"
if [[ "$action_result" != *'"ok":false'* || "$action_result" != *'status=200' ]]; then
  echo "Server Action was not reached by its stable ID: ${action_result}" >&2
  exit 1
fi
echo "==> OK: Server Action answered by its stable ID"
