import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";

import { cn } from "@/lib/utils";

// 文字のあるボタンは、押せない間を白地・破線枠・補足色の文字で示す（DESIGN.md「ボタン」）。
// アイコンだけのボタンは小さく破線が騒がしいため、薄くするだけにする。
const textDisabled =
  "disabled:border-dashed disabled:border-line-strong disabled:bg-background disabled:text-muted-foreground disabled:shadow-none";
const iconDisabled = "disabled:opacity-50";

// 補助（outline）の枠は、白い地に単独で置くときだけ。ダイアログ・ポップオーバーの中では
// 枠を外して淡い面にし、枠の中に枠を重ねない（DESIGN.md「ボタン」）。キーボードのフォーカスの線と、
// 押せない間の破線は疑似クラスの側が強いので、そのまま残る。カードは淡い面で使う所（マイ付箋の欄）が
// あり、淡い面のボタンが溶けるので含めず、呼び出し側で種類を選ぶ。
// Tailwind が拾えるよう、組み立てずにそのまま書く。
const outlineInSurface = [
  "in-data-[slot=dialog-content]:border-transparent in-data-[slot=dialog-content]:bg-secondary in-data-[slot=dialog-content]:hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
  "in-data-[slot=alert-dialog-content]:border-transparent in-data-[slot=alert-dialog-content]:bg-secondary in-data-[slot=alert-dialog-content]:hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
  "in-data-[slot=popover-content]:border-transparent in-data-[slot=popover-content]:bg-secondary in-data-[slot=popover-content]:hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
];

// 押した瞬間に全体を縮め、離すと滑らかに戻す（DESIGN.md「ボタン」）。押し込みに時間をかけないのは、
// 軽いタップだと指が先に離れて何も見えないため。縮む率は --press で、幅の広いものほど小さくする。
// 縮んだ分だけ端が指から外れるとクリックにならないので、押している間は透明な ::before で受ける範囲を保つ
// （道具欄は ::after を指の当たりに使う）。
// ::before は縮めるときだけ付ける。位置の基準は scale が作るので、縮めないボタンに付けると親まで広がり、
// 外へずらして離しても実行されてしまう。
// 欄を開くボタンは、開く欄の位置がずれないよう縮めず、面を少し濃くする。動きを減らす設定も同じ。
const press = [
  "[--press:0.96] [&.w-full]:[--press:0.98] [--press-dim:rgb(from_var(--foreground)_r_g_b/14%)]",
  "transition-[color,background-color,border-color,opacity,box-shadow,scale] duration-[180ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] active:duration-0",
  "motion-safe:active:not-aria-[haspopup]:scale-(--press)",
  "motion-safe:active:not-aria-[haspopup]:before:absolute motion-safe:active:not-aria-[haspopup]:before:inset-[min(-8px,-3%)] motion-safe:active:not-aria-[haspopup]:before:content-['']",
  "active:aria-[haspopup]:inset-shadow-[0_0_0_99px_var(--press-dim)] motion-reduce:active:inset-shadow-[0_0_0_99px_var(--press-dim)]",
];
const iconPress = "[--press:0.9]";

const buttonVariants = cva(
  [
    press,
    "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-base font-medium whitespace-nowrap outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-strong",
        outline: [
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
          outlineInSurface,
        ],
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive:
          "bg-destructive font-bold text-white hover:bg-[color-mix(in_oklch,var(--destructive),var(--foreground)_15%)] focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: [
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
          textDisabled,
        ],
        xs: [
          "h-6 gap-1 rounded-lg px-2 in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
          textDisabled,
        ],
        sm: [
          "h-7 gap-1 rounded-lg px-2.5 in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
          textDisabled,
        ],
        lg: [
          "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
          textDisabled,
        ],
        icon: ["size-8", iconDisabled, iconPress],
        "icon-xs": [
          "size-6 rounded-lg in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
          iconDisabled,
          iconPress,
        ],
        "icon-sm": [
          "size-7 rounded-lg in-data-[slot=button-group]:rounded-lg",
          iconDisabled,
          iconPress,
        ],
        "icon-lg": ["size-9", iconDisabled, iconPress],
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
