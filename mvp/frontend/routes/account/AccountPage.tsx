import { useEffect, useState } from "react";
import { Link } from "react-router";
import { client } from "../../auth/client";
import { useAppAccess } from "../../app/App";
import { stopProviderWork } from "../../auth/provider-stop";

type StudioConnection = {
  connected: boolean;
  channel: { id: string; title: string } | null;
  refreshDeadline?: string | null;
  continuingConsent?: boolean;
};

export function AccountPage() {
  const {
    owner,
    email,
    canAccess,
    accountAvailable,
    confirmDelete,
    setConfirmDelete,
    busy,
    retryDelete,
    onDelete,
  } = useAppAccess();
  const [connection, setConnection] = useState<StudioConnection | null>(null),
    [checking, setChecking] = useState(true),
    [message, setMessage] = useState(""),
    [working, setWorking] = useState(false);
  useEffect(() => {
    if (!canAccess) return;
    const c = new AbortController();
    setChecking(true);
    void client.functions.invoke("studio", { body: { action: "connection" }, signal: c.signal })
      .then(({ data, error }) => {
        if (!c.signal.aborted) {
          if (error) setMessage("Could not check YouTube connection.");
          else setConnection(data);
          setChecking(false);
        }
      }).catch(() => {
        if (!c.signal.aborted) {
          setMessage("Could not check YouTube connection.");
          setChecking(false);
        }
      });
    return () => c.abort();
  }, [owner, canAccess]);
  if (!accountAvailable) return null;
  async function connect() {
    if (!owner || working) return;
    setWorking(true);
    setMessage("");
    try {
      const { data, error } = await client.functions.invoke("studio", {
        body: { action: "connect", continuingConsent: true },
      });
      if (error || !data?.authorization_url) throw new Error();
      const url = new URL(data.authorization_url);
      if (url.origin !== "https://accounts.google.com") throw new Error();
      const { data: session } = await client.auth.getSession();
      if (session.session?.user.id !== owner) throw new Error();
      sessionStorage.setItem(
        "videoalbum.return",
        JSON.stringify({ flow: "youtube", path: "/account", owner, created: Date.now() }),
      );
      location.assign(url.href);
    } catch {
      setMessage("Could not start YouTube consent. Try again shortly.");
      setWorking(false);
    }
  }
  async function disconnect() {
    stopProviderWork();
    setWorking(true);
    setMessage("");
    try {
      const { data, error } = await client.functions.invoke("studio", {
        body: { action: "disconnect" },
      });
      if (error || data?.error) throw new Error();
      setConnection({ connected: false, channel: null });
      setMessage(
        data.providerRevocationPending
          ? "Disconnected. Google access revocation is pending. Your YouTube videos and printed codes are unchanged."
          : "Disconnected. Your YouTube videos and printed codes are unchanged.",
      );
    } catch {
      setMessage("Disconnect could not be confirmed. Retry before continuing album work.");
    } finally {
      setWorking(false);
    }
  }
  return (
    <section className="page settings-page" aria-labelledby="account-title">
      <header className="page-head">
        <div>
          <p className="eyebrow">PREFERENCES & ACCESS</p>
          <h1 id="account-title">Settings</h1>
        </div>
      </header>
      <section className="panel">
        <h2>Account</h2>
        <p>{email ?? "Google account"}</p>
        <p>
          Appearance can be changed from the header. Light, Dark and System preferences are saved in
          this browser.
        </p>
      </section>
      <section className="panel">
        <h2>YouTube channel</h2>
        <p>
          YouTube access is separate from Google sign-in. While connected, VideoAlbum periodically
          verifies saved videos so new exports use current channel information. You can disconnect
          at any time.
        </p>
        {checking ? <p role="status">Checking YouTube connection…</p> : connection?.channel && (
          <p>
            Connected channel: <strong>{connection.channel.title}</strong>
          </p>
        )}
        <p>
          Your albums, captions and print settings stay saved if you disconnect. Disconnect requests
          Google access revocation and removes saved YouTube associations. You may reconnect and
          assign videos again. YouTube videos and printed codes are unchanged. Expired or erased
          video links cannot be recovered by VideoAlbum.
        </p>
        {connection?.connected
          ? (
            <button
              type="button"
              className="secondary"
              disabled={working || checking}
              onClick={() => void disconnect()}
            >
              Disconnect YouTube
            </button>
          )
          : (
            <button type="button" disabled={working || checking} onClick={() => void connect()}>
              Connect YouTube
            </button>
          )}
        {message && <p role="status">{message}</p>}
      </section>
      <section className="panel">
        <h2>Print guide</h2>
        <p>Review physical sizes, 100% print scale and video access.</p>
        <Link to="/print-guide">Open print guide</Link>
      </section>
      <section className="panel">
        <h2 id="delete-title">Delete account</h2>
        <p>
          Permanently delete your VideoAlbum account, albums, captions and saved associations. This
          stops work in VideoAlbum and requests Google access revocation. Your YouTube videos and
          printed QR codes remain unchanged. Signing in again later creates a new VideoAlbum
          account.
        </p>
        <label className="radio">
          <input
            type="checkbox"
            checked={confirmDelete}
            disabled={busy}
            onChange={(event) => setConfirmDelete(event.target.checked)}
          />I understand that my VideoAlbum data will be permanently deleted.
        </label>
        <p>
          <button
            type="button"
            className="danger"
            disabled={!confirmDelete || busy}
            onClick={() => void onDelete()}
          >
            {retryDelete ? "Retry account deletion" : "Delete my account"}
          </button>
        </p>
      </section>
    </section>
  );
}
