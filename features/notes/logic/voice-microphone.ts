import { createResampler } from "./voice-audio";

// マイクを開き、16kHz にそろえた音を渡し続ける。使えるかは canUseMicrophone で先に確かめる。

export type Microphone = { close: () => void };

export function canUseMicrophone(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof window.AudioWorkletNode === "function"
  );
}

/** 押した操作の中で呼ぶ（Safari は、待った後に作った AudioContext を動かさない）。 */
export async function openMicrophone({
  onSamples,
  onLost,
}: {
  onSamples: (samples: Float32Array) => void;
  /** 話の途中でマイクが外れた・ブラウザに止められた。 */
  onLost: () => void;
}): Promise<Microphone> {
  const context = new AudioContext();
  let stream: MediaStream | null = null;
  const close = () => {
    for (const track of stream?.getTracks() ?? []) {
      track.onended = null;
      track.stop();
    }
    if (context.state !== "closed") void context.close();
  };
  try {
    const resumed = context.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    await Promise.all([
      resumed,
      context.audioWorklet.addModule("/voice-input-worklet.js"),
    ]);
    for (const track of stream.getTracks()) track.onended = onLost;
    const resample = createResampler(context.sampleRate);
    const capture = new AudioWorkletNode(context, "voice-input-capture", {
      numberOfOutputs: 0,
    });
    capture.port.onmessage = (event: MessageEvent<Float32Array>) =>
      onSamples(resample(event.data));
    context.createMediaStreamSource(stream).connect(capture);
    return { close };
  } catch (error) {
    close();
    throw error;
  }
}
