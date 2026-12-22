import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { isHostedRuntime } from "@/lib/runtime";
import LocalConsole from "./local-console";

export const metadata: Metadata = {
  title: "Hangar Mobile",
  manifest: "/mobile.webmanifest",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function MobilePage() {
  if (isHostedRuntime()) notFound();
  return <LocalConsole />;
}
