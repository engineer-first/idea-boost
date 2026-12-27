// マイクの音を、まとめて画面側へ渡すだけの部品（AudioWorklet）。声で書くときだけ読み込む。
class VoiceInputCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(2048);
    this.length = 0;
  }

  process([channels]) {
    const input = channels?.[0];
    if (!input) return true;
    for (const sample of input) {
      this.buffer[this.length] = sample;
      this.length += 1;
      if (this.length === this.buffer.length) {
        this.port.postMessage(this.buffer.slice());
        this.length = 0;
      }
    }
    return true;
  }
}

registerProcessor("voice-input-capture", VoiceInputCapture);
