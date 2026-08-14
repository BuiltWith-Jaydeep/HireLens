// /dashboard — the post-login landing route.
//
// WHY THIS EXISTS: the existing LoginForm and signup wizards (which are out of
// scope and untouched) all redirect to "/dashboard" after a successful mock
// sign-in. Rather than modify those files, this route acts as the router:
//   • already signed in  → straight to that role's home
//   • arriving from the mock login → pick a demo identity to continue as
//
// The role picker is the frontend-phase stand-in for a real JWT session. When
// the backend lands, the session comes from the httpOnly cookie and this
// screen simply redirects.

import { Navigate } from "react-router-dom";
import {
  DEMO_USERS,
  HOME_FOR_ROLE,
  useSessionStore,
} from "../stores/sessionStore";
import { Button, Card } from "../components/ui";
import { BriefcaseIcon, ShieldIcon, UserIcon } from "../components/ui/icons";
import { ROLE_LABEL, type Role } from "../types";

const OPTIONS: {
  role: Role;
  icon: React.ReactNode;
  blurb: string;
  accent: string;
}[] = [
  {
    role: "candidate",
    icon: <UserIcon size={22} />,
    blurb: "Browse jobs, apply with a resume and track your applications.",
    accent: "var(--role-candidate)",
  },
  {
    role: "recruiter",
    icon: <BriefcaseIcon size={22} />,
    blurb: "Post jobs, move candidates through the pipeline and score them.",
    accent: "var(--role-recruiter)",
  },
  {
    role: "admin",
    icon: <ShieldIcon size={22} />,
    blurb: "Oversee org-wide analytics and create recruiter accounts.",
    accent: "var(--role-admin)",
  },
];

export default function DashboardRouter() {
  const user = useSessionStore((s) => s.user);
  const switchRole = useSessionStore((s) => s.switchRole);

  // Already signed in — go to the right home.
  if (user) return <Navigate to={HOME_FOR_ROLE[user.role]} replace />;

  return (
    <div className="hl-app grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-3xl">
        <header className="mb-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
            Choose how to continue
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-2)] sm:text-base">
            HireLens gives each role a completely different experience. Pick one
            to explore the app with realistic demo data.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-3">
          {OPTIONS.map(({ role, icon, blurb, accent }) => (
            <Card
              key={role}
              interactive
              className="flex flex-col gap-3 text-center"
            >
              <span
                className="mx-auto grid h-12 w-12 place-items-center rounded-2xl"
                style={{
                  background: `color-mix(in srgb, ${accent} 14%, transparent)`,
                  color: accent,
                }}
                aria-hidden
              >
                {icon}
              </span>
              <div className="flex-1">
                <h2 className="text-base font-semibold text-[var(--ink)]">
                  {ROLE_LABEL[role]}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-2)]">{blurb}</p>
                <p className="mt-2 text-xs text-[var(--ink-muted)]">
                  as {DEMO_USERS[role].name}
                </p>
              </div>
              <Button
                fullWidth
                onClick={() => switchRole(role)}
                style={{ background: accent }}
              >
                Continue
              </Button>
            </Card>
          ))}
        </div>

        <p className="mt-6 text-center text-xs text-[var(--ink-muted)]">
          Frontend phase — sessions are mocked in the browser. Real
          authentication and role enforcement arrive with the backend.
        </p>
      </div>
    </div>
  );
}
