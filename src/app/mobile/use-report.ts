import { useCallback, useEffect, useRef, useState } from "react";
import { workspaceResponse } from "@/lib/workspace-response";

export type MobileRequest = (path: "activity" | "portfolio" | "handoff" | "reels" | "reel", options: RequestInit) => Promise<Response>;

export function useReport<T>(path: "activity" | "portfolio" | "reels", delay: number, request: MobileRequest) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [last, setLast] = useState(0);
  const current = useRef<AbortController | null>(null);
  const refresh = useCallback(async (force = false) => {
    if (document.hidden || (current.current && !force)) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setRefreshing(true);
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const result = await workspaceResponse<T>(await request(path, { cache: "no-store", signal: controller.signal }));
      if (current.current === controller) { setData(result); setLast(Date.now()); setError(""); }
    } catch {
      if (current.current === controller) setError("Could not refresh " + path + ".");
    } finally {
      clearTimeout(timer);
      if (current.current === controller) { current.current = null; setRefreshing(false); }
    }
  }, [path, request]);
  useEffect(() => {
    const resume = () => { if (!document.hidden) void refresh(true); };
    const offline = () => setError("Offline. Reconnect before approving.");
    resume();
    const timer = setInterval(() => void refresh(), delay);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      clearInterval(timer); current.current?.abort(); current.current = null;
    };
  }, [delay, refresh]);
  return { data, error, refresh, refreshing, last };
}
