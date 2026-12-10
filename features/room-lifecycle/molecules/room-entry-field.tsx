import type { ComponentProps, ReactNode } from "react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type RoomEntryFieldProps = Omit<
  ComponentProps<typeof Input>,
  "aria-invalid" | "aria-describedby"
> & {
  id: string;
  label: string;
  error?: string;
  // エラーが無い間だけ、エラー用の余白に出す補助（テーマの例など）。
  hint?: ReactNode;
  // 見出しと説明で何の欄か分かるときは、名前を読み上げだけに残す。
  hideLabel?: boolean;
};

// 作成・参加で入力の寸法とエラー用の余白を揃える。検証・送信処理は持たない。
export function RoomEntryField({
  id,
  label,
  error,
  hint,
  hideLabel = false,
  className,
  ...inputProps
}: RoomEntryFieldProps) {
  const errorId = `${id}-error`;
  return (
    <div>
      <Field className="gap-2">
        <FieldLabel
          htmlFor={id}
          className={cn("leading-5", hideLabel && "sr-only")}
        >
          {label}
        </FieldLabel>
        <Input
          {...inputProps}
          id={id}
          className={cn("h-11 text-base", className)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
      </Field>
      {/* 空のときも16pxのエラー2行ぶんを確保し、検証結果でボタンの位置を動かさない。 */}
      <div className="min-h-[3.25rem] pt-1">
        {error ? (
          <FieldError id={errorId} role="alert">
            {error}
          </FieldError>
        ) : (
          hint
        )}
      </div>
    </div>
  );
}
