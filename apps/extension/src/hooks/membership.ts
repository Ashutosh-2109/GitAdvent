/**
 * Season membership: joining with an invite code, and copying a code to
 * share. Joining bumps dataVersion (through useAction) so /me, the tabs and
 * the GitHub highlights all pick up the new season.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { JoinSeasonResponse } from "@gitadvent/shared";
import { api } from "../api/client";
import { setSelectedOrg } from "../session";
import { useAction } from "./data";

export function useJoinSeason(onJoined?: (res: JoinSeasonResponse) => void) {
  const { run, busy, error, clearError } = useAction();
  const join = useCallback(
    async (code: string) => {
      const res = await run(async () => {
        const joined = await api.joinSeason({ code });
        // Switch to the season's org before the refetch, so the tabs open on it.
        await setSelectedOrg(joined.season.orgLogin);
        return joined;
      });
      if (res) onJoined?.(res);
      return res;
    },
    [run, onJoined],
  );
  return { join, busy, error, clearError };
}

/** Copies text to the clipboard; `copied` stays true for a couple of seconds. */
export function useCopy(resetMs = 2000) {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(
    async (text: string) => {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), resetMs);
    },
    [resetMs],
  );
  return { copy, isCopied: (text: string) => copied === text };
}
