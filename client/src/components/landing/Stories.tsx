import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "../ui/icons";
import { SiteLink } from "../site/SiteLink";

type Role = "candidate" | "recruiter" | "admin";

interface Story {
  role: Role;
  who: string;
  text: string;
  shot: string;
  alt: string;
}

// Written from what each role can really do in the product, not from customer quotes.
const STORIES: Story[] = [
  {
    role: "candidate",
    who: "The candidate",
    text: "I found the job on the board and applied with a PDF and a short note. I didn't have to email anyone to check it arrived.",
    shot: "job-board",
    alt: "The public job board",
  },
  {
    role: "candidate",
    who: "The candidate",
    text: "My page shows the stages for the job I applied to, and where I am in them. I get a notification when I move.",
    shot: "candidate",
    alt: "The candidate dashboard",
  },
  {
    role: "recruiter",
    who: "The recruiter",
    text: "Each job has its own board. I drag people along it, sort by match score and keep my notes on the card.",
    shot: "recruiter",
    alt: "The recruiter dashboard",
  },
  {
    role: "admin",
    who: "The company admin",
    text: "Recruiters ask to join and I approve them. If one leaves, I can give their jobs to someone else.",
    shot: "team",
    alt: "The company's recruiter list",
  },
  {
    role: "admin",
    who: "The company admin",
    text: "A job doesn't close until I finalise it. I can see every pipeline in my company and how they're going.",
    shot: "analytics",
    alt: "Company analytics",
  },
];

const pad = (n: number) => String(n).padStart(2, "0");

/** Role stories in a draggable, snapping row. Each card is the real screen behind a tint; hovering
 *  lifts the card and lets the screen show. Buttons, the arrow keys and a drag all move the row. */
export default function Stories() {
  const trackRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);

  const step = useCallback((dir: 1 | -1) => {
    const track = trackRef.current;
    const card = track?.querySelector<HTMLElement>(".lp-story");
    if (!track || !card) return;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: dir * (card.offsetWidth + gap), behavior: reduce ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const onScroll = () => {
      const max = track.scrollWidth - track.clientWidth;
      const frac = max > 0 ? track.scrollLeft / max : 0;
      setProgress(Math.min(1, Math.max(0, frac)));
      setIndex(Math.round(frac * (STORIES.length - 1)));
    };
    onScroll();
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => track.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    const cursor = cursorRef.current;
    if (!track || !cursor || !window.matchMedia("(pointer: fine)").matches) return;
    let startX = 0;
    let startScroll = 0;
    let dragging = false;

    const onMove = (e: PointerEvent) => {
      const r = (track.parentElement ?? track).getBoundingClientRect();
      cursor.style.transform = `translate3d(${e.clientX - r.left}px, ${e.clientY - r.top}px, 0)`;
      if (dragging) track.scrollLeft = startScroll - (e.clientX - startX);
    };
    const onDown = (e: PointerEvent) => {
      dragging = true;
      startX = e.clientX;
      startScroll = track.scrollLeft;
      track.setPointerCapture(e.pointerId);
      track.dataset.dragging = "true";
    };
    const onUp = () => {
      dragging = false;
      track.dataset.dragging = "false";
    };
    track.addEventListener("pointermove", onMove);
    track.addEventListener("pointerdown", onDown);
    track.addEventListener("pointerup", onUp);
    track.addEventListener("pointercancel", onUp);
    return () => {
      track.removeEventListener("pointermove", onMove);
      track.removeEventListener("pointerdown", onDown);
      track.removeEventListener("pointerup", onUp);
      track.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      step(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      step(-1);
    }
  };

  return (
    <section id="stories" className="lp-section lp-stories">
      <header className="lp-head">
        <h2 className="lp-h2">The same hire, from three sides.</h2>
        <p className="lp-lead">What each person in it gets to do. Drag the row, use the arrows, or hover a card to see their screen.</p>
      </header>

      <div className="lp-stories-bar">
        <p className="lp-stories-count" aria-hidden>
          <b>{pad(index + 1)}</b> / {pad(STORIES.length)}
        </p>
        <span className="lp-stories-progress" aria-hidden>
          <i style={{ transform: `scaleX(${Math.max(progress, 1 / STORIES.length)})` }} />
        </span>
        <div className="lp-stories-btns">
          <button type="button" className="lp-stories-btn" onClick={() => step(-1)} aria-label="Previous story" aria-disabled={index === 0}>
            <ArrowLeftIcon size={20} />
          </button>
          <button
            type="button"
            className="lp-stories-btn"
            onClick={() => step(1)}
            aria-label="Next story"
            aria-disabled={index === STORIES.length - 1}
          >
            <ArrowRightIcon size={20} />
          </button>
        </div>
        <SiteLink to="/stories" className="lp-stories-all">
          Read the full stories
        </SiteLink>
      </div>

      <div className="lp-stories-wrap">
        <span ref={cursorRef} className="lp-stories-cursor" aria-hidden>
          Drag
        </span>
        <div
          ref={trackRef}
          className="lp-stories-track"
          tabIndex={0}
          role="group"
          aria-label="Stories by role. Use the left and right arrow keys to move."
          onKeyDown={onKeyDown}
          data-lenis-prevent-touch
        >
          {STORIES.map((story, i) => (
            <article key={i} className="lp-story" data-role={story.role}>
              <img
                className="lp-story-shot"
                src={`/photoes/stories/${story.shot}.webp`}
                alt={story.alt}
                width={900}
                height={440}
                loading="lazy"
                draggable={false}
              />
              <div className="lp-story-card">
                <p className="lp-story-who">{story.who}</p>
                <p className="lp-story-text">{story.text}</p>
                <p className="lp-story-n" aria-hidden>
                  {pad(i + 1)} / {pad(STORIES.length)}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
