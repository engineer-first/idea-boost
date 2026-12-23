import { type ComponentType, lazy, Suspense } from "react";
export default function dynamic<P extends object>(
  load: () => Promise<ComponentType<P> | { default: ComponentType<P> }>,
) {
  const Lazy = lazy(async () => {
    const got = await load();
    return "default" in got ? got : { default: got };
  }) as unknown as ComponentType<P>;
  // biome-ignore lint/correctness/noComponentHookFactories: next/dynamic の代わりなので、呼ばれるたびに部品を返す。
  return function Dynamic(props: P) {
    return (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}
