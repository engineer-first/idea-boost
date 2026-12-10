"use client";

import { useOutcomePrd } from "../logic/use-outcome-prd";
import type { ConnectPrdDoc } from "../logic/use-prd-doc";
import { PrdConnectorGuide } from "../molecules/prd-connector-guide";
import { OutcomePrdView } from "../organisms/outcome-prd-view";

export type OutcomePrdProps = {
  roomId: string;
  /** 同時に書く文書の接続。テストと stories で差し替える。 */
  connect?: ConnectPrdDoc;
};

/**
 * 成果の PRD の下書き。この成果を見られる人どうしで、同じ文を同時に書く（ADR 0042）。
 * 決めた内容・節の書き手・自分の AI の案内は REST で読み、本文は同時に書く文書から出す。
 */
export function OutcomePrd({ roomId, connect }: OutcomePrdProps) {
  const { data, loading, loadError, load, prdDoc } = useOutcomePrd(roomId, {
    connect,
  });
  return (
    <OutcomePrdView
      data={data}
      loading={loading}
      loadError={loadError}
      onRetry={() => void load()}
      doc={prdDoc.doc}
      awareness={prdDoc.awareness}
      status={prdDoc.status}
      peers={prdDoc.peers}
      onReload={() => window.location.reload()}
      guide={
        data?.connector ? (
          <PrdConnectorGuide
            roomId={roomId}
            signInRequired={data.connector.signInRequired}
          />
        ) : undefined
      }
    />
  );
}
