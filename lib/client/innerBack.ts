// Some pages show a screen or a tab inside themselves without changing the address (the offer letter editor inside Documents). The Back
// button at the top should step back through those first, not leave the whole page. A page registers what "back" means while such a
// screen is open; the most recently opened one wins, and when it closes the one under it is used. With nothing registered the button
// goes back through the browser's history as usual.
type Handler = () => void;

const stack: Handler[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Register what Back does while an inner screen is open. Returns the function that removes it again. */
export function registerInnerBack(handler: Handler): () => void {
  stack.push(handler);
  notify();
  return () => {
    const i = stack.lastIndexOf(handler);
    if (i >= 0) {
      stack.splice(i, 1);
      notify();
    }
  };
}

export const getInnerBack = (): Handler | null => stack[stack.length - 1] ?? null;

export function subscribeInnerBack(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
