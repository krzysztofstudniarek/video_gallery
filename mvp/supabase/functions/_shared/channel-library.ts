import { durationSeconds } from "./upload-policy.ts";
import { ActionError } from "./youtube/errors.ts";
import { googleJson } from "./youtube/google.ts";

const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
export type ChannelVideo = {
  id: string;
  title: string;
  processed: boolean;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  visibility: "public" | "unlisted" | "private";
  processing: "succeeded" | "processing" | "failed";
};

export function validVideoId(value: unknown): value is string {
  return typeof value === "string" && value.length === 11 && videoIdPattern.test(value);
}

// Request only the selected channel's uploads, then confirm visibility/ownership using videos.list.
// Playlist item privacy and titles alone are never evidence of eligibility.
export class ChannelLibrary {
  constructor(private token: string, private channelId: string, private send: typeof fetch) {}

  private get(resource: string, values: Record<string, string>) {
    const url = new URL(`https://www.googleapis.com/youtube/v3/${resource}`);
    url.search = new URLSearchParams(values).toString();
    return googleJson(this.send, url.href, { headers: { Authorization: `Bearer ${this.token}` } });
  }

  private async ownedUploadsPlaylistId() {
    const result = await this.get("channels", {
      part: "contentDetails",
      mine: "true",
      fields: "items(id,contentDetails/relatedPlaylists/uploads)",
    });
    const channel = result.items?.[0];
    if (result.items?.length !== 1 || channel?.id !== this.channelId) {
      throw new ActionError("channel_changed", 409);
    }
    // YouTube maintains this automatic index of channel uploads. It is not a user-created
    // playlist or an app album; discovery never creates or modifies YouTube playlists.
    const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
    if (
      typeof uploadsPlaylistId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uploadsPlaylistId)
    ) {
      throw new ActionError("channel_library_unavailable", 502);
    }
    return uploadsPlaylistId;
  }

  async inspect(ids: string[]): Promise<ChannelVideo[]> {
    if (ids.length > 50 || !ids.every(validVideoId)) {
      throw new ActionError("invalid_selection", 400);
    }
    if (!ids.length) return [];
    const fields = [
      "id",
      "snippet(channelId,title,thumbnails/default/url)",
      "contentDetails/duration",
      "status(privacyStatus,uploadStatus)",
      "processingDetails/processingStatus",
    ].join(",");
    const result = await this.get("videos", {
      part: "snippet,status,processingDetails,contentDetails",
      id: ids.join(","),
      fields: `items(${fields})`,
    });
    if (!Array.isArray(result.items)) throw new ActionError("channel_library_unavailable", 502);
    const rows = new Map<string, ChannelVideo>();
    for (const item of result.items) {
      if (
        !validVideoId(item.id) || !ids.includes(item.id) ||
        item.snippet?.channelId !== this.channelId ||
        !["public", "unlisted", "private"].includes(item.status?.privacyStatus)
      ) continue;
      if (typeof item.snippet.title !== "string" || item.snippet.title.length > 200) continue;
      rows.set(item.id, {
        id: item.id,
        title: item.snippet.title,
        thumbnailUrl: typeof item.snippet.thumbnails?.default?.url === "string" &&
            new RegExp(`^https://i\\.ytimg\\.com/vi/${item.id}/[A-Za-z0-9_.-]+$`).test(
              item.snippet.thumbnails.default.url,
            )
          ? item.snippet.thumbnails.default.url
          : null,
        durationSeconds: durationSeconds(item.contentDetails?.duration),
        visibility: item.status.privacyStatus,
        processing: item.status.uploadStatus === "processed" &&
            item.processingDetails?.processingStatus === "succeeded"
          ? "succeeded"
          : ["failed", "rejected", "deleted"].includes(item.status.uploadStatus) ||
              ["failed", "terminated"].includes(item.processingDetails?.processingStatus)
          ? "failed"
          : "processing",
        processed: item.status.uploadStatus === "processed" &&
          item.processingDetails?.processingStatus === "succeeded",
      });
    }
    return ids.flatMap((id) => rows.has(id) ? [rows.get(id)!] : []);
  }

  async videos(ids: string[]): Promise<ChannelVideo[]> {
    return (await this.inspect(ids)).filter((item) =>
      ["public", "unlisted"].includes(item.visibility) && item.processing !== "failed"
    );
  }

  async page(pageToken?: string) {
    const uploadsPlaylistId = await this.ownedUploadsPlaylistId();
    const result = await this.get("playlistItems", {
      part: "contentDetails",
      playlistId: uploadsPlaylistId,
      maxResults: "50",
      fields: "nextPageToken,items/contentDetails/videoId",
      ...(pageToken ? { pageToken } : {}),
    });
    if (!Array.isArray(result.items)) throw new ActionError("channel_library_unavailable", 502);
    const ids = [
      ...new Set<string>(
        result.items.map((row: { contentDetails?: { videoId?: unknown } }) =>
          row.contentDetails?.videoId
        ).filter(validVideoId),
      ),
    ];
    if (ids.length > 50) throw new ActionError("channel_library_unavailable", 502);
    const next = result.nextPageToken;
    if (next !== undefined && (typeof next !== "string" || next.length > 512)) {
      throw new ActionError("channel_library_unavailable", 502);
    }
    return { items: await this.videos(ids), nextPageToken: next || null };
  }

  async verify(ids: string[]) {
    await this.ownedUploadsPlaylistId();
    const items = await this.videos(ids);
    if (items.length !== ids.length || items.some((item) => !item.processed)) {
      throw new ActionError("channel_selection_changed", 409);
    }
    // MVP eligibility uses trusted API metadata; no playback worker is required.
    return { items };
  }
}
