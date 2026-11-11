import type { MouseEvent, ReactNode } from "react";
import { useHref, useLocation } from "react-router-dom";
import { scrollToSection, useSiteNavigate } from "./navigation";

interface SiteLinkProps {
  to: string;
  className?: string;
  children: ReactNode;
  onNavigate?: () => void;
  "aria-label"?: string;
  "data-role"?: string;
}

/** Internal link that animates the page change. */
export function SiteLink({ to, className, children, onNavigate, ...rest }: SiteLinkProps) {
  const href = useHref(to);
  const go = useSiteNavigate();
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onNavigate?.();
    go(to);
  };
  return (
    <a href={href} className={className} onClick={onClick} {...rest}>
      {children}
    </a>
  );
}

interface SectionLinkProps {
  section: string;
  className?: string;
  children: ReactNode;
  onNavigate?: () => void;
}

/** Jumps to a landing section: scrolls when already there, otherwise goes home first. */
export function SectionLink({ section, className, children, onNavigate }: SectionLinkProps) {
  const { pathname } = useLocation();
  const go = useSiteNavigate();
  const onClick = () => {
    onNavigate?.();
    if (pathname === "/") scrollToSection(section);
    else go("/", { section });
  };
  return (
    <button type="button" className={className} onClick={onClick}>
      {children}
    </button>
  );
}
