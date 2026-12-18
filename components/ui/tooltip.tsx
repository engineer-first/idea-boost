"use client";

// Tooltip の薄いラッパー。Radix の機能を保ちつつ shadcn 風のスタイルと
// data-slot を提供する。
// ボタンに名前や説明を添えるときは Hint を使う（DESIGN.md「ヒント」）。
// 並んだボタンは 1 つの TooltipProvider で包むと、隣へ移ったときに待たずに出る。
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as React from "react";
import { cn } from "@/lib/utils";

// 指してからヒントが出るまでの待ち。ブラウザの title（1 秒ほど）より短くする。
export const HINT_DELAY_MS = 200;

// Hint が TooltipProvider の中にいるかを知るための印。外なら Hint が自分で包む。
const InsideProvider = React.createContext(false);

const TooltipProvider = ({
  delayDuration = HINT_DELAY_MS,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) => (
  <InsideProvider.Provider value={true}>
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  </InsideProvider.Provider>
);

const Tooltip = (props: React.ComponentProps<typeof TooltipPrimitive.Root>) => (
  <TooltipPrimitive.Root data-slot="tooltip-root" {...props} />
);

const TooltipTrigger = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TooltipPrimitive.Trigger
    ref={ref}
    data-slot="tooltip-trigger"
    className={className}
    {...props}
  />
));
TooltipTrigger.displayName = "TooltipTrigger";

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 4, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      data-slot="tooltip-content"
      sideOffset={sideOffset}
      className={cn(
        "z-50 overflow-hidden rounded-lg border border-border bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-tool",
        "data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0",
        "data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
        className,
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = "TooltipContent";

type HintProps = Omit<
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger>,
  "children" | "asChild"
> & {
  // 出す文。空なら出さない。
  label: React.ReactNode;
  // 1 つの要素（ボタン）。ref と props を受け取れること。
  children: React.ReactElement;
  side?: React.ComponentProps<typeof TooltipPrimitive.Content>["side"];
  align?: React.ComponentProps<typeof TooltipPrimitive.Content>["align"];
  contentClassName?: string;
  // 開くかを親が決めるとき（初めてだけ数秒出す、など）。渡さなければ指す・移るで開く。
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

// フォーカスでヒントを出すのは、Tab・矢印キーで移ったときだけにする。
// Enter で開いたダイアログの最初のボタンや、Escape で閉じて戻ったボタン、
// ポインターで押した後のフォーカスでは出さない（出すと Escape が 2 回要る）。
const NAVIGATION_KEYS = new Set([
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
]);
let navigatedByKeyboard = false;
let tracking = false;
function trackInput() {
  if (tracking || typeof document === "undefined") return;
  tracking = true;
  document.addEventListener(
    "pointerdown",
    () => {
      navigatedByKeyboard = false;
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (event) => {
      navigatedByKeyboard = NAVIGATION_KEYS.has(event.key);
    },
    true,
  );
}

// ボタンに名前や説明を添える部品。title 属性の代わりに使う（DESIGN.md「ヒント」）。
// 指して 0.2 秒、Tab・矢印キーで移ったらすぐ出し、タッチでは出さない。
// Dialog の Trigger などの asChild の中に置けるよう、受け取った props と ref はボタンへ渡す。
const Hint = React.forwardRef<HTMLButtonElement, HintProps>(
  (
    {
      label,
      children,
      side,
      align,
      contentClassName,
      onFocus,
      open,
      onOpenChange,
      ...props
    },
    ref,
  ) => {
    const inside = React.useContext(InsideProvider);
    React.useEffect(trackInput, []);
    // 文が空の間も同じ木を保ち、文が付いたり外れたりしてもボタンを作り直さない。
    const empty = label === undefined || label === null || label === "";
    // ボタンの名前と違う文は、開いていない間も説明として読み上げに渡す（title と同じ）。
    const childProps = children.props as { "aria-label"?: string };
    const describes =
      typeof label === "string" && !empty && label !== childProps["aria-label"];
    const trigger = describes
      ? React.cloneElement(children, {
          "aria-description": label,
        } as React.HTMLAttributes<HTMLElement>)
      : children;
    const hint = (
      <Tooltip open={empty ? false : open} onOpenChange={onOpenChange}>
        <TooltipTrigger
          ref={ref}
          asChild
          {...props}
          onFocus={(event) => {
            onFocus?.(event);
            // 既定の動きを止めると、Radix はフォーカスでヒントを開かない。
            if (!navigatedByKeyboard) event.preventDefault();
          }}
        >
          {trigger}
        </TooltipTrigger>
        {empty ? null : (
          <TooltipContent
            side={side}
            align={align}
            className={cn("max-w-xs", contentClassName)}
          >
            {label}
          </TooltipContent>
        )}
      </Tooltip>
    );
    return inside ? hint : <TooltipProvider>{hint}</TooltipProvider>;
  },
);
Hint.displayName = "Hint";

export { Hint, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
