import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { useMotionValueEvent, useScroll } from "framer-motion";
import { ChatIcon, MailIcon, SpreadsheetIcon } from "../ui/icons";

const WORDS =
  "HireLens replaces the spreadsheet, the email thread and the group chat with one pipeline that everyone in the hire can see.".split(
    " "
  );

const STAGES = ["Applied", "Screening", "Interview", "Offer"];

/** Writes a scroll progress (0 to 1) into a CSS variable on `ref`. Not under reduced motion: the CSS default is the finished picture. */
function useScrollVar(
  ref: React.RefObject<HTMLElement | null>,
  name: string,
  offset: ["start end" | `start ${number}`, "end start" | `start ${number}` | `end ${number}`]
) {
  const { scrollYProgress } = useScroll({ target: ref, offset });
  const apply = (v: number) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ref.current?.style.setProperty(name, v.toFixed(3));
  };
  useLayoutEffect(() => apply(scrollYProgress.get()));
  useMotionValueEvent(scrollYProgress, "change", apply);
}

/** One sentence whose words light up as it scrolls through the screen, with the mess it replaces
 *  (a spreadsheet, a thread, a chat) settling into one pipeline underneath. */
export default function Statement() {
  const ref = useRef<HTMLParagraphElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const messRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    ref.current?.style.setProperty("--p", v.toFixed(3));
  });
  // The glows and the grid drift slower than the page (depth); the mess settles as it arrives.
  useScrollVar(sectionRef, "--bgp", ["start end", "end start"]);
  useScrollVar(messRef, "--q", ["start 0.92", "start 0.3"]);

  return (
    <section ref={sectionRef} className="lp-statement">
      <div className="lp-statement-bg" aria-hidden>
        <i className="lp-statement-glow lp-statement-glow--a" />
        <i className="lp-statement-glow lp-statement-glow--b" />
        <i className="lp-statement-grid" />
      </div>

      <p ref={ref} className="lp-statement-text" style={{ "--n": WORDS.length } as CSSProperties}>
        {WORDS.map((word, i) => (
          <span key={i} style={{ "--w": i } as CSSProperties}>
            {word}{" "}
          </span>
        ))}
      </p>

      <div
        ref={messRef}
        className="lp-mess"
        role="img"
        aria-label="A spreadsheet, an email thread and a group chat settle into one pipeline: Applied, Screening, Interview, Offer."
      >
        <div className="lp-mess-tiles" aria-hidden>
          <div className="lp-mess-tile lp-mess-tile--sheet">
            <p className="lp-mess-head"><SpreadsheetIcon size={16} /> hiring-final-v7.xlsx</p>
            <div className="lp-mess-row"><i>Riya S.</i><i>maybe</i></div>
            <div className="lp-mess-row"><i>Arjun M.</i><i>??</i></div>
            <div className="lp-mess-row"><i>Meera K.</i><i>call Tue</i></div>
          </div>
          <div className="lp-mess-tile lp-mess-tile--mail">
            <p className="lp-mess-head"><MailIcon size={16} /> Re: Re: Fwd: resume</p>
            <p className="lp-mess-line">Attaching it again, sorry.</p>
            <p className="lp-mess-line">Any update on this?</p>
            <p className="lp-mess-line lp-mess-line--short">Sent from my phone</p>
          </div>
          <div className="lp-mess-tile lp-mess-tile--chat">
            <p className="lp-mess-head"><ChatIcon size={16} /> Hiring team</p>
            <p className="lp-mess-bubble">who has Arjun's cv</p>
            <p className="lp-mess-bubble lp-mess-bubble--me">check the sheet</p>
            <p className="lp-mess-bubble">which sheet</p>
          </div>
        </div>

        <span className="lp-mess-flow" aria-hidden />

        <div className="lp-mess-pipe" aria-hidden>
          <p className="lp-mess-pipe-head">One pipeline</p>
          <ol className="lp-mess-stages">
            {STAGES.map((stage, i) => (
              <li key={stage} style={{ "--i": i } as CSSProperties}>
                {stage}
              </li>
            ))}
          </ol>
          <p className="lp-mess-pipe-note">Everyone sees the same stage.</p>
        </div>
      </div>
    </section>
  );
}
