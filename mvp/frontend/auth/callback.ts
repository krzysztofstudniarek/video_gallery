import { parseCallback } from "./routing-policy";

// Run before creating the Auth client, loading the router, or making any API request.
const url = new URL(location.href);
export const callback = parseCallback(url, import.meta.env.BASE_URL);
export const authCode = callback.flow === "auth" ? callback.code : null;
export const authDenied = callback.flow === "auth" && (callback.denied || callback.invalid);
if (url.search || url.hash) {
  const album = url.searchParams.getAll("album");
  const safeAlbum = !callback.flow && !url.hash &&
    /\/uploads(?:\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})?$/i.test(url.pathname) &&
    album.length === 1 &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(album[0]) &&
    [...url.searchParams.keys()].every((key) => key === "album");
  const path = callback.tools ? `${import.meta.env.BASE_URL}tools` : location.pathname;
  history.replaceState(
    null,
    "",
    safeAlbum ? `${path}?album=${encodeURIComponent(album[0])}` : path,
  );
}
