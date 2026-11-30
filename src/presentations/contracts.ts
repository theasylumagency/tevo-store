import type { MouseEventHandler, ReactNode } from "react";
import type { CatalogSearchIndex } from "@/lib/catalog/search";
import type { ContactPresentation } from "@/lib/contact-presentation";

/** Navigation views own their markup, but share the same live actions and sources. */
export interface NavigationChromeProps {
  storeName: string;
  searchIndex: CatalogSearchIndex;
  quickLinks: { id: string; label: string; href: string }[];
  contact: ContactPresentation;
  catalogOpen: boolean;
  dialogId: string;
  onOpenCatalog: MouseEventHandler<HTMLButtonElement>;
}
export interface ShellProps {
  header: ReactNode;
  footer: ReactNode;
  skipLink: ReactNode;
  children: ReactNode;
}
