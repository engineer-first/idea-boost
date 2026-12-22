"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "../logic/decided-card-motion";

const ENTER_MS = 240;
const LEAVE_MS = 140;

/**
 * 盤面の知らせを、出るときと消えるときに 1 回だけ薄く動かす。中身が替わる間は動かさない。
 * 位置は動かさない。盤面は知らせの箱を測って、付箋やタイマーの置き場を決めているため。
 */
export function NoticeFade({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    // jsdom には animate が無い。
    if (!element?.animate || prefersReducedMotion()) return;
    element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: ENTER_MS,
      easing: "ease-out",
    });
    return () => leaveGhost(element);
  }, []);
  return <div ref={ref}>{children}</div>;
}

/** 本物はすぐ外し、写しだけをその場で薄くする。置き場の計算と読み上げは消えた後の形で進む。 */
function leaveGhost(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0) return;
  const ghost = element.cloneNode(true) as HTMLElement;
  for (const node of [ghost, ...ghost.querySelectorAll("*")]) {
    for (const name of ["data-testid", "data-board-fit-edge", "role", "id"])
      node.removeAttribute(name);
  }
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    zIndex: "60",
    pointerEvents: "none",
  });
  document.body.append(ghost);
  const remove = () => ghost.remove();
  ghost
    .animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: LEAVE_MS,
      easing: "ease-in",
      fill: "forwards",
    })
    .finished.then(remove, remove);
}
