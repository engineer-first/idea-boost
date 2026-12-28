// テストと stories 用の音声認識（Web Speech API）の偽物。本番から import しない。
// available() / install() の返り値と、認識の開始・結果・終了を外から起こせる。

type Availability =
  "available" | "downloadable" | "downloading" | "unavailable";
type Options = { langs: string[]; processLocally: boolean };

export type FakeSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally: boolean;
  started: boolean;
  stopped: boolean;
  aborted: boolean;
  emitStart: () => void;
  emitResult: (transcript: string, isFinal: boolean) => void;
  emitError: (error: string) => void;
  emitEnd: () => void;
};

export type FakeSpeechRecognitionControl = {
  availableCalls: Options[];
  installCalls: Options[];
  instances: FakeSpeechRecognition[];
  last: () => FakeSpeechRecognition | undefined;
  finishInstall: (ok: boolean) => void;
  restore: () => void;
};

export function installFakeSpeechRecognition({
  availability,
  autoStart = false,
  startThrows = false,
  alreadyInstalled = false,
}: {
  availability: Availability;
  /** start() で、すぐに start イベントを起こす（stories で押したらすぐ聞いている形にする）。 */
  autoStart?: boolean;
  /** start() で例外を投げる（端末内の認識を始められないブラウザ）。 */
  startThrows?: boolean;
  /** 認識データは端末にある。install() がすぐ済む（そのサイトで初めての Chrome は、あっても downloadable と答える）。 */
  alreadyInstalled?: boolean;
}): FakeSpeechRecognitionControl {
  const control: FakeSpeechRecognitionControl = {
    availableCalls: [],
    installCalls: [],
    instances: [],
    last: () => control.instances.at(-1),
    finishInstall: () => {},
    restore: () => {},
  };

  class Recognition extends EventTarget implements FakeSpeechRecognition {
    lang = "";
    continuous = false;
    interimResults = false;
    processLocally = false;
    started = false;
    stopped = false;
    aborted = false;
    onstart: ((event: Event) => void) | null = null;
    onresult: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onend: ((event: Event) => void) | null = null;

    constructor() {
      super();
      control.instances.push(this);
    }

    static available(options: Options): Promise<Availability> {
      control.availableCalls.push(options);
      return Promise.resolve(availability);
    }

    static install(options: Options): Promise<boolean> {
      control.installCalls.push(options);
      if (alreadyInstalled) return Promise.resolve(true);
      return new Promise((resolve) => {
        control.finishInstall = resolve;
      });
    }

    start() {
      if (startThrows)
        throw new DOMException("not supported", "NotSupportedError");
      this.started = true;
      if (autoStart) queueMicrotask(() => this.emitStart());
    }
    stop() {
      this.stopped = true;
    }
    abort() {
      this.aborted = true;
    }
    emitStart() {
      this.onstart?.(new Event("start"));
    }
    emitResult(transcript: string, isFinal: boolean) {
      const alternative = { transcript, confidence: 1 };
      const result = Object.assign([alternative], { isFinal });
      this.onresult?.({ resultIndex: 0, results: [result] });
    }
    emitError(error: string) {
      this.onerror?.({ error });
    }
    emitEnd() {
      this.onend?.(new Event("end"));
    }
  }

  const target = window as unknown as Record<string, unknown>;
  const previous = target.SpeechRecognition;
  target.SpeechRecognition = Recognition;
  control.restore = () => {
    if (previous === undefined) delete target.SpeechRecognition;
    else target.SpeechRecognition = previous;
  };
  return control;
}
