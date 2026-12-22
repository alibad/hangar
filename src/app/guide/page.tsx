import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Image from "next/image";
import { ArrowDown, ArrowRight, ArrowUpRight, Code2 } from "lucide-react";
import type { Metadata } from "next";
import { createElement } from "react";
import { PUBLIC_SITE_URL, PUBLIC_SITE_TITLE, PUBLIC_SITE_DESCRIPTION } from "@/lib/public-site";
import { isHostedRuntime } from "@/lib/runtime";
import HostedOnboarding from "@/components/hosted-onboarding";
import { HangarWalkthrough } from "@/components/hangar-walkthrough";
import "./guide.css";

const repository = "https://github.com/alibad/hangar";

export const metadata: Metadata = {
  title: PUBLIC_SITE_TITLE,
  description: PUBLIC_SITE_DESCRIPTION,
  alternates: { canonical: PUBLIC_SITE_URL },
  openGraph: {
    type: "website", siteName: "Hangar", url: PUBLIC_SITE_URL,
    title: PUBLIC_SITE_TITLE, description: PUBLIC_SITE_DESCRIPTION,
    images: [{ url: "/social/console.png", width: 1200, height: 630, alt: "Hangar" }],
  },
  twitter: { card: "summary_large_image", title: PUBLIC_SITE_TITLE, description: PUBLIC_SITE_DESCRIPTION, images: ["/social/console.png"] },
};

function availableFilm() {
  if (isHostedRuntime() && process.env.HANGAR_PUBLISH_WALKTHROUGH !== "1") return undefined;
  const assets = join(process.cwd(), "public", "walkthroughs");
  if (!["hangar-overview.mp4", "hangar-overview.vtt"].every(name => existsSync(join(assets, name)))) return undefined;
  try {
    const film = JSON.parse(readFileSync(join(assets, "hangar-overview.json"), "utf8")) as { duration: number; chapterSeconds: number[] };
    return Number.isInteger(film.duration) && film.duration > 0 && film.chapterSeconds?.length === 3 &&
      film.chapterSeconds.every(value => Number.isFinite(value) && value >= 0 && value < film.duration) ? film : undefined;
  } catch { return undefined; }
}

export default function GuidePage() {
  const film = availableFilm();
  return <div className="hangar-site">
    <header className="hg-nav">
      <div className="hg-shell">
        <a href="/" className="hg-brand"><Image src="/icons/icon-192.png" alt="" width={34} height={34} />Hangar</a>
        <nav aria-label="Site navigation">
          <a href="#walkthrough">Walkthrough</a>
          <a href={repository} target="_blank" rel="noreferrer"><Code2 size={16} aria-hidden="true" /> GitHub</a>
          <a href="#setup" className="hg-nav-cta">Get started <ArrowUpRight size={15} aria-hidden="true" /></a>
        </nav>
      </div>
    </header>
    <script src="https://www.humanquest.net/embed/hq-ai-path.js" async />
    {createElement("hq-ai-path", { "data-stop": "console", "data-theme": "day" },
      <a href="https://www.humanquest.net/ai-patterns">Human Quest · AI Path</a>
    )}
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Hangar", url: PUBLIC_SITE_URL,
        description: PUBLIC_SITE_DESCRIPTION, applicationCategory: "DeveloperApplication", operatingSystem: "macOS, Windows, Linux",
        codeRepository: repository, publisher: { "@type": "Organization", name: "Human Quest", url: "https://www.humanquest.net/" },
      }).replace(/</g, "\\u003c") }} />
      <div className="hg-shell hg-hero">
        <section className="hg-intro" aria-labelledby="hg-title">
          <p className="hg-kicker">Local workspace for builders</p>
          <h1 id="hg-title">A home for<br className="hg-wide-break" /> everything<br className="hg-wide-break" /> you build<span>.</span></h1>
          <p className="hg-lede">See your projects, agent sessions and local AI tools in one place. Follow the work from first idea to feedback from real users.</p>
          <div className="hg-actions">
            <a href="#setup" className="hg-primary">Set up Hangar <ArrowRight size={18} aria-hidden="true" /></a>
            <a href="#walkthrough" className="hg-secondary">{film ? "Watch walkthrough" : "Explore Hangar"} <ArrowDown size={17} aria-hidden="true" /></a>
          </div>
          <p className="hg-platforms">Open source <span /> Runs on your machine</p>
        </section>
        <HangarWalkthrough film={film} />
      </div>

      <section className="hg-setup" id="setup" aria-labelledby="hg-setup-title">
        <div className="hg-shell hg-setup-layout">
          <div>
            <p className="hg-kicker">Get started</p>
            <h2 id="hg-setup-title">Bring Hangar<br /> to your machine.</h2>
            <p>Give the setup prompt to Codex or Claude Code. Your agent checks what is installed, chooses a model that fits, and verifies that the local console works.</p>
            <p className="hg-local">Open your console at <a href="http://localhost:8003">localhost:8003</a> after setup.</p>
          </div>
          <HostedOnboarding />
        </div>
      </section>
    </main>
    <footer className="hg-footer"><div className="hg-shell">
      <span>Hangar by <a href="https://www.humanquest.net/">Human Quest</a></span>
      <a href={repository} target="_blank" rel="noreferrer">View source <ArrowUpRight size={14} aria-hidden="true" /></a>
    </div></footer>
  </div>;
}
