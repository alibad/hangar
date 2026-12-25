"use client";

import { useEffect, useState } from "react";
import Picks, { pickFocus } from "@/components/products/instagram-picks";
import type { MobileRequest } from "./use-report";

/** The same review page as on the desktop. An email link names the app and video to open first. */
export default function Reels({ request, emblem }: { request: MobileRequest; emblem: (host: string, name: string) => React.ReactNode }) {
  const [focus, look] = useState(() => pickFocus(location.hash));
  useEffect(() => {
    const change = () => look(pickFocus(location.hash));
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return <Picks request={request} emblem={emblem} focus={focus} />;
}
