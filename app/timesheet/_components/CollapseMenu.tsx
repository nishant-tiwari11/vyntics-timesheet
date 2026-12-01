"use client";

import { useEffect } from "react";

/** The event the sidebar listens for. */
export const SIDE_AUTO_EVENT = "ts-side-auto";

// Put on a page that wants the whole width (the ticket dashboard): while it is open the side menu folds down to icons, and when the
// page is left the menu goes back to what the person chose. It does not touch their saved choice, and the arrow on the menu still
// opens it again. Renders nothing.
export default function CollapseMenu() {
  useEffect(() => {
    const send = (on: boolean) => window.dispatchEvent(new CustomEvent<boolean>(SIDE_AUTO_EVENT, { detail: on }));
    send(true);
    return () => {
      send(false);
    };
  }, []);
  return null;
}
