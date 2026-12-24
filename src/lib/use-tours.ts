"use client";

import { useEffect, useState } from "react";
import type { ToursView } from "./tours";

/** The tour library, at the same local address on every computer that can play tours. */
export const TOURS_URL = "http://127.0.0.1:3370/";

/** Whether app tours can be opened on this computer, and from which one they play. Null until known. */
export function useTours(): ToursView | null {
  const [tours, setTours] = useState<ToursView | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      fetch("/api/fleet/tours", { cache: "no-store" }).then(r => (r.ok ? r.json() : null))
        .then((view: ToursView | null) => { if (live) setTours(view); }).catch(() => { /* Asked again on the next focus. */ });
    };
    load();
    window.addEventListener("focus", load);
    return () => { live = false; window.removeEventListener("focus", load); };
  }, []);
  return tours;
}
