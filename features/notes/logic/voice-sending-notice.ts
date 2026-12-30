// 声をサーバーへ送って文字にすることを、このブラウザで伝え終えた記録（この端末だけ）。
// 送り先や扱いを変えたら版を上げ、もう一度伝える。
const STORAGE_KEY = "voice-input-sending-accepted:r1";

export function hasNoticedVoiceSending(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberVoiceSendingNotice(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // 保存できないブラウザでは、次に押したときにもう一度伝える。
  }
}
