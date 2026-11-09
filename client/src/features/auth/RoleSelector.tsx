import { useEffect, useState, type MouseEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { WelcomeLoader } from "../../components/night/WelcomeLoader";
import { Lanyard, ReviewSeal } from "../../components/night/ChooserArt";
import { NightGlass } from "../../components/night/NightGlass";
import { NightPage, type NightRole } from "../../components/night/NightPage";
import { burstNightSky } from "../../components/night/nightSkyBurst";
import { ArrowRightIcon, HourglassIcon, InfoIcon, MailIcon, MapPinIcon, ShieldIcon, UsersIcon } from "../../components/ui/icons";
import { EASE, prefersReducedMotion } from "../../lib/motion";
import { usePageMeta } from "../../hooks/usePageMeta";

type Tone = Extract<NightRole, "candidate" | "recruiter" | "company">;

const ZOOM_LABEL: Record<Tone, string> = {
  candidate: "Opening candidate signup",
  recruiter: "Opening recruiter signup",
  company: "Opening company registration",
};
const TARGET: Record<Tone, string> = { candidate: "/signup/candidate", recruiter: "/signup/recruiter", company: "/signup/company" };

/** Timers to clear and the zoom panel to remove when the page is left (a plain class, so React sees no mutation). */
class Hold {
  private zoom: HTMLDivElement | null = null;
  setZoom(el: HTMLDivElement) {
    this.zoom = el;
  }
  private t = new Map<string, number>();
  clear(key: string) {
    window.clearTimeout(this.t.get(key));
  }
  later(key: string, fn: () => void, ms: number) {
    this.clear(key);
    this.t.set(key, window.setTimeout(fn, ms));
  }
  dispose() {
    this.t.forEach((id) => window.clearTimeout(id));
    this.zoom?.remove();
  }
}

/** The door lifts on hover or focus, the sky takes its colour, the others step back; a click carries the door into its signup. */
export default function RoleSelector() {
  const navigate = useNavigate();
  const [aimed, setAimed] = useState<Tone | null>(null);
  const [chosen, setChosen] = useState<Tone | null>(null);
  // Plain mutable holders (not refs): timers to clear on leaving, and the zoom panel to remove.
  const [hold] = useState(() => new Hold());

  usePageMeta("Sign up — HireLens");

  useEffect(
    () => () => {
      hold.dispose();
    },
    [hold]
  );

  const aim = (t: Tone | null) => {
    hold.clear("leave");
    if (!chosen) setAimed(t);
  };
  const unaim = () => {
    hold.clear("leave");
    hold.later("leave", () => aim(null), 70);
  };

  function choose(tone: Tone, door: HTMLElement) {
    if (chosen) return;
    setAimed(tone);
    setChosen(tone);
    const reduce = prefersReducedMotion();
    const go = () => navigate(TARGET[tone]);
    if (reduce) {
      go();
      return;
    }
    const r = door.getBoundingClientRect();
    burstNightSky(r.left + r.width / 2, r.top + r.height / 2);
    const root = door.closest<HTMLElement>(".hl-night");
    const z = document.createElement("div");
    z.className = "hl-zoom";
    z.dataset.tone = tone;
    z.setAttribute("role", "status");
    z.innerHTML = '<div class="hl-zoom-label"><span class="hl-spinner"></span><span></span></div>';
    (z.querySelector(".hl-zoom-label span:last-child") as HTMLElement).textContent = `${ZOOM_LABEL[tone]}…`;
    z.style.left = `${r.left}px`;
    z.style.top = `${r.top}px`;
    z.style.width = `${r.width}px`;
    z.style.height = `${r.height}px`;
    z.style.opacity = "0";
    (root ?? document.body).appendChild(z);
    hold.setZoom(z);
    hold.later("label", () => z.classList.add("is-label"), 300);
    const full = () => {
      z.style.cssText = "left:0;top:0;width:100vw;height:100vh;border-radius:0";
      z.classList.add("is-full");
      hold.later("go", go, 220);
    };
    if (!z.animate) {
      full();
      return;
    }
    const a = z.animate(
      [
        { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, opacity: 0 },
        { opacity: 1, offset: 0.22 },
        { left: "0px", top: "0px", width: `${window.innerWidth}px`, height: `${window.innerHeight}px`, borderRadius: "0px", opacity: 1 },
      ],
      // token-ok: the chooser zoom is the auth screens' one full-screen transition (design-spec section 4), not a UI preset
      { duration: 700, delay: 140, easing: EASE.inOut, fill: "forwards" }
    );
    a.finished
      .then(() => {
        if (z.isConnected) {
          a.cancel();
          full();
        }
      })
      .catch(() => {});
  }

  const doorProps = (tone: Tone) => ({
    "data-tone": tone,
    className: `hl-door hl-enter${aimed === tone ? " is-aim" : ""}${chosen === tone ? " is-chosen" : ""}`,
    onPointerEnter: (e: React.PointerEvent) => e.pointerType !== "touch" && aim(tone),
    onPointerLeave: unaim,
    onFocus: () => aim(tone),
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget)) unaim();
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      // A new-tab click on the button keeps the browser's own behaviour.
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      choose(tone, e.currentTarget);
    },
  });

  return (
    <NightPage tint={aimed ?? "brand"}>
      <div className="hl-frame">
        <WelcomeLoader />
        <header className="hl-topbar">
          <Link to="/" className="hl-brand" aria-label="HireLens home">
            <img src="/photoes/logo.webp" width={1200} height={310} alt="HireLens" />
          </Link>
          <span className="hl-topbar-aside">
            <span className="hl-long">Already on HireLens?</span>{" "}
            <Link to="/login" className="hl-link">
              Log in
            </Link>
          </span>
        </header>

        <main className="hl-choose" aria-labelledby="hl-title">
          <header className="hl-choose-head hl-enter">
            <p className="hl-eyebrow">Create your account</p>
            <h1 className="hl-choose-title" id="hl-title">
              How will you use HireLens?
            </h1>
            <p className="hl-choose-lede">
              Pick the account that fits you. One email holds one account, so sign up with the address you'll keep using.
            </p>
          </header>

          <ul className={`hl-doors${aimed ? " is-aiming" : ""}${chosen ? " is-choosing" : ""}`}>
            {/* Candidate */}
            <NightGlass as="li" {...doorProps("candidate")}>
              <div className="hl-door-stage" aria-hidden="true">
                <div className="hl-mini hl-mini--profile">
                  <div className="hl-mini-top">
                    <span className="hl-mini-av">PS</span>
                    <div>
                      <b>Priya Sharma</b>
                      <span>Frontend developer · 1–2 years</span>
                    </div>
                  </div>
                  <div className="hl-mini-loc">
                    <MapPinIcon size={16} aria-hidden />
                    Pune, Maharashtra
                  </div>
                  <div className="hl-mini-chips">
                    <span>React</span>
                    <span>TypeScript</span>
                    <span>Figma</span>
                  </div>
                  <div className="hl-mini-meter">
                    <span>Profile strength</span>
                    <em>78%</em>
                    <i className="hl-mini-bar" />
                  </div>
                </div>
              </div>
              <div className="hl-door-body">
                <p className="hl-eyebrow">Candidate</p>
                <h2 className="hl-door-title">I'm looking for a job</h2>
                <p className="hl-door-text">Build your profile once, add your resume and skills, then apply to jobs and track every interview.</p>
                <p className="hl-door-meta">
                  <MailIcon size={16} aria-hidden />
                  <span>Confirm your email with a 6-digit code and you're in. No approval needed.</span>
                </p>
              </div>
              <Link className="hl-btn hl-btn--primary hl-btn--block hl-door-cta" to={TARGET.candidate}>
                <span>Sign up as a candidate</span>
                <ArrowRightIcon size={20} aria-hidden />
              </Link>
            </NightGlass>

            {/* Recruiter */}
            <NightGlass as="li" {...doorProps("recruiter")}>
              <div className="hl-door-stage" aria-hidden="true">
                <div className="hl-mini hl-mini--badge">
                  <Lanyard />
                  <span className="hl-mini-co">Loomcraft Textiles</span>
                  <span className="hl-mini-av hl-mini-av--round">RK</span>
                  <b>Raj Kumar</b>
                  <span className="hl-mini-role">Recruiter</span>
                  <span className="hl-mini-status">
                    <HourglassIcon size={16} aria-hidden />
                    Waiting for admin
                  </span>
                </div>
              </div>
              <div className="hl-door-body">
                <p className="hl-eyebrow">Recruiter</p>
                <h2 className="hl-door-title">I hire for a company</h2>
                <p className="hl-door-text">Join your company's hiring team. Once your company's admin approves you, you post jobs and run the pipeline.</p>
                <p className="hl-door-meta">
                  <UsersIcon size={16} aria-hidden />
                  <span>Your company's admin approves your request.</span>
                </p>
              </div>
              <Link className="hl-btn hl-btn--primary hl-btn--block hl-door-cta" to={TARGET.recruiter}>
                <span>Sign up as a recruiter</span>
                <ArrowRightIcon size={20} aria-hidden />
              </Link>
            </NightGlass>

            {/* Company admin */}
            <NightGlass as="li" {...doorProps("company")}>
              <div className="hl-door-stage" aria-hidden="true">
                <div className="hl-mini hl-mini--company">
                  <div className="hl-mini-top">
                    <span className="hl-mini-av">LT</span>
                    <div>
                      <b>Loomcraft Textiles</b>
                      <span>Textiles · Surat</span>
                    </div>
                  </div>
                  <dl className="hl-mini-rows">
                    <dt>Website</dt>
                    <dd>loomcraft.in</dd>
                    <dt>Admin</dt>
                    <dd>Kiran Patel</dd>
                  </dl>
                  <ReviewSeal />
                </div>
              </div>
              <div className="hl-door-body">
                <p className="hl-eyebrow">Company admin</p>
                <h2 className="hl-door-title">I run a company</h2>
                <p className="hl-door-text">CEO, owner or founder? Register your company, in any field of work, and become its admin.</p>
                <p className="hl-door-meta">
                  <ShieldIcon size={16} aria-hidden />
                  <span>HireLens reviews your company, then you bring in your recruiters.</span>
                </p>
              </div>
              <Link className="hl-btn hl-btn--primary hl-btn--block hl-door-cta" to={TARGET.company}>
                <span>Register your company</span>
                <ArrowRightIcon size={20} aria-hidden />
              </Link>
            </NightGlass>
          </ul>

          <p className="hl-choose-note hl-enter">
            <InfoIcon size={16} aria-hidden />
            <span>Recruiters and company admins need approval before they can log in. We'll email you as soon as it's decided.</span>
          </p>
          <p className="hl-choose-foot">
            Already on HireLens?{" "}
            <Link to="/login" className="hl-link">
              Log in
            </Link>
          </p>
        </main>
      </div>
    </NightPage>
  );
}
