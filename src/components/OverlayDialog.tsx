"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

let modalCount = 0;
let previousOverflow = "";

/** Native modal semantics keep focus inside the sheet and the page behind it inert. */
export function OverlayDialog({ open, onClose, labelledBy, children, className = "", id, anchorRef }: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
  className?: string;
  id?: string;
  anchorRef?: RefObject<HTMLElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Close before Next's Activity hides a preserved route, so a native modal
  // cannot remain in the top layer after its page becomes inactive.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (modalCount++ === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    // Keep the desktop mega panel directly beneath its header when it is visible.
    // Opening from lower down the home page uses the usual viewport position.
    const position=()=>{
      if(!anchorRef?.current)return;
      const bottom=anchorRef.current.getBoundingClientRect().bottom;
      const top=bottom>=24&&bottom<window.innerHeight-320?Math.round(bottom):24;
      dialog.style.setProperty("--dialog-top",top+"px");
      dialog.style.setProperty("--dialog-height",Math.max(240,window.innerHeight-top-16)+"px");
    };
    position();
    if(anchorRef)window.addEventListener("resize",position);
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-dialog-autofocus]")?.focus();
    return () => {
      window.removeEventListener("resize",position);
      dialog.close();
      if (--modalCount === 0) document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [open,anchorRef]);

  // A caller may use `flex`; unmounting prevents that utility from overriding
  // the browser's closed-dialog display rule.
  if (!open) return null;

  return (
    <dialog
      id={id}
      ref={dialogRef}
      aria-labelledby={labelledBy}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClose={(event) => { if (open && !event.currentTarget.open) onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}
      className={`fixed overflow-hidden border-0 bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/45 backdrop:backdrop-blur-[2px] ${className}`}
    >
      {children}
    </dialog>
  );
}
