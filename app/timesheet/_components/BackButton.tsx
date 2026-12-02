"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { getInnerBack, subscribeInnerBack } from "@/lib/client/innerBack";
import { homeFor, parentOf, showsBack, tabParent } from "./backRoutes";

// A Back button at the top left of every page except a person's starting page and the pages that already have one of their own.
// It goes back through the browser's history when this person has opened another page inside the portal first; when they landed
// here directly (a bookmark, a link, a refresh) there is nothing to go back to, so it goes up one level, or to their home page.
export default function BackButton({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  // How many pages this person has moved through inside the portal since it loaded (this component stays mounted while they move).
  const steps = useRef(0);
  // A screen or tab inside the page (the offer letter editor, the Offer letters tab) that Back should step out of first.
  const inner = useSyncExternalStore(subscribeInnerBack, getInnerBack, () => null);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (last.current !== null && last.current !== pathname) steps.current += 1;
    last.current = pathname;
  }, [pathname]);

  if (!showsBack(pathname, search)) return null;
  const home = homeFor(isAdmin);

  function goBack() {
    if (inner) return inner();
    const tabUp = tabParent(pathname, search);
    if (tabUp) return router.push(tabUp);
    if (steps.current > 0) {
      steps.current -= 1;
      router.back();
    } else {
      router.push(parentOf(pathname, home));
    }
  }

  return (
    <button
      type="button"
      onClick={goBack}
      aria-label="Go back to the previous page"
      title="Back"
      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-sm font-medium transition-colors hover:border-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:min-h-11"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back
    </button>
  );
}
