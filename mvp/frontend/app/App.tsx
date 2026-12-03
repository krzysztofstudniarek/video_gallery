import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { authDenied, client, initialized, leaveAccount } from "../auth/client";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useMatches,
  useNavigate,
  useOutletContext,
} from "react-router";
import { stopProviderWork } from "../auth/provider-stop";
import { rememberReturn, returnKey } from "../auth/routing-policy";

import { PrintDrafts } from "./PrintDrafts";

type Account = { owner: string; email?: string; deleting: boolean };

export function App() {
  const routeLocation = useLocation();
  const navigate = useNavigate();
  const path = routeLocation.pathname.replace(/\/$/, "") || "/";
  const heading = useRef<HTMLHeadingElement>(null);
  const matches = useMatches();
  const screen = matches.at(-1)!;
  const title = (screen.handle as { title: string }).title;
  const [session, setSession] = useState<Session | null>(null);
  const currentSession = useRef<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [locked, setLocked] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() => {
    const notice = sessionStorage.getItem("videoalbum.notice") ?? "";
    sessionStorage.removeItem("videoalbum.notice");
    return notice;
  });
  const [connection, setConnection] = useState("Checking backend connection…");
  const [theme, setTheme] = useState(() => localStorage.getItem("videoalbum.theme") ?? "light");
  useEffect(() => {
    localStorage.setItem("videoalbum.theme", theme);
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useLayoutEffect(() => {
    // Same-document hash/history changes do not rerun the bootstrap module. Scrub them too,
    // without treating navigation as another OAuth exchange.
    const safeAlbumQuery =
      /^\/uploads(?:\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})?$/i.test(path) &&
      /^\?album=[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(routeLocation.search);
    if ((routeLocation.search && !safeAlbumQuery) || routeLocation.hash) {
      setMessage("Google sign-in did not complete. Please try again.");
      void navigate(safeAlbumQuery ? `${path}${routeLocation.search}` : path, {
        replace: true,
        state: null,
      });
    }
  }, [routeLocation.search, routeLocation.hash, path, navigate]);

  useEffect(() => {
    let alive = true;
    let observedAuth = false;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, value) => {
      // Keep this callback synchronous; SDK methods here can deadlock its Auth lock.
      if (alive) {
        observedAuth = true;
        if (currentSession.current?.user.id !== value?.user.id) {
          setLocked(false);
          setBusy(false);
        }
        currentSession.current = value;
        setSession(value);
      }
    });
    void initialized.then(({ data, error, destination, callbackMessage }) => {
      if (!alive) return;
      // A delayed callback must not resurrect a session that signed out/switched in another tab.
      const latest = observedAuth ? currentSession.current : data.session;
      currentSession.current = latest;
      setSession(latest);
      setLoading(false);
      if (error || authDenied) setMessage("Google sign-in did not complete. Please try again.");
      else if (callbackMessage) setMessage(callbackMessage);
      if (destination) {
        void navigate(latest?.user.id === data.session?.user.id ? destination : "/", {
          replace: true,
        });
      }
    }).catch(() => {
      if (alive) {
        setLoading(false);
        setMessage("Could not restore your sign-in. Please try again.");
      }
    });
    const controller = new AbortController();
    void fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/health`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || body.status !== "ok" || body.application !== "videoalbum") {
          throw new Error("health");
        }
        if (alive) setConnection("Supabase backend connected");
      }).catch(() => {
        if (alive) setConnection("Backend unavailable. Please try again shortly.");
      });
    return () => {
      alive = false;
      subscription.unsubscribe();
      controller.abort();
    };
  }, [navigate]);

  useEffect(() => {
    setConfirmDelete(false);
    if (!session) {
      setAccount(null);
      return;
    }
    const controller = new AbortController();
    void client.functions.invoke("account", {
      body: { action: "status" },
      signal: controller.signal,
    })
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) {
          setAccount(null);
          setMessage("Could not verify account access. Refresh the page to retry, or sign out.");
        } else {
          setAccount({
            owner: data.user.id,
            email: data.user.email,
            deleting: data.deletion_requested === true,
          });
        }
      }).catch(() => {
        if (!controller.signal.aborted) {
          setAccount(null);
          setMessage("Could not verify account access. Refresh the page to retry, or sign out.");
        }
      });
    return () => controller.abort();
  }, [session?.access_token]);

  async function signIn() {
    setBusy(true);
    rememberReturn(sessionStorage, "auth", path);
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: {
          scopes: "openid email profile",
          redirectTo: new URL(import.meta.env.BASE_URL, location.origin).href,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) {
        sessionStorage.removeItem(returnKey);
        setMessage("Google sign-in is unavailable. Please try again shortly.");
      }
    } catch {
      sessionStorage.removeItem(returnKey);
      setMessage("Google sign-in is unavailable. Please try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (!confirmDelete || busy || !session) return;
    stopProviderWork();
    const deletingSession = session;
    setLocked(true);
    setBusy(true);
    setMessage("Deleting your VideoAlbum account…");
    try {
      const { data, error } = await client.functions.invoke("account", {
        body: { action: "delete", confirm: true },
        headers: { Authorization: `Bearer ${deletingSession.access_token}` },
      });
      if (currentSession.current?.user.id !== deletingSession.user.id) return;
      if (error) throw new Error("delete");
      if (data.deleted) {
        await leaveAccount(
          data.provider_revocation_pending
            ? "Your VideoAlbum account was deleted. Google access revocation is pending. Your YouTube videos and printed codes are unchanged."
            : "Your VideoAlbum account was deleted. Your YouTube videos and printed codes are unchanged.",
        );
      } else {
        setAccount({ owner: deletingSession.user.id, email: account?.email, deleting: true });
        setMessage(
          "App access is blocked while account deletion finishes. You can retry deletion below.",
        );
      }
    } catch {
      if (currentSession.current?.user.id === deletingSession.user.id) {
        setMessage(
          "Deletion could not be confirmed. Retry below, or sign out and check again later.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const owned = account?.owner === session?.user.id ? account : null;
  useEffect(() => {
    document.title = `${title} | VideoAlbum`;
    const routeHeading = document.querySelector<HTMLElement>(".content h1, .content h2");
    const target = routeHeading ?? heading.current;
    if (target) {
      target.tabIndex = -1;
      target.focus();
    }
    setConfirmDelete(false);
  }, [path, title]);
  if (loading) {
    return (
      <main className="auth-page">
        <p role="status">Restoring your sign-in…</p>
      </main>
    );
  }
  if (!session) {
    return (
      <main className="auth-page">
        <div className="auth-card">
          <a className="brand" href="/">VideoAlbum</a>
          <h1 ref={heading} tabIndex={-1}>Prepare a photo album with video QR labels</h1>
          <p>
            Organize your client’s videos, design labels and prepare print-ready codes in one place.
          </p>
          {message && <p role="status">{message}</p>}
          <button
            className="google-button"
            type="button"
            disabled={busy}
            onClick={() => void signIn()}
          >
            Continue with Google
          </button>
          <p className="muted">
            Google sign-in is separate from YouTube access. We request YouTube permission only when
            you choose to connect a channel.
          </p>
        </div>
      </main>
    );
  }
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/albums">VideoAlbum</Link>
        <div className="top-actions">
          <label className="theme-select">
            <span>Appearance</span>
            <select
              aria-label="Appearance"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </label>
          <details className="account-menu">
            <summary>{owned?.email ?? "Account"}</summary>
            <div>
              <Link to="/account">Settings</Link>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  stopProviderWork();
                  setLocked(true);
                  setBusy(true);
                  void leaveAccount("Signed out of this browser.");
                }}
              >
                Sign out
              </button>
            </div>
          </details>
        </div>
      </header>
      <div className="workspace">
        <aside className="sidebar">
          <nav aria-label="Workspace">
            <NavLink to="/albums">Albums</NavLink>
            <NavLink to="/account">Settings</NavLink>
            <Link to="/print-guide">Print guide</Link>
          </nav>
          <p className="connection-indicator">
            <i /> {connection}
          </p>
        </aside>
        <div className="content">
          <p role="status" className="global-message">{message}</p>
          {owned && (owned.deleting || locked) && path !== "/account" && (
            <p className="notice">
              Account access is blocked.{" "}
              <Link to="/account">Open Settings to retry deletion or sign out.</Link>
            </p>
          )}
          <PrintDrafts key={`${owned?.owner}:${!!owned && !owned.deleting && !locked}`}>
            <Outlet
              context={{
                owner: owned?.owner ?? null,
                email: owned?.email ?? null,
                canAccess: !!owned && !owned.deleting && !locked,
                accountAvailable: !!owned || locked,
                confirmDelete,
                setConfirmDelete,
                busy,
                retryDelete: !!owned?.deleting || locked,
                onDelete: deleteAccount,
              } satisfies AppAccess}
            />
          </PrintDrafts>
        </div>
      </div>
    </div>
  );
}

type AppAccess = {
  owner: string | null;
  email: string | null;
  canAccess: boolean;
  accountAvailable: boolean;
  confirmDelete: boolean;
  setConfirmDelete: (confirmed: boolean) => void;
  busy: boolean;
  retryDelete: boolean;
  onDelete: () => Promise<void>;
};

export function useAppAccess() {
  return useOutletContext<AppAccess>();
}
