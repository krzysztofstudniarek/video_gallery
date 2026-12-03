import { createBrowserRouter, Link, Navigate } from "react-router";
import { UploadsPage } from "../routes/uploads/UploadsPage";
import { App } from "./App";
import { AccountPage } from "../routes/account/AccountPage";
import { NotFoundPage } from "../routes/NotFoundPage";
import { AlbumPage, AlbumsPage } from "../routes/studio/StudioPages";

export const router = createBrowserRouter([{
  element: <App />,
  children: [
    { index: true, element: <AlbumsPage />, handle: { title: "Albums" } },
    { path: "albums", element: <AlbumsPage />, handle: { title: "Albums" } },
    { path: "albums/:albumId", element: <AlbumPage />, handle: { title: "Album details" } },
    { path: "albums/:albumId/:step", element: <AlbumPage />, handle: { title: "Prepare album" } },
    {
      path: "videos",
      caseSensitive: true,
      element: <Navigate to="/albums" replace />,
      handle: { title: "Your videos" },
    },
    {
      path: "uploads/:jobId?",
      caseSensitive: true,
      element: <UploadsPage />,
      handle: { title: "Upload to YouTube" },
    },
    {
      path: "workflows/:workflowId/print",
      caseSensitive: true,
      element: <Navigate to="/albums" replace />,
      handle: { title: "Download and print" },
    },
    {
      path: "account",
      caseSensitive: true,
      element: <AccountPage />,
      handle: { title: "Account" },
    },
    {
      path: "print-guide",
      element: (
        <main className="page">
          <Link to="/albums">← Albums</Link>
          <h1>Print guide</h1>
          <h2>Print at 100% scale</h2>
          <p>
            Choose the QR code size in Design labels. Use Actual size or 100% in your print dialog
            to preserve its physical dimensions. Check that the code scans before placing labels in
            an album.
          </p>
          <h2>Video access</h2>
          <p>
            Public videos are available to everyone. Unlisted videos can be watched by anyone with
            the link or printed code, and can be shared. Private videos are not available for
            printing.
          </p>
          <h2>Saved albums</h2>
          <p>
            Your albums remain saved and editable after export. A code already printed or downloaded
            stays linked to its original video destination.
          </p>
          <Link to="/albums">Return to albums</Link>
        </main>
      ),
      handle: { title: "Print guide" },
    },
    {
      path: "tools",
      caseSensitive: true,
      element: <Navigate to="/albums" replace />,
      handle: { title: "Validation tools" },
    },
    { id: "not-found", path: "*", element: <NotFoundPage />, handle: { title: "Page not found" } },
  ],
}], { basename: import.meta.env.BASE_URL });
