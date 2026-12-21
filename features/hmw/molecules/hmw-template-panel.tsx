"use client";

// Step 2-1（問いの個人執筆）の入力の起点パネル。キャンバス左端に浮かせる view で、
// 「props in、コールバック out」だけでデータ層に依存しない。
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { cn } from "@/lib/utils";
import {
  HMW_GUIDE_HEADING,
  HMW_TEMPLATE_DESCRIPTION,
  HMW_TEMPLATES,
} from "../logic/hmw-content";

export type HmwTemplatePanelProps = {
  // テンプレートを選んだとき、その文言を起点に付箋を作る
  onTemplateSelect: (content: string) => void;
  disabled?: boolean;
  className?: string;
};

export function HmwTemplatePanel({
  onTemplateSelect,
  disabled = false,
  className,
}: HmwTemplatePanelProps) {
  return (
    <Card
      data-testid="hmw-template-panel"
      className={cn("w-64 shadow-tool", className)}
    >
      <CardContent className="flex flex-col gap-3 p-4">
        <p className="font-semibold text-base">{HMW_GUIDE_HEADING}</p>
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground text-xs">書き出しを選ぶ</span>
          <p className="text-muted-foreground text-xs">
            {HMW_TEMPLATE_DESCRIPTION}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {HMW_TEMPLATES.map((template, index) => (
              <Button
                key={template}
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => {
                  // 押した数を、何番目の書き出しかだけで数える（文言は送らない）。
                  void captureAnalyticsEvent("writing_hint_used", {
                    hint: "hmw-starter",
                    action: "pick",
                    starter: `template-${index + 1}`,
                  });
                  onTemplateSelect(template);
                }}
              >
                {template}
              </Button>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
