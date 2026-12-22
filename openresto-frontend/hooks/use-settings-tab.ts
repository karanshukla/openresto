import { useState } from "react";
import { usePersistedState } from "@/hooks/use-persisted-state";

/**
 * Which tab a tabbed settings screen shows. A tab named by the link wins over the one remembered
 * under `storageKey`, and only a tab the admin picks is remembered. An unknown name is ignored.
 *
 * @see [use-settings-tab.test.tsx](../tests/hooks/use-settings-tab.test.tsx): pins that order.
 */
export function useSettingsTab<T extends string>(
  storageKey: string,
  tabs: readonly T[],
  requested: unknown
): [T, (next: T) => void] {
  const known = (value: unknown) => tabs.find((tab) => tab === value);
  const [remembered, setRemembered] = usePersistedState<T>(storageKey, tabs[0]);
  const [tab, setTab] = useState<T>(() => known(requested) ?? known(remembered) ?? tabs[0]);

  const selectTab = (next: T) => {
    setTab(next);
    setRemembered(next);
  };

  return [tab, selectTab];
}
