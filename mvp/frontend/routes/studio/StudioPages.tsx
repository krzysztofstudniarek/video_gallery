import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import QRCode from "qrcode";
import type { CSSProperties, ReactNode } from "react";
import { client } from "../../auth/client";
import { useAppAccess } from "../../app/App";
import { downloadFile } from "../print/artifacts";

const presets = ["Classic Black", "Warm Sepia", "Botanical Green", "Navy Minimal"];
const ink = ["#111111", "#563b29", "#1d4b35", "#17324f"];
type Album = {
  id: string;
  title: string;
  client_name: string;
  event_date: string | null;
  qr_preset_id: number;
  qr_size_mm: number;
  orientation: "portrait" | "landscape";
  print_captions: boolean;
  revision: number;
  exported_revision: number | null;
  status: string;
  updated_at: string;
  last_exported_at: string | null;
};
type Entry = {
  id: string;
  caption: string;
  sort_order: number;
  association_state: string;
  upload_state?: string | null;
  association: null | {
    provider_video_id: string;
    provider_title: string;
    thumbnail_url?: string;
    duration_seconds?: number;
    visibility: string;
    processing: string;
  };
};
type ChannelVideo = {
  id: string;
  title: string;
  processed: boolean;
  visibility: string;
  processing: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
};
type ExportEntry = { id: string; caption: string; visibility: string; destination: string };
type ExcludedEntry = { id: string; reason: string };
type AlbumSnapshot = {
  snapshotId: string;
  albumId: string;
  revision: number;
  title: string;
  expiresAt: string;
  settings: {
    qrSizeMm: number;
    orientation: "portrait" | "landscape";
    printCaptions: boolean;
    preset: number;
  };
  entries: ExportEntry[];
  excluded: ExcludedEntry[];
};
type DesignPatch = Partial<
  Pick<Album, "qr_preset_id" | "qr_size_mm" | "orientation" | "print_captions">
>;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function useOwner() {
  const { owner, canAccess } = useAppAccess();
  return canAccess ? owner : null;
}
function StudioDialog(
  { labelledBy, onClose, children }: {
    labelledBy: string;
    onClose: () => void;
    children: ReactNode;
  },
) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}
function AlbumTile({ album }: { album: Album }) {
  const { data } = useAlbumCount(album.id);
  return (
    <article className="album-tile">
      <div>
        <h2>{album.title}</h2>
        {album.client_name && <p>{album.client_name}</p>}
        <p>{data ?? "…"} videos · {album.status === "exported" ? "Exported" : "In preparation"}</p>
      </div>
      <Link className="button" to={`/albums/${album.id}`}>Open album</Link>
    </article>
  );
}
function YouTubeWarning() {
  return (
    <aside className="youtube-warning" role="alert">
      <div>
        <h2>YouTube account not connected</h2>
        <p>Connect your YouTube account in Settings to upload videos and prepare album labels.</p>
      </div>
      <Link className="button" to="/account">Go to Settings</Link>
    </aside>
  );
}
function useAlbumCount(id: string) {
  const [data, setData] = useState<number>();
  useEffect(() => {
    let alive = true;
    void client.from("videos").select("id", { count: "exact", head: true }).eq("album_id", id).then(
      ({ count }) => {
        if (alive) setData(count ?? 0);
      },
    );
    return () => {
      alive = false;
    };
  }, [id]);
  return { data };
}
export function AlbumsPage() {
  const owner = useOwner(), navigate = useNavigate();
  const [albums, setAlbums] = useState<Album[]>([]), [loading, setLoading] = useState(true);
  const [youtubeConnected, setYoutubeConnected] = useState<boolean | null>(null);
  const [error, setError] = useState(""),
    [createDialogOpen, setCreateDialogOpen] = useState(false),
    [saving, setSaving] = useState(false),
    [title, setTitle] = useState("");
  const [clientName, setClientName] = useState(""), [date, setDate] = useState("");
  const refresh = () => {
    if (!owner) return;
    setLoading(true);
    setError("");
    void client.from("albums").select("*").order("sort_order").order("id").then(
      ({ data, error }) => {
        if (error) setError("Could not load albums. Try again.");
        else {setAlbums(
            (data ?? []).map((a) => ({
              ...a,
              status: a.exported_revision === a.revision ? "exported" : "in_preparation",
            })) as Album[],
          );}
        setLoading(false);
      },
    );
  };
  useEffect(() => {
    refresh();
  }, [owner]);
  useEffect(() => {
    if (!owner) {
      setYoutubeConnected(null);
      return;
    }
    const controller = new AbortController();
    void studio({ action: "connection" }, controller.signal).then(
      (connection) => setYoutubeConnected(connection.connected === true),
    ).catch(() => {
      if (!controller.signal.aborted) setYoutubeConnected(null);
    });
    return () => controller.abort();
  }, [owner]);
  async function create() {
    if (!owner || !title.trim()) return;
    setSaving(true);
    setError("");
    const { data, error } = await client.from("albums").insert({
      owner_id: owner,
      title: title.trim(),
      client_name: clientName.trim(),
      event_date: date || null,
    }).select("id").single();
    setSaving(false);
    if (error || !data) {
      setError(
        error?.code === "23514"
          ? "Your account has reached its album limit."
          : "Could not save this album. Check its details and try again.",
      );
      return;
    }
    void navigate(`/albums/${data.id}/assign`);
  }
  return (
    <section className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>Albums</h1>
        </div>
        <button type="button" onClick={() => setCreateDialogOpen(true)}>Create album</button>
      </header>
      {youtubeConnected === false && <YouTubeWarning />}
      {error && <p role="alert">{error}</p>}
      {loading ? <p role="status">Loading albums…</p> : albums.length === 0
        ? (
          <div className="empty">
            <h2>Start with an album</h2>
            <p>Create a client album to organize videos and prepare printed QR labels.</p>
            <button type="button" onClick={() => setCreateDialogOpen(true)}>Create album</button>
          </div>
        )
        : <div className="album-list">{albums.map((a) => <AlbumTile key={a.id} album={a} />)}</div>}
      {createDialogOpen && (
        <StudioDialog
          labelledBy="create-title"
          onClose={() => setCreateDialogOpen(false)}
        >
          <button
            type="button"
            className="modal-close"
            onClick={() => setCreateDialogOpen(false)}
            aria-label="Close"
          >
            ×
          </button>
          <h2 id="create-title">Create album</h2>
          <label>
            Album name<input
              autoFocus
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Client name (optional)<input
              maxLength={200}
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
            />
          </label>
          <label>
            Event date (optional)<input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="quiet" onClick={() => setCreateDialogOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !title.trim()}
              onClick={() => void create()}
            >
              Save album
            </button>
          </div>
        </StudioDialog>
      )}
    </section>
  );
}
async function studio(body: Record<string, unknown>, signal?: AbortSignal) {
  const { data, error } = await client.functions.invoke("studio", { body, signal });
  if (error) {
    let code = data?.error;
    try {
      const response = (error as { context?: Response }).context;
      if (!code && response) code = (await response.clone().json())?.error;
    } catch { /* use the stable generic code below */ }
    throw new Error(code ?? "request_failed");
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
function friendly(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  return ({
    album_changed: "This album changed in another session. Reload it before continuing.",
    no_ready_entries:
      "No videos are ready to export. Review each entry's readiness and connect or reassign videos as needed.",
    verification_required:
      "The provider could not freshly verify these videos. Try again when YouTube is available.",
    reconnect_youtube: "Reconnect YouTube and assign the videos again.",
    video_capacity: "This album or account has reached its video limit.",
    continuing_consent_required: "Connect YouTube to continue.",
    album_unavailable: "This album is no longer available.",
  } as Record<string, string>)[code] ??
    "Could not complete the request. Check your connection and try again.";
}
function readiness(entry: Entry) {
  if (entry.association_state === "ready") return "Ready for labels";
  if (entry.association_state === "private") return "Private · not printable";
  if (entry.association_state === "unavailable") return "Video unavailable";
  if (entry.association_state === "reconnect_required") return "Reconnect required";
  if (["queued", "initiating", "transferring"].includes(entry.upload_state ?? "")) {
    return "Uploading";
  }
  if (entry.upload_state === "uploaded" || entry.association_state === "processing") {
    return "Processing";
  }
  return ({
    ready: "Ready for labels",
    private: "Private · not printable",
    unavailable: "Video unavailable",
    reconnect_required: "Reconnect required",
    reassign_required: "Reassign required",
  } as Record<string, string>)[entry.association_state] ?? "Reassign required";
}
function sheetCount(
  rows: Array<{ caption: string }>,
  mm: number,
  orientation: string,
  printCaptions: boolean,
) {
  if (!rows.length) return 0;
  const pageWidth = orientation === "landscape" ? 277 : 190,
    pageHeight = orientation === "landscape" ? 190 : 277,
    gap = 4;
  const columns = Math.max(1, Math.floor((pageWidth + gap) / (mm + gap)));
  let pages = 1, used = 18;
  for (let offset = 0; offset < rows.length; offset += columns) {
    const height = Math.max(
      ...rows.slice(offset, offset + columns).map((row) => {
        if (!printCaptions || !row.caption) return mm;
        const font = Math.min(2.5, Math.max(1.2, mm * .05)),
          line = Math.max(10, Math.floor(mm / (font * .55)));
        let lines = 0;
        for (const word of row.caption.trim().split(/\s+/).filter(Boolean)) {
          lines += Math.max(1, Math.ceil(Array.from(word).length / line));
        }
        return mm + Math.max(8, lines * font * 1.2 + font * 1.5);
      }),
    );
    if (used + height > pageHeight && used > 18) {
      pages++;
      used = 18;
    }
    used += height + gap;
  }
  return pages;
}
export function AlbumPage() {
  const owner = useOwner(), { albumId, step: rawStep } = useParams(), navigate = useNavigate();
  const step = ["assign", "design", "review"].includes(rawStep ?? "") ? rawStep! : "details";
  const [album, setAlbum] = useState<Album | null>(null),
    [entries, setEntries] = useState<Entry[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [connection, setConnection] = useState<
    { connected: boolean; connectionId?: string; channel?: { title: string } | null } | null
  >(null);
  const [picker, setPicker] = useState(false),
    [channelRows, setChannelRows] = useState<ChannelVideo[]>([]),
    [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]),
    [channelNext, setChannelNext] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [reassignEntryId, setReassignEntryId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<AlbumSnapshot | null>(null);
  const [edit, setEdit] = useState({ title: "", client_name: "", event_date: "" });
  async function load(signal?: AbortSignal) {
    if (!albumId || !uuid.test(albumId)) {
      setError("This album link is invalid.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const a = await studio({ action: "album", albumId }, signal);
      if (signal?.aborted) return;
      setAlbum(a as Album);
      const currentEntries: Entry[] = a.entries ?? [];
      const uploadJobs = currentEntries.length
        ? await client.from("upload_jobs").select("video_id,state").eq("album_id", albumId)
          .abortSignal(signal ?? new AbortController().signal)
        : { data: [], error: null };
      if (signal?.aborted) return;
      const activeUploads = new Map(
        (uploadJobs.data ?? []).map((job) => [job.video_id, job.state]),
      );
      setEntries(
        currentEntries.map((entry) => ({
          ...entry,
          upload_state: activeUploads.get(entry.id) ?? null,
        })),
      );
      setEdit({ title: a.title, client_name: a.client_name ?? "", event_date: a.event_date ?? "" });
      if (step === "assign") {
        try {
          const c = await studio({ action: "connection" }, signal);
          if (!signal?.aborted) setConnection(c);
        } catch {
          if (!signal?.aborted) setMessage("Could not check YouTube connection. Retry Add videos.");
        }
      }
    } catch (e) {
      if (!signal?.aborted) setError(friendly(e));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [owner, albumId, step]);
  useEffect(() => {
    if (!snapshot?.expiresAt) return;
    const timer = setTimeout(() => {
      setSnapshot(null);
      setMessage("Export preparation expired. Prepare a fresh verified export.");
    }, Math.max(0, Date.parse(snapshot.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [snapshot?.expiresAt]);
  async function saveAlbum() {
    if (!album || !edit.title.trim()) return;
    setSnapshot(null);
    setBusy(true);
    setMessage("");
    const { data, error } = await client.from("albums").update({
      title: edit.title.trim(),
      client_name: edit.client_name.trim(),
      event_date: edit.event_date || null,
    }).eq("id", album.id).select("*").single();
    setBusy(false);
    if (error || !data) setMessage("Could not save album details.");
    else {
      setAlbum(
        {
          ...album,
          ...data,
          status: data.exported_revision === data.revision ? "exported" : "in_preparation",
        } as Album,
      );
      setMessage("Saved");
    }
  }
  async function saveDesign(patch: DesignPatch) {
    if (!album) return;
    setSnapshot(null);
    setBusy(true);
    setAlbum({ ...album, ...patch });
    const { data, error } = await client.from("albums").update(patch).eq("id", album.id).select("*")
      .single();
    setBusy(false);
    if (error || !data) {
      setMessage("Could not save print settings. Reload and retry.");
      void load();
    } else {setAlbum(
        {
          ...data,
          status: data.exported_revision === data.revision ? "exported" : "in_preparation",
        } as Album,
      );}
  }
  async function connect() {
    setBusy(true);
    setMessage("");
    try {
      const result = await studio({ action: "connect", continuingConsent: true });
      const url = new URL(result.authorization_url);
      if (url.origin !== "https://accounts.google.com") throw new Error();
      const { data } = await client.auth.getSession();
      if (data.session?.user.id !== owner) throw new Error();
      sessionStorage.setItem(
        "videoalbum.return",
        JSON.stringify({
          flow: "youtube",
          path: `/albums/${albumId}/assign`,
          owner,
          created: Date.now(),
        }),
      );
      location.assign(url.href);
    } catch {
      setBusy(false);
      setMessage("Could not start YouTube consent. Try again.");
    }
  }
  async function openPicker() {
    setBusy(true);
    setMessage("");
    setSelectedVideoIds([]);
    setPicker(true);
    try {
      const c = await studio({ action: "connection" });
      setConnection(c);
      if (!c.connected) return;
      const page = await studio({ action: "list" });
      setChannelRows(page.items ?? []);
      setChannelNext(page.nextPageToken ?? null);
    } catch (e) {
      setMessage(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  async function loadMoreChannelVideos() {
    if (!channelNext || busy) return;
    setBusy(true);
    try {
      const page = await studio({ action: "list", pageToken: channelNext });
      setChannelRows((rows) => [...rows, ...(page.items ?? [])]);
      setChannelNext(page.nextPageToken ?? null);
    } catch (e) {
      setMessage(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  async function assignSelected() {
    if (!album || !selectedVideoIds.length) return;
    setSnapshot(null);
    setBusy(true);
    setMessage("");
    let revision = album.revision;
    let assigned = 0;
    try {
      for (const providerVideoId of selectedVideoIds) {
        await studio({
          action: reassignEntryId ? "reassign" : "assign",
          albumId: album.id,
          providerVideoId,
          revision,
          ...(reassignEntryId ? { entryId: reassignEntryId } : {}),
        });
        assigned++;
        const latest = await studio({ action: "album", albumId: album.id });
        revision = latest.revision;
      }
      await load();
      setPicker(false);
      setReassignEntryId(null);
      setSelectedVideoIds([]);
    } catch (e) {
      await load();
      const problem = friendly(e);
      setMessage(
        assigned ? `Added ${assigned} video${assigned === 1 ? "" : "s"}. ${problem}` : problem,
      );
    } finally {
      setBusy(false);
    }
  }
  async function unassign(entry: Entry) {
    if (!album) return;
    setSnapshot(null);
    setBusy(true);
    try {
      await studio({
        action: "unassign",
        albumId: album.id,
        entryId: entry.id,
        revision: album.revision,
      });
      await load();
    } catch (e) {
      setMessage(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  async function persistEntries(next: Entry[]) {
    if (!album) return;
    setSnapshot(null);
    setEntries(next);
    const { data, error } = await client.rpc("save_album_entries", {
      p_album: album.id,
      p_revision: album.revision,
      p_entries: next.map((e) => ({ id: e.id, caption: e.caption })),
    });
    if (error) {
      setMessage(
        error.code === "40001"
          ? friendly(new Error("album_changed"))
          : "Could not save captions and order.",
      );
      void load();
    } else setAlbum({ ...album, revision: Number(data), status: "in_preparation" });
  }
  async function prepareExport() {
    setBusy(true);
    setMessage("");
    try {
      const result = await studio({ action: "prepare_export", albumId }) as AlbumSnapshot;
      setSnapshot(result);
      setAlbum((a) => a ? { ...a, ...result.settings, revision: result.revision } : a);
      navigate(`/albums/${albumId}/review`, { replace: true });
    } catch (e) {
      setMessage(friendly(e));
      setSnapshot(null);
    } finally {
      setBusy(false);
    }
  }
  async function acknowledge() {
    if (!snapshot) return;
    const { data, error } = await client.rpc("acknowledge_album_export", {
      p_album: snapshot.albumId,
      p_snapshot: snapshot.snapshotId,
    });
    if (error || !data) {
      setMessage("This export preparation expired or the album changed. Prepare it again.");
    } else {
      setMessage("Export recorded. Your album is saved and ready to edit again.");
      void load();
    }
  }
  if (loading) {
    return (
      <section className="page">
        <p role="status">Loading album…</p>
      </section>
    );
  }
  if (error || !album) {
    return (
      <section className="page">
        <p role="alert">{error}</p>
        <Link to="/albums">Back to albums</Link>
      </section>
    );
  }
  return (
    <section className="page">
      <header className="page-head album-head">
        <div>
          <Link to="/albums" className="back">← Albums</Link>
          <p className="eyebrow">
            {album.client_name || "CLIENT ALBUM"}
            {album.event_date ? ` · ${album.event_date}` : ""}
          </p>
          <h1>{album.title}</h1>
        </div>
        <span className="saved-status">
          {album.status === "exported" ? "Exported" : "In preparation"}
        </span>
      </header>
      <nav className="steps" aria-label="Album preparation">
        {[["details", "Album details"], ["assign", "Assign videos"], ["design", "Design labels"], [
          "review",
          "Review & export",
        ]].map(([key, label], i) => (
          <Link
            className={step === key ? "active" : ""}
            key={key}
            to={key === "details" ? `/albums/${album.id}` : `/albums/${album.id}/${key}`}
          >
            <span>{i + 1}</span>
            {label}
          </Link>
        ))}
      </nav>
      {step === "assign" && connection?.connected === false && <YouTubeWarning />}
      {message && <p role="status" className="notice">{message}</p>}
      {step === "details" && (
        <section className="panel form-panel">
          <h2>Album details</h2>
          <p>Keep this album saved and editable after export.</p>
          <label>
            Album name<input
              maxLength={200}
              value={edit.title}
              onChange={(e) => setEdit({ ...edit, title: e.target.value })}
            />
          </label>
          <label>
            Client name (optional)<input
              maxLength={200}
              value={edit.client_name}
              onChange={(e) => setEdit({ ...edit, client_name: e.target.value })}
            />
          </label>
          <label>
            Event date (optional)<input
              type="date"
              value={edit.event_date}
              onChange={(e) => setEdit({ ...edit, event_date: e.target.value })}
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="danger"
              onClick={async () => {
                if (confirm("Delete this album? YouTube videos will not be changed.")) {
                  await client.from("albums").delete().eq("id", album.id);
                  void navigate("/albums");
                }
              }}
            >
              Delete album
            </button>
            <button
              type="button"
              disabled={busy || !edit.title.trim()}
              onClick={() => void saveAlbum()}
            >
              Save details
            </button>
          </div>
        </section>
      )}
      {step === "assign" && (
        <section className="panel">
          <div className="section-head">
            <div>
              <h2>Videos in this album</h2>
              <p>Only current Public and Unlisted videos can be printed.</p>
            </div>
            <button type="button" disabled={busy} onClick={() => void openPicker()}>
              Add videos
            </button>
          </div>
          {entries.length === 0
            ? (
              <div className="empty compact">
                <h3>No videos assigned</h3>
                <p>Add videos to begin designing labels.</p>
              </div>
            )
            : (
              <div className="entry-list">
                {entries.map((entry, i) => (
                  <article className="entry-row" key={entry.id}>
                    {entry.association?.thumbnail_url
                      ? <img src={entry.association.thumbnail_url} alt="" />
                      : <div className="thumb-placeholder" />}
                    <div className="entry-main">
                      <strong>
                        {entry.association?.provider_title ?? "Video needs reassignment"}
                      </strong>
                      <span>
                        {entry.association
                          ? `${entry.association.visibility} · ${readiness(entry)}${
                            entry.association.duration_seconds
                              ? ` · ${Math.floor(entry.association.duration_seconds / 60)}:${
                                String(Math.floor(entry.association.duration_seconds % 60))
                                  .padStart(2, "0")
                              }`
                              : ""
                          }`
                          : readiness(entry)}
                      </span>
                      <input
                        aria-label="Printed caption"
                        maxLength={2000}
                        value={entry.caption}
                        placeholder="Printed caption"
                        onChange={(e) =>
                          setEntries((rows) =>
                            rows.map((x) =>
                              x.id === entry.id ? { ...x, caption: e.target.value } : x
                            )
                          )}
                        onBlur={() => void persistEntries(entries)}
                      />
                    </div>
                    <div className="entry-actions">
                      <button
                        type="button"
                        className="quiet"
                        disabled={i === 0 || busy}
                        aria-label="Move up"
                        onClick={() =>
                          void persistEntries([...entries.slice(0, i - 1), entry, entries[i - 1]])}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="quiet"
                        disabled={i === entries.length - 1 || busy}
                        aria-label="Move down"
                        onClick={() =>
                          void persistEntries([
                            ...entries.slice(0, i),
                            entries[i + 1],
                            entry,
                            ...entries.slice(i + 2),
                          ])}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="quiet"
                        disabled={busy}
                        onClick={() => {
                          setReassignEntryId(entry.id);
                          void openPicker();
                        }}
                      >
                        Reassign
                      </button>
                      <button
                        type="button"
                        className="quiet"
                        disabled={busy}
                        onClick={() => void unassign(entry)}
                      >
                        Unassign
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          <div className="actions">
            <Link className="button secondary" to={`/albums/${album.id}/design`}>
              Continue to labels
            </Link>
          </div>
        </section>
      )}
      {step === "design" && (
        <section className="design-grid">
          <div className="panel form-panel">
            <h2>Design labels</h2>
            <label>
              Style<select
                disabled={busy}
                value={album.qr_preset_id}
                onChange={(e) => void saveDesign({ qr_preset_id: Number(e.target.value) })}
              >
                {presets.map((name, i) => <option value={i + 1} key={name}>{name}</option>)}
              </select>
            </label>
            <fieldset disabled={busy}>
              <legend>QR physical size</legend>
              {[20, 25, 30, 40, 50].map((n) => (
                <label className="radio" key={n}>
                  <input
                    type="radio"
                    name="size"
                    checked={album.qr_size_mm === n}
                    onChange={() => void saveDesign({ qr_size_mm: n })}
                  />
                  {n} mm
                </label>
              ))}
            </fieldset>
            <fieldset disabled={busy}>
              <legend>A4 paper orientation</legend>
              {(["portrait", "landscape"] as const).map((x) => (
                <label className="radio" key={x}>
                  <input
                    type="radio"
                    name="orientation"
                    checked={album.orientation === x}
                    onChange={() => void saveDesign({ orientation: x })}
                  />
                  {x}
                </label>
              ))}
            </fieldset>
            <label className="radio">
              <input
                type="checkbox"
                disabled={busy}
                checked={album.print_captions}
                onChange={(e) => void saveDesign({ print_captions: e.target.checked })}
              />Print caption labels
            </label>
            <p className="muted">Print at 100% scale. There are no numbers or cutting lines.</p>
            <Link className="button secondary" to={`/albums/${album.id}/review`}>
              Review & export
            </Link>
          </div>
          <div className={`paper-preview ${album.orientation}`}>
            <h3>{album.title}</h3>
            <div
              className="preview-labels"
              style={{
                gridTemplateColumns: `repeat(${
                  Math.max(
                    1,
                    Math.floor(
                      ((album.orientation === "landscape" ? 277 : 190) + 4) /
                        (album.qr_size_mm + 4),
                    ),
                  )
                },1fr)`,
              }}
            >
              {(entries.length
                ? entries
                : [{ id: "preview", caption: "Caption preview", association: null } as Entry])
                .slice(
                  0,
                  Math.max(
                    1,
                    Math.floor(
                      ((album.orientation === "landscape" ? 277 : 190) + 4) /
                        (album.qr_size_mm + 4),
                    ) *
                      Math.floor(
                        ((album.orientation === "landscape" ? 190 : 277) - 28) /
                          (album.qr_size_mm + 12),
                      ),
                  ),
                ).map((e) => (
                  <div className="preview-label" key={e.id}>
                    <div
                      className="fake-qr"
                      style={{
                        width: `calc(100cqw * ${album.qr_size_mm / 210})`,
                        height: `calc(100cqw * ${album.qr_size_mm / 210})`,
                        color: ink[album.qr_preset_id - 1],
                      }}
                    >
                      ▦
                    </div>
                    {album.print_captions && (
                      <span>
                        {e.caption ||
                          (e.association ? e.association.provider_title : "Caption placeholder")}
                      </span>
                    )}
                  </div>
                ))}
            </div>
            <small>
              A4 · {album.orientation} · layout preview; verified codes appear in Review
            </small>
          </div>
        </section>
      )}
      {step === "review" && (
        <section className="panel">
          <h2>Review & export</h2>
          {!snapshot
            ? (
              <>
                <p>Prepare a fresh check of this album before making printable files.</p>
                <dl className="review-summary">
                  <dt>Style</dt>
                  <dd>{presets[album.qr_preset_id - 1]}</dd>
                  <dt>Code size</dt>
                  <dd>{album.qr_size_mm} mm</dd>
                  <dt>Paper</dt>
                  <dd>A4 {album.orientation}</dd>
                  <dt>Sheets (current entries)</dt>
                  <dd>
                    {sheetCount(entries, album.qr_size_mm, album.orientation, album.print_captions)}
                  </dd>
                </dl>
                {entries.length > 0 && (
                  <ul className="excluded">
                    {entries.filter((e) => readiness(e) !== "Ready for labels").map((e) => (
                      <li key={e.id}>
                        {e.caption || e.association?.provider_title || "Video"}: {readiness(e)}
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  disabled={busy || entries.length === 0}
                  onClick={() => void prepareExport()}
                >
                  Prepare fresh export
                </button>
                {entries.length === 0 && (
                  <p className="muted">Add videos to this album before preparing an export.</p>
                )}
              </>
            )
            : (
              <>
                <p>
                  {snapshot.entries?.length ?? 0} printable videos ·{" "}
                  {snapshot.excluded?.length ?? 0} excluded · {sheetCount(
                    snapshot.entries ?? [],
                    snapshot.settings?.qrSizeMm ?? album.qr_size_mm,
                    snapshot.settings?.orientation ?? album.orientation,
                    snapshot.settings?.printCaptions ?? album.print_captions,
                  )} sheets
                </p>
                {snapshot.excluded?.length > 0 && (
                  <ul className="excluded">
                    {snapshot.excluded.map((e) => (
                      <li key={e.id}>
                        {entries.find((x) => x.id === e.id)?.caption || "Video"}:{" "}
                        {e.reason.replaceAll("_", " ")}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="export-actions">
                  <button
                    type="button"
                    disabled={snapshot.entries.length === 0}
                    onClick={() => {
                      globalThis.print();
                      void acknowledge();
                    }}
                  >
                    Print / Save as PDF
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={snapshot.entries.length === 0}
                    onClick={() => {
                      downloadFile(
                        `${album.title.replace(/[^a-z0-9]+/gi, "-")}-labels.svg`,
                        allLabelsSvg(album.title, snapshot.entries, snapshot.settings),
                        "image/svg+xml",
                      );
                      void acknowledge();
                    }}
                  >
                    Download all labels (SVG)
                  </button>
                </div>
                <div
                  className={`print-sheet ${snapshot.settings?.orientation ?? album.orientation}`}
                  style={{
                    "--qr-size": `${snapshot.settings.qrSizeMm}mm`,
                  } as CSSProperties}
                >
                  <h2>{album.title}</h2>
                  <div className="print-label-grid">
                    {snapshot.entries.map((e) => (
                      <article className="print-label" key={e.id}>
                        <div
                          className="print-label-art"
                          role="img"
                          aria-label={`QR code for ${e.caption || "video"}`}
                        >
                          <LabelArtwork
                            destination={e.destination}
                            caption={e.caption}
                            mm={snapshot.settings?.qrSizeMm ?? album.qr_size_mm}
                            preset={snapshot.settings?.preset ?? album.qr_preset_id}
                            showCaption={snapshot.settings?.printCaptions ?? album.print_captions}
                          />
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
                <p className="muted">The SVG contains all printable QR labels in this export.</p>
                <p className="muted">
                  The album remains saved and editable. Previously printed codes do not change.
                </p>
              </>
            )}
        </section>
      )}
      {picker && (
        <StudioDialog
          labelledBy="picker-title"
          onClose={() => {
            setPicker(false);
            setReassignEntryId(null);
            setSelectedVideoIds([]);
          }}
        >
          <button
            type="button"
            className="modal-close"
            onClick={() => {
              setPicker(false);
              setReassignEntryId(null);
              setSelectedVideoIds([]);
            }}
            aria-label="Close"
          >
            ×
          </button>
          <h2 id="picker-title">Add videos</h2>
          {busy && <p role="status">Loading…</p>}
          {!connection?.connected
            ? (
              <>
                <p>
                  Connect a YouTube channel to upload videos or choose existing Public and Unlisted
                  videos.
                </p>
                <button type="button" onClick={() => void connect()}>
                  Connect YouTube account
                </button>
              </>
            )
            : (
              <>
                <div className="actions">
                  <Link className="button secondary" to={`/uploads?album=${album.id}`}>
                    Upload videos
                  </Link>
                  <button
                    type="button"
                    disabled={busy || channelRows.length > 0}
                    onClick={() => void openPicker()}
                  >
                    Choose from YouTube
                  </button>
                </div>
                {channelRows.length === 0
                  ? <p>No Public or Unlisted videos found.</p>
                  : (
                    <div className="picker-list">
                      {channelRows.map((v) => (
                        <label className="picker-row" key={v.id}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${v.title}`}
                            checked={selectedVideoIds.includes(v.id)}
                            disabled={busy || !v.processed ||
                              Boolean(
                                reassignEntryId && selectedVideoIds.some((id) => id !== v.id),
                              )}
                            onChange={(event) =>
                              setSelectedVideoIds((selected) =>
                                event.target.checked
                                  ? [...selected, v.id]
                                  : selected.filter((id) => id !== v.id)
                              )}
                          />
                          <div className="picker-video">
                            <strong>{v.title}</strong>
                            <p>
                              {v.visibility} ·{" "}
                              {v.processing ?? (v.processed ? "Ready" : "Processing")}
                            </p>
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                {selectedVideoIds.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void assignSelected()}
                  >
                    {reassignEntryId
                      ? "Replace video"
                      : `Assign ${selectedVideoIds.length} selected`}
                  </button>
                )}
                {channelNext && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => void loadMoreChannelVideos()}
                  >
                    Load more videos
                  </button>
                )}
              </>
            )}
          <button
            type="button"
            className="quiet"
            onClick={() => {
              setPicker(false);
              setReassignEntryId(null);
            }}
          >
            Close
          </button>
        </StudioDialog>
      )}
    </section>
  );
}
function captionLines(caption: string, mm: number, fontSize: number) {
  const charsPerLine = Math.max(10, Math.floor(mm / (fontSize * 0.55)));
  const words = caption.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (word.length > charsPerLine) {
      if (line) lines.push(line);
      line = "";
      for (let i = 0; i < word.length; i += charsPerLine) {
        lines.push(word.slice(i, i + charsPerLine));
      }
    } else if ((line ? line.length + 1 : 0) + word.length > charsPerLine) {
      lines.push(line);
      line = word;
    } else line += `${line ? " " : ""}${word}`;
  }
  if (line) lines.push(line);
  return lines;
}
function LabelArtwork(
  { destination, caption, mm, preset, showCaption }: {
    destination: string;
    caption: string;
    mm: number;
    preset: number;
    showCaption: boolean;
  },
) {
  const qr = QRCode.create(destination, { errorCorrectionLevel: "M" });
  const side = qr.modules.size + 8;
  let path = "";
  for (let y = 0; y < qr.modules.size; y++) {
    for (let x = 0; x < qr.modules.size; x++) {
      if (qr.modules.get(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
  }
  const fontSize = Math.min(2.5, Math.max(1.2, mm * 0.05)), lineHeight = fontSize * 1.2;
  const lines = showCaption ? captionLines(caption, mm, fontSize) : [];
  const height = mm + (showCaption ? Math.max(8, lines.length * lineHeight + fontSize * 1.5) : 0);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={`${mm}mm`}
      height={`${height}mm`}
      viewBox={`0 0 ${mm} ${height}`}
    >
      <rect width={mm} height={height} fill="white" />
      <svg x="0" y="0" width={mm} height={mm} viewBox={`0 0 ${side} ${side}`}>
        <rect width={side} height={side} fill="white" />
        <path d={path} fill={ink[preset - 1] ?? ink[0]} shapeRendering="crispEdges" />
      </svg>
      {lines.map((line, i) => (
        <text
          key={i}
          x={mm / 2}
          y={mm + fontSize + i * lineHeight}
          textAnchor="middle"
          fontFamily="sans-serif"
          fontSize={fontSize}
        >
          {line}
        </text>
      ))}
    </svg>
  );
}
function labelSvg(
  destination: string,
  caption: string,
  mm: number,
  preset: number,
  showCaption = true,
) {
  const qr = QRCode.create(destination, { errorCorrectionLevel: "M" });
  const side = qr.modules.size + 8;
  let path = "";
  for (let y = 0; y < qr.modules.size; y++) {
    for (let x = 0; x < qr.modules.size; x++) {
      if (qr.modules.get(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
  }
  const fontSize = Math.min(2.5, Math.max(1.2, mm * 0.05)), lineHeight = fontSize * 1.2;
  const lines = captionLines(caption, mm, fontSize);
  const captionHeight = showCaption ? Math.max(8, lines.length * lineHeight + fontSize * 1.5) : 0;
  const height = mm + captionHeight;
  const text = showCaption
    ? lines.map((l, i) =>
      `<text x="${mm / 2}" y="${
        mm + fontSize + i * lineHeight
      }" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}">${
        l.replace(
          /[&<>"']/g,
          (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]!),
        )
      }</text>`
    ).join("")
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${mm}mm" height="${height}mm" viewBox="0 0 ${mm} ${height}"><rect width="${mm}" height="${height}" fill="white"/><svg x="0" y="0" width="${mm}" height="${mm}" viewBox="0 0 ${side} ${side}" preserveAspectRatio="none"><rect width="${side}" height="${side}" fill="white"/><path d="${path}" fill="${
    ink[preset - 1] ?? ink[0]
  }" shape-rendering="crispEdges"/></svg>${text}</svg>`;
}
function allLabelsSvg(
  title: string,
  entries: ExportEntry[],
  settings: AlbumSnapshot["settings"],
) {
  const landscape = settings.orientation === "landscape";
  const pageWidth = landscape ? 297 : 210, pageHeight = landscape ? 210 : 297;
  const margin = 10, gap = 4, size = settings.qrSizeMm, top = 20;
  const contentWidth = pageWidth - margin * 2;
  const columns = Math.max(1, Math.floor((contentWidth + gap) / (size + gap)));
  const rows = Array.from({ length: Math.ceil(entries.length / columns) }, (_, index) => {
    const items = entries.slice(index * columns, (index + 1) * columns);
    const height = Math.max(...items.map((entry) => {
      const fontSize = Math.min(2.5, Math.max(1.2, size * 0.05));
      const lines = settings.printCaptions ? captionLines(entry.caption, size, fontSize).length : 0;
      return size +
        (settings.printCaptions ? Math.max(8, lines * fontSize * 1.2 + fontSize * 1.5) : 0);
    }));
    return { items, height };
  });
  const pages: { rows: typeof rows }[] = [{ rows: [] }];
  let used = top;
  for (const row of rows) {
    if (pages.at(-1)!.rows.length && used + row.height > pageHeight - margin) {
      pages.push({ rows: [] });
      used = top;
    }
    pages.at(-1)!.rows.push(row);
    used += row.height + gap;
  }
  const pageGap = 10, documentHeight = pages.length * pageHeight + (pages.length - 1) * pageGap;
  const safeTitle = title.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]!),
  );
  const pageMarkup = pages.map((page, pageIndex) => {
    const pageOffset = pageIndex * (pageHeight + pageGap);
    let y = top;
    const rowMarkup = page.rows.map((row) => {
      const rowWidth = row.items.length * size + (row.items.length - 1) * gap;
      let x = margin + (contentWidth - rowWidth) / 2;
      const labels = row.items.map((entry) => {
        const label = labelSvg(
          entry.destination,
          entry.caption,
          size,
          settings.preset,
          settings.printCaptions,
        );
        const mark = `<g transform="translate(${x} ${y})">${label}</g>`;
        x += size + gap;
        return mark;
      }).join("");
      const markup = labels;
      y += row.height + gap;
      return markup;
    }).join("");
    return `<g transform="translate(0 ${pageOffset})"><rect width="${pageWidth}" height="${pageHeight}" fill="white"/><text x="${margin}" y="14" font-family="sans-serif" font-size="5" fill="#222">${safeTitle}</text>${rowMarkup}</g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pageWidth}mm" height="${documentHeight}mm" viewBox="0 0 ${pageWidth} ${documentHeight}"><title>${safeTitle} QR labels</title>${pageMarkup}</svg>`;
}
