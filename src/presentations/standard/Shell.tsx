import type { ShellProps } from "@/presentations/contracts";

/** The reference storefront is a complete presentation, not the wrapper of other brands. */
export function StandardShell({ header, footer, skipLink, children }: ShellProps) {
  return <>{skipLink}{header}<main id="main-content" tabIndex={-1} data-storefront-presentation="standard" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-none">{children}</main>{footer}</>;
}
