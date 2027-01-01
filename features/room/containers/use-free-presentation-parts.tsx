"use client";

import { useTranslations } from "next-intl";
import type { ProtocolMember } from "@/contracts/room-protocol";
import type { UseFreePresentationResult } from "../logic/use-free-presentation";
import { FreeInvestmentResultPanel } from "../molecules/free-investment-result";
import { FreeInvestmentStepper } from "../molecules/free-investment-stepper";
import { FreePresentationStatus } from "../molecules/free-presentation-status";

/**
 * フリーボードの発表と投資（ADR 0048・0049）を、盤面に渡す部品にする。
 * 投資の結果は、次の発表を始めるまで右上から見返せる。フリーボード以外では何も出さない。
 */
export function useFreePresentationParts({
  enabled,
  freePresentation,
  currentUserId,
  members,
  connectedUserIds,
  connected,
}: {
  /** フリーボードの盤面か。 */
  enabled: boolean;
  freePresentation: UseFreePresentationResult;
  currentUserId: string;
  members: readonly ProtocolMember[];
  connectedUserIds: readonly string[];
  connected: boolean;
}) {
  const t = useTranslations("app.freePresentation");
  if (!enabled) return {};
  const { presentation, investment, investCase } = freePresentation;
  const investee = investCase
    ? members.find((member) => member.userId === investCase.presenter.userId)
    : undefined;
  return {
    freePresentation: {
      presenting: presentation !== null,
      investing: freePresentation.investing,
      onStart: freePresentation.start,
      onStop: freePresentation.stop,
    },
    freePresentationStatus: presentation ? (
      <FreePresentationStatus
        presentation={presentation}
        currentUserId={currentUserId}
        members={members}
        connectedUserIds={connectedUserIds}
        disabled={!connected}
        onAdvance={freePresentation.advance}
        onMove={freePresentation.move}
        onStop={freePresentation.stop}
        investment={
          presentation.invest
            ? {
                mine: investment.mine,
                totals:
                  investment.result?.presentationId === presentation.id
                    ? investment.result.totals
                    : null,
                onClose: freePresentation.closeInvestment,
              }
            : undefined
        }
      />
    ) : investment.result ? (
      <FreeInvestmentResultPanel result={investment.result} members={members} />
    ) : undefined,
    freeInvestmentControl: investCase ? (
      <FreeInvestmentStepper
        investCase={investCase}
        name={investee?.name || investCase.presenter.name || t("formerMember")}
        disabled={!connected}
        onChange={freePresentation.invest}
      />
    ) : undefined,
  };
}
