import { useEffect, useRef } from "react";

interface Story {
  who: string;
  text: string;
  shot: string;
  alt: string;
}

// Written from what each role can really do in the product, not from customer quotes.
const STORIES: Story[] = [
  {
    who: "The candidate",
    text: "I found the role on the job board, applied with one PDF and a short note, and never had to email anyone to ask if it arrived.",
    shot: "job-board",
    alt: "The public job board",
  },
  {
    who: "The candidate",
    text: "I can see the real stages of the job I applied for and which one I am in. When I move, I get a notification.",
    shot: "candidate",
    alt: "The candidate dashboard",
  },
  {
    who: "The recruiter",
    text: "Each of my jobs has its own pipeline. I drag people through it, sort them by match score and keep my notes on the card.",
    shot: "recruiter",
    alt: "The recruiter dashboard",
  },
  {
    who: "The company admin",
    text: "I approve the recruiters who ask to join my company, and I can hand their jobs to someone else if they leave.",
    shot: "team",
    alt: "The company's recruiter list",
  },
  {
    who: "The company admin",
    text: "No job closes until I finalise it. I see every pipeline in my company and how hiring is going across all of them.",
    shot: "analytics",
    alt: "Company analytics",
  },
];

/** Role stories in a draggable row. Hovering a card lifts the real screen out from behind it. */
export default function Stories() {
  const trackRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);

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

  return (
    <section id="stories" className="lp-section lp-stories">
      <header className="lp-head">
        <h2 className="lp-h2">The same hire, from three sides.</h2>
        <p className="lp-lead">What each person in it gets to do. Drag the row, or hover a card to see their screen.</p>
      </header>
      <div className="lp-stories-wrap">
        <span ref={cursorRef} className="lp-stories-cursor" aria-hidden>
          Drag
        </span>
      <div
        ref={trackRef}
        className="lp-stories-track"
        tabIndex={0}
        role="group"
        aria-label="Stories by role"
        data-lenis-prevent-touch
      >
        {STORIES.map((story, i) => (
          <article key={i} className="lp-story">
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
            </div>
          </article>
        ))}
      </div>
      </div>
    </section>
  );
}
