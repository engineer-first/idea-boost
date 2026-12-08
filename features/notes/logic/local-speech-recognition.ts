// 端末内の音声認識（Web Speech API の available / install / processLocally）を見つける。
// 入力欄はこれだけを読み、マイクの部品（use-voice-input など）は使える時にだけ遅れて読み込む。

type Availability =
  | "available"
  | "downloadable"
  | "downloading"
  | "unavailable";
type RecognitionOptions = { langs: string[]; processLocally: boolean };

type SpeechAlternative = { transcript: string };
type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<SpeechAlternative> & { isFinal: boolean }>;
};

export type LocalSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export type LocalSpeechRecognitionConstructor = {
  new (): LocalSpeechRecognition;
  available?: (options: RecognitionOptions) => Promise<Availability>;
  install?: (options: RecognitionOptions) => Promise<boolean>;
};

export function recognitionOptions(lang: string): RecognitionOptions {
  return { langs: [lang], processLocally: true };
}

/** 端末内の音声認識（available / install）を持つブラウザか。持たなければマイクの部品を読み込まない。 */
export function hasLocalSpeechRecognition(): boolean {
  return getRecognitionConstructor() !== null;
}

// 端末内の認識（available / install / processLocally）を持つ実装だけを使う。
export function getRecognitionConstructor(): LocalSpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const value = (window as unknown as Record<string, unknown>)
    .SpeechRecognition;
  if (typeof value !== "function") return null;
  const recognition = value as LocalSpeechRecognitionConstructor;
  if (
    typeof recognition.available !== "function" ||
    typeof recognition.install !== "function"
  )
    return null;
  return recognition;
}
