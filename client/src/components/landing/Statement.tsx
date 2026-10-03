import { useRef, type CSSProperties } from "react";
import { useMotionValueEvent, useScroll } from "framer-motion";

const WORDS =
  "HireLens replaces the spreadsheet, the email thread and the group chat with one pipeline that everyone in the hire can see.".split(
    " "
  );

/** One sentence whose words light up as it scrolls through the screen. */
export default function Statement() {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    ref.current?.style.setProperty("--p", v.toFixed(3));
  });

  return (
    <section className="lp-statement">
      <p ref={ref} className="lp-statement-text" style={{ "--n": WORDS.length } as CSSProperties}>
        {WORDS.map((word, i) => (
          <span key={i} style={{ "--w": i } as CSSProperties}>
            {word}{" "}
          </span>
        ))}
      </p>
    </section>
  );
}
