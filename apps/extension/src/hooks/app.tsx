/**
 * App-wide context: session, the signed-in member's profile (/me) and the
 * selected org. Both the popup and the side panel wrap their UI in <AppProvider>.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { MeResponse } from "@gitadvent/shared";
import { api } from "../api/client";
import { sendToBackground } from "../messaging/protocol";
import { getSelectedOrg, getSession, setSelectedOrg, watchSelectedOrg, watchSession, type Session } from "../session";
import { useData, type DataState } from "./data";

type AppContextValue = {
  session: Session | null;
  me: DataState<MeResponse>;
  org: string | null;
  setOrg: (org: string) => void;
  isMaintainer: boolean;
  signIn: () => Promise<string | null>;
  signOut: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: (ctx: AppContextValue & { ready: boolean }) => ReactNode }) {
  const [session, setSessionState] = useState<Session | null | undefined>(undefined);
  const [storedOrg, setStoredOrg] = useState<string | null>(null);

  useEffect(() => {
    void getSession().then(setSessionState);
    void getSelectedOrg().then(setStoredOrg);
    const a = watchSession(setSessionState);
    const b = watchSelectedOrg(setStoredOrg);
    return () => {
      a();
      b();
    };
  }, []);

  const me = useData(() => api.me(), [session?.token], !!session, "me");
  const orgs = me.data?.orgs ?? [];
  const org = storedOrg && orgs.includes(storedOrg) ? storedOrg : (orgs[0] ?? null);

  const value: AppContextValue = {
    session: session ?? null,
    me,
    org,
    setOrg: (o) => void setSelectedOrg(o),
    isMaintainer: !!org && !!me.data?.maintainerOf.includes(org),
    signIn: async () => {
      const res = await sendToBackground("auth/signIn");
      return res.ok ? null : res.error;
    },
    signOut: () => sendToBackground("auth/signOut"),
  };

  return <AppContext.Provider value={value}>{children({ ...value, ready: session !== undefined })}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

/** Open a challenge's issue in the GitHub tab and highlight it there. */
export function openIssue(c: { url: string; repo: string; issueNumber: number }) {
  void sendToBackground("tab/openIssue", { url: c.url, repo: c.repo, issueNumber: c.issueNumber });
}
