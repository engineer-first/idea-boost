import { VOICE_SAMPLE_RATE } from "@/contracts/voice-input";

// マイクの音から声のある所だけを切り出す計算。ブラウザの API に触らない。
// 話の切れ目ごとに切って送るので、話しながら文字が入り、無音は送らない（枠を使わず、無音で文も作られない）。

const FRAME = VOICE_SAMPLE_RATE / 50; // 20ms
/** この長さの間が空いたら、そこまでを 1 つの話として送る。 */
const PAUSE_FRAMES = 40; // 800ms
/** 声の出だしと終わりが欠けないよう、前後に残す長さ。 */
const PADDING_FRAMES = 15; // 300ms
/** これより短い音（キー・咳など）は声として扱わない。 */
const MIN_VOICED_FRAMES = 8; // 160ms
/** Whisper が一度に聞ける 30 秒より短く切る。 */
const MAX_FRAMES = 28 * 50;
const MIN_LEVEL = 0.004;
/** 押してすぐ話し始めた声を、まわりの音と取り違えないための上限。 */
const MAX_FIRST_NOISE = 0.01;
/** まわりの音の何倍なら声とみなすか。 */
const NOISE_RATIO = 2.5;

/** 録音の速さ（48kHz など）を 16kHz にそろえる。区間の平均を取り、高い音の折り返しを抑える。 */
export function createResampler(
  fromRate: number,
): (input: Float32Array) => Float32Array {
  const ratio = fromRate / VOICE_SAMPLE_RATE;
  let sum = 0;
  let count = 0;
  let position = 0;
  let last = 0;
  return (input) => {
    if (ratio === 1) return input;
    const output: number[] = [];
    for (const sample of input) {
      sum += sample;
      count += 1;
      position += 1;
      while (position >= ratio) {
        // 16kHz より遅い録音では、直前の値で埋める。
        if (count > 0) last = sum / count;
        output.push(last);
        position -= ratio;
        sum = 0;
        count = 0;
      }
    }
    return Float32Array.from(output);
  };
}

export type VoiceSegmenter = {
  /** 16kHz の音を足す。話の切れ目に来たら、声のある所を返す。 */
  push: (samples: Float32Array) => Float32Array[];
  /** 止めたときに、話の途中までを返す。 */
  flush: () => Float32Array[];
  /** 今の声の大きさ（0〜1）。 */
  level: () => number;
  /** 最後に声がしてからの長さ（ミリ秒）。 */
  silentMs: () => number;
};

export function createVoiceSegmenter(): VoiceSegmenter {
  let rest = new Float32Array(0);
  let frames: Float32Array[] = [];
  let voiced = 0;
  let quiet = 0;
  let silent = 0;
  let noise = 0;
  let level = 0;
  let started = 0;

  function take(): Float32Array[] {
    const spoken = frames.slice(
      0,
      frames.length - Math.max(0, quiet - PADDING_FRAMES),
    );
    const enough = voiced >= MIN_VOICED_FRAMES;
    // 次の話の出だしに使う分だけ残す。送った所は、語が重なるので残さない。
    frames = frames.slice(
      Math.max(spoken.length, frames.length - PADDING_FRAMES),
    );
    voiced = 0;
    quiet = 0;
    if (!enough) return [];
    const joined = new Float32Array(spoken.length * FRAME);
    spoken.forEach((frame, index) => {
      joined.set(frame, index * FRAME);
    });
    return [joined];
  }

  function pushFrame(frame: Float32Array): Float32Array[] {
    let power = 0;
    for (const sample of frame) power += sample * sample;
    const rms = Math.sqrt(power / frame.length);
    // 始めの 0.1 秒のいちばん静かな所を、まわりの音の大きさの見当にする。
    if (started < 5) {
      noise = Math.min(started === 0 ? MAX_FIRST_NOISE : noise, rms);
      started += 1;
    }
    const isVoice = rms > Math.max(MIN_LEVEL, noise * NOISE_RATIO);
    // まわりの音の大きさは、静かになればすぐ、うるさくなればゆっくり追う。
    noise = rms < noise ? noise * 0.8 + rms * 0.2 : noise * 1.01 + 1e-7;
    level = Math.min(1, rms * 8);
    frames.push(frame);
    if (isVoice) {
      voiced += 1;
      quiet = 0;
      silent = 0;
    } else {
      silent += 1;
      if (voiced > 0) quiet += 1;
      else if (frames.length > PADDING_FRAMES) frames.shift();
    }
    return (voiced > 0 && quiet >= PAUSE_FRAMES) || frames.length >= MAX_FRAMES
      ? take()
      : [];
  }

  return {
    push(samples) {
      const joined = new Float32Array(rest.length + samples.length);
      joined.set(rest);
      joined.set(samples, rest.length);
      const segments: Float32Array[] = [];
      let offset = 0;
      for (; offset + FRAME <= joined.length; offset += FRAME)
        segments.push(...pushFrame(joined.slice(offset, offset + FRAME)));
      rest = joined.slice(offset);
      return segments;
    },
    flush: () => (voiced > 0 ? take() : []),
    level: () => level,
    silentMs: () => silent * 20,
  };
}

export function toPcm16(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(index * 2, Math.round(clamped * 32767), true);
  });
  return bytes;
}
