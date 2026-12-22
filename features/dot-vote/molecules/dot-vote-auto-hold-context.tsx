"use client";

import { createContext } from "react";

/** 投票のステップを、イチオシのシールを持った状態から始めるか（1 人で見るデモ）。 */
export const DotVoteAutoHoldContext = createContext(false);
