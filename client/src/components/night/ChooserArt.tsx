// Brand art for the role chooser: the recruiter's lanyard and the company's rotating review seal.
// Drawings, not UI: inline SVG and literal colours are allowed here (this file is on checkTokens' BRAND list).

export function Lanyard() {
  return (
    <svg className="hl-art-lanyard" viewBox="0 0 120 60" aria-hidden="true">
      <defs>
        <linearGradient id="hlLanG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a45ee" stopOpacity="0.25" />
          <stop offset="1" stopColor="#9a72fb" />
        </linearGradient>
        <linearGradient id="hlClipG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9edf5" />
          <stop offset="1" stopColor="#8d96a8" />
        </linearGradient>
      </defs>
      <path d="M22 -4 L55 46" stroke="url(#hlLanG)" strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M98 -4 L65 46" stroke="url(#hlLanG)" strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M22 -4 L55 46 M98 -4 L65 46" stroke="rgba(255,255,255,0.28)" strokeWidth="1" strokeDasharray="2 3" fill="none" />
      <rect x="50" y="40" width="20" height="13" rx="3.5" fill="url(#hlClipG)" />
      <rect x="55" y="50" width="10" height="10" rx="2" fill="none" stroke="#c9d0dc" strokeWidth="2" />
    </svg>
  );
}

export function ReviewSeal() {
  return (
    <span className="hl-art-seal" aria-hidden="true">
      <svg viewBox="0 0 80 80">
        <defs>
          <path id="hlSealPath" d="M40 40 m-29 0 a29 29 0 1 1 58 0 a29 29 0 1 1 -58 0" />
        </defs>
        <circle cx="40" cy="40" r="37" fill="rgba(6,24,30,0.86)" stroke="#47c6d6" strokeWidth="1.6" />
        <circle cx="40" cy="40" r="22" fill="none" stroke="rgba(111,217,230,0.45)" strokeWidth="1" strokeDasharray="2 2.5" />
        <g className="hl-art-ring">
          <text fontFamily="Plus Jakarta Sans, sans-serif" fontSize="7.4" fontWeight="700" letterSpacing="1.6" fill="#6fd9e6">
            <textPath href="#hlSealPath">REVIEWED BY HIRELENS · REVIEWED ·</textPath>
          </text>
        </g>
        <circle cx="40" cy="40" r="15" fill="#2aa3b3" />
        <path d="m33.5 40.5 4.4 4.4 8.6-9.2" fill="none" stroke="#02262b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
