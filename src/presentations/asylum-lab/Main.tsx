"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import css from "./shell.module.css";

/** Route-driven canvas, independent of hidden cached route DOM. */
export function LabMain({ children }: { children: ReactNode }) {
  const isHome = usePathname() === "/";
  return <main id="main-content" tabIndex={-1} data-storefront-presentation="asylum-lab"
    data-lab-canvas={isHome ? "home" : "inner"} className={css.main + (isHome ? " " + css.homeMain : "")}>{children}</main>;
}
