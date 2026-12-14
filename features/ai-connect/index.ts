// 「自分の AI をつなぐ」（MCP）の公開境界。どの画面からも同じダイアログを開く。
export { AiConnectButton } from "./ai-connect-button";
export {
  AI_CONNECT_RETURN_PARAM,
  type AiConnectEntry,
  AiConnectProvider,
  useAiConnect,
  useAiConnectListenRoom,
  useAiConnectRefreshOn,
} from "./ai-connect-provider";
