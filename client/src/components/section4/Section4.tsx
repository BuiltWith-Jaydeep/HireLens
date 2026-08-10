import FooterCTA from "./FooterCTA";
import "./Section4.css";

export default function Section4() {
  return (
    <section id="contact" className="relative w-full min-h-screen bg-black text-neutral-200 border-t border-neutral-900/60 overflow-hidden flex flex-col justify-center">
      <div className="absolute inset-0 select-none pointer-events-none opacity-40 bg-grid-cyber z-0" />
      <div className="absolute inset-0 bg-radial-at-c from-transparent via-transparent to-black pointer-events-none z-0" />

      <div className="max-w-7xl mx-auto w-full px-6 relative z-10 py-16 lg:py-24">
        <div className="max-w-4xl mx-auto text-center mb-12">
          <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-cyan-500/20 bg-cyan-950/20 text-cyan-300 text-xs uppercase tracking-[0.3em] mb-4">
            <span className="block h-1.5 w-1.5 rounded-full bg-cyan-400" />
            Final call
          </p>
          <h2 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white mb-4">
            Ready to move hiring from chaos to clarity?
          </h2>
          <p className="text-neutral-400 text-base sm:text-lg leading-relaxed">
            Section 4 is your launchpad: a high-impact closing experience with motion, depth, and a clear next step for action.
          </p>
        </div>

        <FooterCTA />
      </div>
    </section>
  );
}
