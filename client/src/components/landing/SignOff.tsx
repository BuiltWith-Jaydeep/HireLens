import { useId } from "react";
import { motion } from "framer-motion";
import { SIGNATURES, SIGNATURE_FONT_SIZE, type SignatureData } from "./signaturePaths";

const DURATION = 1.5; // seconds per letter, as in componentry's Signature
const STAGGER = 0.2;

/** One name written letter by letter: the outline is drawn, then a mask fills it in. */
function Signature({ data, delay }: { data: SignatureData; delay: number }) {
  const maskId = `sig-${useId().replace(/:/g, "")}`;
  const variants = { hidden: { pathLength: 0, opacity: 0 }, visible: { pathLength: 1, opacity: 1 } };
  const timing = (i: number) => ({
    pathLength: { delay: delay + i * STAGGER, duration: DURATION, ease: "easeInOut" as const },
    opacity: { delay: delay + i * STAGGER + 0.01, duration: 0.01 },
  });
  const height = data.bottom - data.top;

  return (
    <motion.svg
      viewBox={`0 ${data.top} ${data.width} ${height}`}
      className="lp-sign-svg"
      style={{ aspectRatio: `${data.width} / ${height}`, maxWidth: `${data.width * 0.34}px` }}
      fill="none"
      role="img"
      aria-label={data.name}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.5 }}
    >
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y={data.top} width={data.width} height={height}>
          {data.glyphs.map((g) => (
            <motion.path
              key={g.i}
              d={g.d}
              stroke="white"
              strokeWidth={SIGNATURE_FONT_SIZE * 0.22}
              strokeLinecap="round"
              strokeLinejoin="round"
              variants={variants}
              transition={timing(g.i)}
            />
          ))}
        </mask>
      </defs>
      {data.glyphs.map((g) => (
        <motion.path
          key={g.i}
          d={g.d}
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          variants={variants}
          transition={timing(g.i)}
        />
      ))}
      <g mask={`url(#${maskId})`}>
        {data.glyphs.map((g) => (
          <path key={g.i} d={g.d} fill="currentColor" />
        ))}
      </g>
    </motion.svg>
  );
}

/** The three of us signing off the page. */
export default function SignOff() {
  return (
    <section className="lp-section lp-sign">
      <p className="lp-sign-lead">Built and signed by</p>
      <div className="lp-sign-row">
        {SIGNATURES.map((data, i) => (
          <Signature key={data.name} data={data} delay={i * 0.9} />
        ))}
      </div>
    </section>
  );
}
