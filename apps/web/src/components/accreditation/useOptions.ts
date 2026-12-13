"use client";

import { useEffect, useState } from "react";

export type Option = { id: string; name: string };

/** Loads a list of places when `load` is set; empty while it isn't. */
export function useOptions(load: (() => Promise<Option[]>) | null, deps: unknown[]) {
  const [state, setState] = useState<{ items: Option[]; failed: boolean }>({
    items: [],
    failed: false,
  });
  useEffect(() => {
    let current = true;
    if (!load) return;
    load().then(
      (items) => current && setState({ items, failed: false }),
      () => current && setState({ items: [], failed: true }),
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are the inputs of `load`
  }, deps);
  return load ? state : { items: [], failed: false };
}
