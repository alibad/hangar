"use client";

import { ArrowUpRight, Box, ChartNoAxesCombined, Earth, Play } from "lucide-react";
import { useRef, useState } from "react";

export const chapters = [
  { name: "World", title: "Find the work.", description: "Group projects by purpose, see what needs attention, and pick up Codex or Claude sessions in context.", image: "/showcase/world.webp", alt: "Hangar World showing an island with sample projects", icon: Earth },
  { name: "Engine Room", title: "Run the tools.", description: "See which services are running and which models fit the memory on your machine.", image: "/showcase/models.webp", alt: "Hangar’s model catalog showing hardware requirements and fit", icon: Box },
  { name: "Products", title: "See what reaches people.", description: "Review usage and feedback where sources are connected, then prepare the next outreach test.", image: "/showcase/products.webp", alt: "Stack Quest’s distribution workspace in Hangar, using sample activity counts", icon: ChartNoAxesCombined },
] as const;

export function HangarWalkthrough({ film }: { film?: { duration: number; chapterSeconds: number[] } }) {
  const [selected, setSelected] = useState(0);
  const [watching, setWatching] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const chapter = chapters[selected];
  const watch = () => { setWatching(true); heading.current?.focus(); };

  return <div className="hg-tour" id="walkthrough">
    <div className="hg-viewer">
      <div className="hg-viewer-bar"><span><i /> Hangar / {watching ? "Overview" : chapter.name}</span><span>Sample workspace</span></div>
      {watching && film ? <>
        <video ref={video} controls autoPlay playsInline preload="metadata" poster={chapter.image} aria-label="Hangar narrated product walkthrough">
          <source src="/walkthroughs/hangar-overview.mp4" type="video/mp4" />
          <track kind="captions" src="/walkthroughs/hangar-overview.vtt" srcLang="en" label="English" />
        </video>
        <div className="hg-film-nav" role="group" aria-label="Jump to video chapter">
          {chapters.map(({ name }, index) => <button key={name} type="button" onClick={() => {
            if (video.current) video.current.currentTime = film.chapterSeconds[index] ?? 0;
          }}>{name}</button>)}
          <button type="button" onClick={() => { setWatching(false); heading.current?.focus(); }}>Back to screenshots</button>
        </div>
      </> : <div className="hg-shot">
        <img src={chapter.image} alt={chapter.alt} width={1536} height={960} fetchPriority={selected === 0 ? "high" : "auto"} />
        {film && <button className="hg-play" type="button" onClick={watch}><Play size={17} fill="currentColor" /> Play walkthrough <small>{film.duration}s</small></button>}
      </div>}
    </div>
    <h2 ref={heading} className="sr-only" tabIndex={-1}>Explore Hangar</h2>
    <div className="hg-chapters" role="group" aria-label="Walkthrough chapters">
      {chapters.map(({ name, title, icon: Icon }, index) => <button key={name} type="button" aria-pressed={selected === index} onClick={() => {
        setSelected(index); setWatching(false);
      }}>
        <Icon size={19} aria-hidden="true" /><span><strong>{name}</strong><small>{title}</small></span><ArrowUpRight size={13} aria-hidden="true" />
      </button>)}
    </div>
    <p className="hg-chapter-description" aria-live="polite">{chapter.description}</p>
  </div>;
}
