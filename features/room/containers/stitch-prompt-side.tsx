import { useAiConnect } from "@/features/ai-connect";
import type { useAiRequests } from "../logic/use-ai-requests";
import type { useStitchPrompt } from "../logic/use-stitch-prompt";
import { AiAssistThread } from "../molecules/ai-assist-thread";
import { StitchPromptPanel } from "../molecules/stitch-prompt-panel";

/** 画面案の依頼文の欄。本文の編集と、自分の AI に直してもらうやり取りをつなぐ。 */
export function StitchPromptSide({
  stitchPrompt,
  aiRequests,
  connected,
}: {
  stitchPrompt: ReturnType<typeof useStitchPrompt>;
  aiRequests: ReturnType<typeof useAiRequests>;
  connected: boolean;
}) {
  const aiConnect = useAiConnect();
  return (
    <StitchPromptPanel
      text={stitchPrompt.text}
      openBlanks={stitchPrompt.openBlanks}
      examples={stitchPrompt.examples}
      requesting={stitchPrompt.requesting}
      disabled={!connected}
      copied={stitchPrompt.copied}
      copyFailed={stitchPrompt.copyFailed}
      openBlocked={stitchPrompt.openBlocked}
      onTextChange={stitchPrompt.setText}
      onSaveNow={stitchPrompt.saveNow}
      onRequestExamples={stitchPrompt.requestExamples}
      onFillBlank={stitchPrompt.fillBlank}
      onCopyAndOpen={stitchPrompt.copyAndOpen}
      onClose={() => stitchPrompt.setOpen(false)}
      editorLocked={aiRequests.pending("stitch-prompt") !== null}
      assist={
        aiRequests.available ? (
          <AiAssistThread
            listening={aiRequests.listening}
            requests={aiRequests.requests.filter(
              (request) => request.kind === "stitch-prompt",
            )}
            disabled={!connected}
            onSend={(message) => {
              stitchPrompt.saveNow();
              return aiRequests.ask({
                kind: "stitch-prompt",
                message,
                draft: stitchPrompt.text,
              });
            }}
            onCancel={aiRequests.cancel}
            onUndo={(request) => {
              if (request.kind !== "stitch-prompt") return;
              stitchPrompt.setText(request.before);
              stitchPrompt.saveNow();
            }}
            onConnect={() => aiConnect?.open("free-board")}
          />
        ) : undefined
      }
    />
  );
}
