"use client";
import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type AiHandoffDelivery,
  type AiHandoffService,
  getAiHandoffLink,
  getAiHandoffServiceLabel,
} from "../logic/ai-handoff";
import styles from "./outcome-reflection.module.css";

export type AiHandoffStatus = {
  service: AiHandoffService;
  delivery: AiHandoffDelivery;
  copied: boolean;
} | null;

export type AiHandoffLinksProps = {
  /** 外部 AI に渡す依頼文。 */
  prompt: string;
  services: readonly AiHandoffService[];
  status: AiHandoffStatus;
  onOpen: (service: AiHandoffService, delivery: AiHandoffDelivery) => void;
  /** 渡す文の中身。records は決定内容と共有付箋、brief は作った制作依頼文。 */
  source?: "records" | "brief";
  /** 渡す文の全文を確かめる欄を出す。全文の欄が別にある画面では出さない。 */
  showPreview?: boolean;
};

/**
 * 依頼文を入れた状態で外部 AI を新しいタブで開くリンク。
 * 押す前に、選んだ AI のサービスへ文が渡ることを示す。
 */
export function AiHandoffLinks({
  prompt,
  services,
  status,
  onOpen,
  source = "records",
  showPreview = true,
}: AiHandoffLinksProps) {
  const messages = useTranslations("app.outcomeReflection.handoff");
  const statusService = status ? getAiHandoffServiceLabel(status.service) : "";
  return (
    <div className={styles.handoff}>
      <ul className={styles.handoffLinks}>
        {services.map((service, index) => {
          const link = getAiHandoffLink(service, prompt);
          const label = getAiHandoffServiceLabel(service);
          const delivery = messages(`delivery.${link.delivery}`);
          return (
            <li key={service}>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={messages("openIn", { service: label, delivery })}
                className={styles.handoffLink}
                onClick={() => onOpen(service, link.delivery)}
              >
                <span className={styles.handoffName}>
                  {label}
                  {index === 0 && services.length > 1 && (
                    <span className={styles.handoffBadge}>
                      {messages("recommended")}
                    </span>
                  )}
                </span>
                <span className={styles.handoffDelivery}>{delivery}</span>
                <ExternalLink aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
      <p className={styles.handoffNotice}>
        {messages(source === "brief" ? "noticeBrief" : "notice")}
      </p>
      <div aria-live="polite" className={styles.handoffStatus}>
        {status &&
          (!status.copied
            ? status.delivery === "paste"
              ? messages("copyFailedPaste", { service: statusService })
              : null
            : status.delivery === "paste"
              ? messages("pasteNow", { service: statusService })
              : messages("openedWithCopy", { service: statusService }))}
      </div>
      {showPreview && (
        <details className={styles.promptDetails}>
          <summary>{messages("preview")}</summary>
          <textarea
            aria-label={messages("previewAria")}
            readOnly
            value={prompt}
            className={styles.promptText}
          />
        </details>
      )}
    </div>
  );
}
