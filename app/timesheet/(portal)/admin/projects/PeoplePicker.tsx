"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export type Person = { id: string; name: string; role: string };

// A tick list of people with a search box: who is on a project. Used when creating a project and in its settings.
export function PeoplePicker({ people, value, onChange, disabled }: { people: Person[]; value: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const [query, setQuery] = useState("");
  const chosen = useMemo(() => new Set(value), [value]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;
  }, [people, query]);

  const toggle = (id: string) => onChange(chosen.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  const everyone = () => onChange(Array.from(new Set([...value, ...shown.map((p) => p.id)])));
  const none = () => onChange(value.filter((v) => !shown.some((p) => p.id === v)));

  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search people" aria-label="Search people" className="pl-8" disabled={disabled} />
        </div>
        <button type="button" className="text-xs font-medium underline underline-offset-4 disabled:opacity-50" onClick={everyone} disabled={disabled || shown.length === 0}>
          Select all
        </button>
        <button type="button" className="text-xs font-medium underline underline-offset-4 disabled:opacity-50" onClick={none} disabled={disabled || shown.length === 0}>
          Clear
        </button>
      </div>
      <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border" aria-label="People">
        {shown.length === 0 ? (
          <li className="px-3 py-4 text-center text-sm text-muted-foreground">{people.length === 0 ? "There is nobody to add yet." : "Nobody matches."}</li>
        ) : (
          shown.map((p) => (
            <li key={p.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent/50">
                <input type="checkbox" className="size-4 accent-foreground" checked={chosen.has(p.id)} onChange={() => toggle(p.id)} disabled={disabled} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="text-xs capitalize text-muted-foreground">{p.role}</span>
              </label>
            </li>
          ))
        )}
      </ul>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {value.length} {value.length === 1 ? "person" : "people"} selected
      </p>
    </div>
  );
}
