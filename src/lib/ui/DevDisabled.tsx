// Pages still in development — hidden from clients until they are ready.
// To release a page, remove its path from DEV_DISABLED_PATHS: the menu item, every link to it and its route come back together.
import type { ReactNode } from 'react';
import { Link, Navigate, type LinkProps } from 'react-router';
import { cn } from './cn';

export const DEV_DISABLED_PATHS: readonly string[] = ['/client/ewallet', '/client/contracts'];

export const DEV_DISABLED_TITLE = 'Coming soon — this page is not available yet';

/** True when the link target (query and #hash ignored) is a page still in development. */
export const isDevDisabled = (to: string) => DEV_DISABLED_PATHS.includes(to.split(/[?#]/)[0].replace(/\/+$/, ''));

/** Route element guard: a page still in development sends the client back to the dashboard (typed URL, bookmark, notification link). */
export function devRoute(path: string, element: ReactNode) {
  return isDevDisabled(path) ? <Navigate to="/client" replace /> : element;
}

/** Disabled look for a link to a page still in development: muted, not-allowed cursor, no hover effect. */
export const devDisabledCls = (className?: string) =>
  cn(className?.split(/\s+/).filter((c) => c && c !== 'underline' && !c.startsWith('hover:')).join(' '), 'cursor-not-allowed opacity-50 no-underline');

/** A react-router Link that renders as disabled, non-clickable text when its target is a page still in development. */
export function PortalLink({ to, className, children, ...rest }: LinkProps & { to: string; className?: string }) {
  if (!isDevDisabled(to)) return <Link to={to} className={className} {...rest}>{children}</Link>;
  return (
    <span role="link" aria-disabled="true" title={DEV_DISABLED_TITLE} className={devDisabledCls(className)}>
      {children as ReactNode}
    </span>
  );
}
