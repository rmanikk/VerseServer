import { useSyncExternalStore } from "react";

export type Attempt = {
  id: string;
  attempt: number;
  status: string;
  completedAt: string | null;
  verseAiJobId: string | null;
  videoDurationSeconds: number | null;
  reviewAccepted: boolean | null;
  reviewReason: string | null;
  reviewedAt: string | null;
  reviewedByAdmin: { name: string } | null;
};

export type Source = {
  requestedTitle: string;
  requestedArtist: string | null;
  message?: string | null;
  youtubeUrl?: string | null;
  aiJobs?: Attempt[];
};

export type Video = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  status: string;
  playbackUrl: string | null;
  videoDurationSeconds: number | null;
  videoFileSizeBytes: string | null;
  song?: { title: string; artists: { artist: { name: string } }[] } | null;
  flowRequest?: Source | null;
};

export function artist(video: Video) {
  return video.song?.artists.map(({ artist }) => artist.name).join(", ")
    || video.flowRequest?.requestedArtist || "Artist unavailable";
}

export function sourceTitle(video: Video) {
  return video.song?.title || video.flowRequest?.requestedTitle;
}

export function duration(value?: number | null) {
  if (!value || !Number.isFinite(value)) return "—";
  const seconds = Math.round(value);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function dateTime(value?: string | null) {
  return value ? new Date(value).toLocaleString(undefined, {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }) : "Not recorded";
}

function subscribe(sync: () => void) {
  window.addEventListener("hashchange", sync);
  return () => window.removeEventListener("hashchange", sync);
}

// Keep the current list and the open version together in browser history.
export function useVideoLocation() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [base, query] = hash.split("?");
  const params = new URLSearchParams(query);
  const page = Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1);
  const selected = params.get("video");
  function navigate(changes: Record<string, string | number | null>, replace = false) {
    if (window.location.hash !== hash) return;
    const next = new URLSearchParams(query);
    for (const [key, value] of Object.entries(changes)) {
      if (!value || (key === "page" && value === 1)) next.delete(key);
      else next.set(key, String(value));
    }
    const url = base + (next.size ? "?" + next : "");
    if (url === hash) return;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState({ videoOverlay: !!changes.video }, "", url);
    // The History API does not fire hashchange for pushState or replaceState.
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  function close() {
    if (window.history.state?.videoOverlay) window.history.back();
    else navigate({ video: null }, true);
  }
  return { params, selected, page, navigate, close };
}
