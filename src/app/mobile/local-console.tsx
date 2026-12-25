"use client";

import MobileConsole, { type MobileRequest } from "./mobile-console";
import PairPhone from "./pair-phone";

const paths = { activity: "/api/mobile", portfolio: "/api/mobile/portfolio", handoff: "/api/mobile/handoff", reels: "/api/mobile/reels", reel: "/api/mobile/reels" };
const request: MobileRequest = (op, init) => fetch(paths[op], init);

export default function LocalConsole() {
  return <MobileConsole request={request} pairing={<PairPhone />} />;
}
