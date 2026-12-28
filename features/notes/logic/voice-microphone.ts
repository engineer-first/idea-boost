import { createResampler } from "./voice-audio";

// マイクを開き、16kHz にそろえた音を渡し続ける。使えるかは canUseMicrophone で先に確かめる。

export function canUseMicrophone(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof window.AudioWorkletNode === "function"
  );
}

/**
 * 押した操作の中で呼ぶ（Safari は、待った後に作った AudioContext を動かさない）。
 * signal で閉じる。開くのを待つ間でも、すぐに閉じる。
 */
export async function openMicrophone({
  onSamples,
  onLost,
  signal,
}: {
  onSamples: (samples: Float32Array) => void;
  /** 話の途中でマイクが外れた・ブラウザに止められた。 */
  onLost: () => void;
  signal: AbortSignal;
}): Promise<void> {
  const context = new AudioContext();
  let stream: MediaStream | null = null;
  let closed = false;
  const close = () => {
    for (const track of stream?.getTracks() ?? []) {
      track.onended = null;
      track.stop();
    }
    // Firefox は閉じた直後も state が変わらず、もう一度閉じると失敗する。
    if (!closed) void context.close();
    closed = true;
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    const resumed = context.resume();
    // 待つ前に閉じたときの失敗は、下の流れで扱う。
    resumed.catch(() => {});
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    signal.throwIfAborted();
    await Promise.all([
      resumed,
      context.audioWorklet.addModule("/voice-input-worklet.js"),
    ]);
    signal.throwIfAborted();
    for (const track of stream.getTracks()) track.onended = onLost;
    const resample = createResampler(context.sampleRate);
    const capture = new AudioWorkletNode(context, "voice-input-capture", {
      numberOfOutputs: 0,
    });
    capture.port.onmessage = (event: MessageEvent<Float32Array>) =>
      onSamples(resample(event.data));
    context.createMediaStreamSource(stream).connect(capture);
  } catch (error) {
    close();
    throw error;
  }
}
