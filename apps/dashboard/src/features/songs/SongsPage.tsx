import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  Check,
  Edit3,
  LoaderCircle,
  Music2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { apiRequest, type ApiResponse } from "../../lib/api";
import BulkSongUploader from "./BulkSongUploader";
import "./SongsPage.css";

type SongStatus =
  | "DRAFT"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "ARCHIVED";

type ArtistOption = {
  id: string;
  name: string;
  slug: string;
};

type MetadataOptions = {
  artists: ArtistOption[];
  genres: { id: string; name: string; slug: string }[];
  moods: { id: string; name: string; slug: string }[];
};

type Song = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  lyrics: string | null;
  romanizedLyrics: string | null;
  coverImageUrl: string | null;
  status: SongStatus;
  source: string;
  durationSeconds: number | null;
  releaseDate: string | null;
  language: string | null;
  isExplicit: boolean;
  publishedAt: string | null;
  createdAt: string;
  artists: {
    role: string;
    position: number;
    artist: ArtistOption;
  }[];
  genres: { id: string; name: string; slug: string }[];
  moods: { id: string; name: string; slug: string }[];
  audioAssets: {
    id: string;
    originalFilename: string;
    fileSizeBytes: string;
    contentType: string;
    status: string;
    isDefault: boolean;
    createdAt: string;
  }[];
};

type UploadResponse = {
  audioAssetId: string;
  objectKey: string;
  uploadUrl: string;
  expiresInSeconds: number;
  requiredHeaders: {
    "Content-Type": string;
    "Content-Length": string;
  };
};

type MetadataChoice = {
  id: string;
  name: string;
  slug: string;
};

type SearchableMultiSelectProps = {
  label: string;
  placeholder: string;
  emptyMessage: string;
  options: MetadataChoice[];
  selectedIds: string[];
  onToggle: (id: string) => void;
};

function SearchableMultiSelect({
  label,
  placeholder,
  emptyMessage,
  options,
  selectedIds,
  onToggle,
}: SearchableMultiSelectProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const selectedOptions = selectedIds
    .map((id) => options.find((option) => option.id === id))
    .filter((option): option is MetadataChoice => Boolean(option));

  const filteredOptions = options.filter((option) =>
    option.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div
      className={`songs-multi-select ${open ? "is-open" : ""}`}
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (
          !(nextTarget instanceof Node) ||
          !event.currentTarget.contains(nextTarget)
        ) {
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="songs-multi-select-trigger"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={selectedOptions.length ? "has-selection" : "placeholder"}>
          {selectedOptions.length
            ? `${selectedOptions.length} ${label.toLowerCase()} selected`
            : `Select ${label.toLowerCase()}...`}
        </span>
        <span className="songs-multi-select-trigger-icon">⌄</span>
      </button>

      {open && (
        <div className="songs-multi-select-dropdown">
          <div className="songs-multi-select-search">
            <Search size={15} />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={placeholder}
              aria-label={`Search ${label.toLowerCase()}`}
            />
            {query && (
              <button
                type="button"
                className="songs-multi-select-clear"
                onClick={() => setQuery("")}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="songs-multi-select-options">
            {filteredOptions.map((option) => {
              const checked = selectedIds.includes(option.id);

              return (
                <button
                  type="button"
                  className={`songs-multi-select-option ${checked ? "selected" : ""}`}
                  key={option.id}
                  onClick={() => onToggle(option.id)}
                >
                  <span className="songs-multi-select-check">
                    {checked ? <Check size={14} /> : null}
                  </span>
                  <span>{option.name}</span>
                </button>
              );
            })}

            {filteredOptions.length === 0 && (
              <div className="songs-multi-select-empty">
                {options.length === 0 ? emptyMessage : "No matching results."}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedOptions.length > 0 && (
        <div className="songs-selected-chips">
          {selectedOptions.map((option) => (
            <span className="songs-selected-chip" key={option.id}>
              <span>{option.name}</span>
              <button
                type="button"
                onClick={() => onToggle(option.id)}
                aria-label={`Remove ${option.name}`}
                title={`Remove ${option.name}`}
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

type SongForm = {
  title: string;
  description: string;
  lyrics: string;
  romanizedLyrics: string;
  durationSeconds: string;
  releaseDate: string;
  language: string;
  isExplicit: boolean;
  artistIds: string[];
  genreIds: string[];
  moodIds: string[];
  audioFile: File | null;
  coverFile: File | null;
  removeCover: boolean;
};

const emptyForm: SongForm = {
  title: "",
  description: "",
  lyrics: "",
  romanizedLyrics: "",
  durationSeconds: "",
  releaseDate: "",
  language: "Nepali",
  isExplicit: false,
  artistIds: [],
  genreIds: [],
  moodIds: [],
  audioFile: null,
  coverFile: null,
  removeCover: false,
};

const statusLabels: Record<SongStatus, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "Pending review",
  APPROVED: "Published",
  REJECTED: "Rejected",
  ARCHIVED: "Archived",
};

function formatDuration(seconds: number | null) {
  if (!seconds) return "—";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatFileSize(bytes: string) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString();
}

async function convertCoverToWebP(file: File): Promise<File> {
  const supportedTypes = ["image/jpeg", "image/png", "image/webp"];

  if (!supportedTypes.includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new Error("The original cover image cannot exceed 10 MB.");
  }

  const bitmap = await createImageBitmap(file);

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1200;

    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the cover image.");

    const side = Math.min(bitmap.width, bitmap.height);
    const sourceX = (bitmap.width - side) / 2;
    const sourceY = (bitmap.height - side) / 2;

    context.drawImage(
      bitmap,
      sourceX,
      sourceY,
      side,
      side,
      0,
      0,
      1200,
      1200,
    );

    for (const quality of [0.82, 0.72, 0.62, 0.52, 0.42]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality),
      );

      if (blob && blob.size <= 2 * 1024 * 1024) {
        const baseName = file.name.replace(/\.[^.]+$/, "") || "song-cover";
        return new File([blob], `${baseName}.webp`, {
          type: "image/webp",
          lastModified: Date.now(),
        });
      }
    }

    throw new Error("Could not compress this image below 2 MB. Choose another image.");
  } finally {
    bitmap.close();
  }
}

function getReadyAsset(song: Song) {
  return song.audioAssets.find(
    (asset) => asset.status === "READY" && asset.isDefault,
  );
}

function toForm(song: Song): SongForm {
  return {
    title: song.title,
    description: song.description ?? "",
    lyrics: song.lyrics ?? "",
    romanizedLyrics: song.romanizedLyrics ?? "",
    durationSeconds: song.durationSeconds
      ? String(song.durationSeconds)
      : "",
    releaseDate: song.releaseDate
      ? new Date(song.releaseDate).toISOString().slice(0, 10)
      : "",
    language: song.language ?? "",
    isExplicit: song.isExplicit,
    artistIds: song.artists
      .sort((a, b) => a.position - b.position)
      .map((credit) => credit.artist.id),
    genreIds: song.genres.map((genre) => genre.id),
    moodIds: song.moods.map((mood) => mood.id),
    audioFile: null,
    coverFile: null,
    removeCover: false,
  };
}

const statusFilters = [
  ["ALL", "ALL"],
  ["DRAFT", "DRAFT"],
  ["APPROVED", "ACTIVE"],
  ["ARCHIVED", "ARCHIVED"],
] as const;

type SongCounts = { total: number; published: number; drafts: number; archived: number };
type SongPagination = { total: number; totalPages: number };

export default function SongsPage() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [metadata, setMetadata] = useState<MetadataOptions>({
    artists: [],
    genres: [],
    moods: [],
  });
  const [loading, setLoading] = useState(true);
  const [metadataLoading, setMetadataLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingSongId, setDeletingSongId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<SongStatus | "ALL">("ALL");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<SongPagination>({ total: 0, totalPages: 0 });
  const [counts, setCounts] = useState<SongCounts>({ total: 0, published: 0, drafts: 0, archived: 0 });
  const [revision, setRevision] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<Song | null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [bulkUploadOpen, setBulkUploadOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [form, setForm] = useState<SongForm>(emptyForm);
  const [pendingCreatedSongId, setPendingCreatedSongId] = useState<string | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [publishingDrafts, setPublishingDrafts] = useState(false);

  function refreshSongs() {
    setRevision((value) => value + 1);
  }

  function applySearch() {
    setPage(1);
    setSearch(searchInput);
  }

  const loadSongs = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "100",
      });

      if (search.trim()) params.set("search", search.trim());
      if (status !== "ALL") params.set("status", status);

      const response = await apiRequest<Song[]>(
        `/api/v1/songs/admin?${params.toString()}`,
        { signal },
      ) as ApiResponse<Song[]> & { pagination?: SongPagination; counts?: SongCounts };
      if (signal.aborted) return;

      const loadedSongs = response.data ?? [];
      const pagination = response.pagination ?? { total: loadedSongs.length, totalPages: 1 };
      const lastPage = Math.max(1, pagination.totalPages);
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setPagination(pagination);
      setCounts(response.counts ?? {
        total: pagination.total,
        published: loadedSongs.filter((song) => song.status === "APPROVED").length,
        drafts: loadedSongs.filter((song) => song.status === "DRAFT").length,
        archived: loadedSongs.filter((song) => song.status === "ARCHIVED").length,
      });
      setSongs(loadedSongs);

      const eligibleDraftIds = new Set(
        loadedSongs
          .filter(
            (song) =>
              song.status === "DRAFT" &&
              song.source === "ADMIN_UPLOAD",
          )
          .map((song) => song.id),
      );

      setSelectedDraftIds((current) =>
        current.filter((id) => eligibleDraftIds.has(id)),
      );
    } catch (err) {
      if (signal.aborted) return;
      setError(
        err instanceof Error ? err.message : "Could not load the song catalogue.",
      );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [page, search, status]);

  const loadMetadata = useCallback(async () => {
    setMetadataLoading(true);

    try {
      const response = await apiRequest<MetadataOptions>(
        "/api/v1/songs/admin/metadata-options",
      );
      setMetadata(response.data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load artist and catalogue options.",
      );
    } finally {
      setMetadataLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadSongs(controller.signal);
    return () => controller.abort();
  }, [loadSongs, revision]);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (!form.coverFile) {
      setCoverPreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(form.coverFile);
    setCoverPreviewUrl(objectUrl);

    return () => URL.revokeObjectURL(objectUrl);
  }, [form.coverFile]);

  const displayedCoverPreview =
    coverPreviewUrl ||
    (!form.removeCover ? editingSong?.coverImageUrl ?? null : null);

  const openCreateForm = () => {
    setEditingSong(null);
    setPendingCreatedSongId(null);
    setForm(emptyForm);
    setError("");
    setNotice("");
    setFormOpen(true);
  };

  const openEditForm = (song: Song) => {
    setEditingSong(song);
    setPendingCreatedSongId(null);
    setForm(toForm(song));
    setError("");
    setNotice("");
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditingSong(null);
    setPendingCreatedSongId(null);
    setForm(emptyForm);
  };

  const updateForm = <K extends keyof SongForm>(
    key: K,
    value: SongForm[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const toggleSelection = (
    key: "artistIds" | "genreIds" | "moodIds",
    id: string,
  ) => {
    setForm((current) => {
      const selected = current[key];
      return {
        ...current,
        [key]: selected.includes(id)
          ? selected.filter((item) => item !== id)
          : [...selected, id],
      };
    });
  };

  const uploadAudio = async (songId: string, file: File) => {
    if (file.type !== "audio/mpeg" && !file.name.toLowerCase().endsWith(".mp3")) {
      throw new Error("Please select an MP3 audio file.");
    }

    if (file.size > 100 * 1024 * 1024) {
      throw new Error("The MP3 file cannot exceed 100 MB.");
    }

    const uploadResponse = await apiRequest<UploadResponse>(
      "/api/v1/songs/admin/audio-upload-urls",
      {
        method: "POST",
        body: JSON.stringify({
          songId,
          originalFilename: file.name,
          contentType: "audio/mpeg",
          fileSizeBytes: file.size,
        }),
      },
    );

    const upload = uploadResponse.data;

    const storageResponse = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": upload.requiredHeaders["Content-Type"],
      },
      body: file,
    });

    if (!storageResponse.ok) {
      throw new Error(
        `Audio storage upload failed (${storageResponse.status}). The song remains a draft.`,
      );
    }

    await apiRequest(
      `/api/v1/songs/admin/audio-assets/${encodeURIComponent(
        upload.audioAssetId,
      )}/confirm`,
      { method: "POST" },
    );
  };
    const uploadCover = async (songId: string, file: File) => {
    const uploadResponse = await apiRequest<{
      objectKey: string;
      uploadUrl: string;
      expiresInSeconds: number;
      requiredHeaders: {
        "Content-Type": string;
        "Content-Length": string;
      };
    }>("/api/v1/songs/admin/cover-upload-urls", {
      method: "POST",
      body: JSON.stringify({
        songId,
        contentType: "image/webp",
        fileSizeBytes: file.size,
      }),
    });

    const upload = uploadResponse.data;

    const storageResponse = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": upload.requiredHeaders["Content-Type"],
      },
      body: file,
    });

    if (!storageResponse.ok) {
      throw new Error(
        `Cover storage upload failed (${storageResponse.status}). The song was saved, but its cover was not updated.`,
      );
    }

    const confirmation = await apiRequest<{
      songId: string;
      coverImageUrl: string;
    }>("/api/v1/songs/admin/cover-confirm", {
      method: "POST",
      body: JSON.stringify({
        songId,
        objectKey: upload.objectKey,
        fileSizeBytes: file.size,
      }),
    });

    return confirmation.data;
  };

  const saveSong = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!form.title.trim()) {
      setError("Enter a song title.");
      return;
    }

    if (form.artistIds.length === 0) {
      setError("Select at least one artist.");
      return;
    }

    if (!editingSong && !pendingCreatedSongId && !form.audioFile) {
      setError("Choose an MP3 file to upload.");
      return;
    }

    if (
      editingSong &&
      editingSong.status === "DRAFT" &&
      !getReadyAsset(editingSong) &&
      !form.audioFile
    ) {
      setError("This draft has no ready audio. Select an MP3 file to continue.");
      return;
    }

    setSaving(true);

    try {
      const artistCredits = form.artistIds.map((artistId, index) => ({
        artistId,
        role: index === 0 ? "PRIMARY" : "FEATURED",
        position: index,
      }));

      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        lyrics: form.lyrics.trim(),
        romanizedLyrics: form.romanizedLyrics.trim() || undefined,
        durationSeconds: form.durationSeconds
          ? Number(form.durationSeconds)
          : undefined,
        releaseDate: form.releaseDate
          ? new Date(`${form.releaseDate}T00:00:00.000Z`).toISOString()
          : undefined,
        language: form.language.trim() || undefined,
        isExplicit: form.isExplicit,
        artistCredits,
        genreIds: form.genreIds,
        moodIds: form.moodIds,
      };

      let songId = editingSong?.id ?? pendingCreatedSongId ?? undefined;

      if (songId) {
        await apiRequest(
          `/api/v1/songs/admin/${encodeURIComponent(songId)}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
      } else {
        const response = await apiRequest<{ id: string }>(
          "/api/v1/songs/admin",
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        );
        songId = response.data.id;
        setPendingCreatedSongId(songId);
      }

      if (form.audioFile && songId) {
        await uploadAudio(songId, form.audioFile);
        setForm((current) => ({ ...current, audioFile: null }));
      }

      if (form.coverFile && songId) {
        await uploadCover(songId, form.coverFile);
        setForm((current) => ({
          ...current,
          coverFile: null,
          removeCover: false,
        }));
      } else if (form.removeCover && editingSong?.coverImageUrl && songId) {
        await apiRequest(
          `/api/v1/songs/admin/${encodeURIComponent(songId)}/cover`,
          { method: "DELETE" },
        );
      }

      const audioWasUploaded = Boolean(form.audioFile);
      const coverWasChanged = Boolean(form.coverFile || form.removeCover);

      setFormOpen(false);
      setEditingSong(null);
      setPendingCreatedSongId(null);
      setForm(emptyForm);
      setNotice(
        audioWasUploaded
          ? "Song saved and audio verified successfully."
          : coverWasChanged
            ? "Song and cover artwork updated successfully."
            : "Song details updated successfully.",
      );
      refreshSongs();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save this song.",
      );
    } finally {
      setSaving(false);
    }
  };

  const publishSelectedDrafts = async () => {
    if (selectedDraftIds.length === 0 || publishingDrafts) return;

    const confirmed = window.confirm(
      `Publish ${selectedDraftIds.length} selected draft song(s)? Each must have verified audio, at least one genre, and at least one mood.`,
    );
    if (!confirmed) return;

    setError("");
    setNotice("");
    setPublishingDrafts(true);

    try {
      const response = await apiRequest<{ publishedCount: number }>(
        "/api/v1/songs/admin/bulk-publish",
        {
          method: "POST",
          body: JSON.stringify({ songIds: selectedDraftIds }),
        },
      );

      setSelectedDraftIds([]);
      setNotice(`${response.data.publishedCount} song(s) published successfully.`);
      refreshSongs();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not publish the selected drafts.",
      );
    } finally {
      setPublishingDrafts(false);
    }
  };

  const changeSongStatus = async (
    song: Song,
    action: "archive" | "restore",
  ) => {
    const confirmed = window.confirm(
      action === "archive"
        ? `Archive "${song.title}"? It will no longer appear in the active catalogue.`
        : `Restore "${song.title}" to the published catalogue?`,
    );

    if (!confirmed) return;

    setError("");
    setNotice("");

    try {
      await apiRequest(
        `/api/v1/songs/admin/${encodeURIComponent(song.id)}/${action}`,
        { method: "PATCH" },
      );
      setNotice(
        action === "archive"
          ? "Song archived successfully."
          : "Song restored successfully.",
      );
      refreshSongs();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Could not ${action} this song.`,
      );
    }
  };

  const permanentlyDeleteSong = async (song: Song) => {
    if (deletingSongId) return;
    deleteDialog.current?.close();
    setError("");
    setNotice("");
    setDeletingSongId(song.id);

    try {
      const response = await apiRequest<{ cleanupFailed?: boolean }>(
        `/api/v1/songs/admin/${encodeURIComponent(song.id)}`,
        { method: "DELETE" },
      );

      if (!response?.success) throw new Error(response?.message || "Could not delete this song.");
      setSongs((current) => current.filter((item) => item.id !== song.id));
      setNotice(response.data?.cleanupFailed
        ? "Song permanently deleted. Some storage objects could not be cleaned up."
        : "Song permanently deleted.");
      refreshSongs();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not permanently delete this song.",
      );
    } finally {
      setDeletingSongId(null);
    }
  };

  return (
    <section className="songs-page">
      {bulkUploadOpen && (
        <BulkSongUploader
          artists={metadata.artists}
          onClose={() => setBulkUploadOpen(false)}
          onComplete={() => {
            setBulkUploadOpen(false);
            refreshSongs();
          }}
        />
      )}

      <div className="songs-summary">
        <article>
          <span>Matching songs</span>
          <strong>{counts.total}</strong>
        </article>
        <article>
          <span>Active</span>
          <strong>{counts.published}</strong>
        </article>
        <article>
          <span>Drafts</span>
          <strong>{counts.drafts}</strong>
        </article>
        <article>
          <span>Archived</span>
          <strong>{counts.archived}</strong>
        </article>
      </div>

      <div className="songs-toolbar">
        <div className="songs-search">
          <Search size={17} />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") applySearch();
            }}
            placeholder="Search songs or artists..."
          />
          <button
            type="button"
            aria-label="Search songs"
            onClick={applySearch}
          >
            Search
          </button>
        </div>

        <div className="songs-filters" role="group" aria-label="Filter by status">
          {statusFilters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => {
                applySearch();
                setStatus(value);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="songs-toolbar-actions">
          <button
            type="button"
            className="songs-refresh"
            onClick={() => {
              refreshSongs();
              void loadMetadata();
            }}
            title="Refresh catalogue"
          >
            <RefreshCw size={16} />
          </button>

          <button
            type="button"
            className="songs-bulk-button"
            onClick={() => setBulkUploadOpen(true)}
            disabled={metadataLoading || metadata.artists.length === 0}
          >
            <Upload size={16} />
            Bulk upload
          </button>

          <button
            type="button"
            className="songs-publish-selected-button"
            onClick={() => void publishSelectedDrafts()}
            disabled={selectedDraftIds.length === 0 || publishingDrafts}
          >
            {publishingDrafts ? (
              <LoaderCircle className="songs-spinner" size={16} />
            ) : (
              <Check size={16} />
            )}
            Publish selected drafts ({selectedDraftIds.length})
          </button>

          <button
            type="button"
            className="songs-add-button"
            onClick={openCreateForm}
            disabled={metadataLoading || metadata.artists.length === 0}
          >
            <Plus size={17} />
            Add song
          </button>
        </div>
      </div>

      {error && !formOpen && (
        <div className="songs-alert error">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      {notice && (
        <div className="songs-alert success">
          <Check size={17} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="songs-table-wrap">
        {loading ? (
          <div className="songs-state">
            <LoaderCircle className="songs-spinner" size={24} />
            <span>Loading music catalogue...</span>
          </div>
        ) : songs.length === 0 ? (
          <div className="songs-state">
            <div className="songs-empty-icon">
              <Music2 size={25} />
            </div>
            <strong>No songs found</strong>
            <span>
              {search || status !== "ALL"
                ? "Try changing your search or status filter."
                : "Add your first song to the VerseServer catalogue."}
            </span>
          </div>
        ) : (
          <table className="songs-table">
            <thead>
              <tr>
                <th aria-label="Select draft songs">Select</th>
                <th>Song</th>
                <th>Artist</th>
                <th>Duration</th>
                <th>Audio</th>
                <th>Status</th>
                <th>Added</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {songs.map((song) => {
                const readyAsset = getReadyAsset(song);

                return (
                  <tr key={song.id}>
                    <td>
                      {song.status === "DRAFT" && song.source === "ADMIN_UPLOAD" ? (
                        <input
                          className="songs-draft-checkbox"
                          type="checkbox"
                          aria-label={`Select ${song.title} for publishing`}
                          checked={selectedDraftIds.includes(song.id)}
                          onChange={(event) => {
                            setSelectedDraftIds((current) =>
                              event.target.checked
                                ? [...current, song.id]
                                : current.filter((id) => id !== song.id),
                            );
                          }}
                        />
                      ) : (
                        <span aria-hidden="true">—</span>
                      )}
                    </td>
                    <td>
                      <div className="song-title-cell">
                        {song.coverImageUrl ? (
                          <img
                            className="song-cover-image"
                            src={song.coverImageUrl}
                            alt=""
                          />
                        ) : (
                          <div className="song-cover-placeholder">
                            <Music2 size={17} />
                          </div>
                        )}
                        <div>
                          <strong>{song.title}</strong>
                          <span>{song.language || "Language not set"}</span>
                        </div>
                        {song.isExplicit && (
                          <span className="song-explicit">E</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="song-artist-cell">
                        {song.artists.map((credit) => credit.artist.name).join(", ") ||
                          "—"}
                      </div>
                    </td>
                    <td>{formatDuration(song.durationSeconds)}</td>
                                        <td>
                      {readyAsset ? (
                        <span className="song-audio-ready">
                          <Check size={14} /> {formatFileSize(readyAsset.fileSizeBytes)}
                        </span>
                      ) : (
                        <span className="song-audio-missing">No ready audio</span>
                      )}
                    </td>
                    <td>
                      <span className={`song-status ${song.status.toLowerCase()}`}>
                        {statusLabels[song.status]}
                      </span>
                    </td>
                    <td>{formatDate(song.createdAt)}</td>
                    <td>
                      <div className="song-row-actions">
                        <button
                          type="button"
                          title="Edit song"
                          aria-label={`Edit ${song.title}`}
                          onClick={() => openEditForm(song)}
                        >
                          <Edit3 size={16} />
                        </button>
                        {song.status === "ARCHIVED" ? (
                          <button
                            type="button"
                            title="Restore song"
                            aria-label={`Restore ${song.title}`}
                            onClick={() => void changeSongStatus(song, "restore")}
                          >
                            <RefreshCw size={16} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            title="Archive song"
                            aria-label={`Archive ${song.title}`}
                            disabled={song.source !== "ADMIN_UPLOAD"}
                            onClick={() => void changeSongStatus(song, "archive")}
                          >
                            <Archive size={16} />
                          </button>
                        )}

                        <button
                          type="button"
                          className="song-delete-action"
                          title="Permanently delete song"
                          aria-label={`Permanently delete ${song.title}`}
                          disabled={deletingSongId !== null}
                          onClick={() => {
                            setDeleteTarget(song);
                            deleteDialog.current?.showModal();
                          }}
                        >
                          {deletingSongId === song.id ? (
                            <LoaderCircle className="songs-spinner" size={16} />
                          ) : (
                            <Trash2 size={16} />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="songs-table-footer">
        <span>
          Showing {songs.length} of {pagination.total} songs
        </span>
        {pagination.totalPages > 1 && (
          <div className="songs-filters">
            <button disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            Page {page} of {pagination.totalPages}
            <button disabled={loading || page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
        <span>
          <ShieldCheck size={14} /> Connected to VerseServer API
        </span>
      </div>

      <dialog
        ref={deleteDialog}
        className="songs-modal song-delete-dialog"
        aria-labelledby="song-delete-title"
        onClose={() => setDeleteTarget(null)}
      >
        <div className="songs-modal-header">
          <div>
            <h3 id="song-delete-title">Delete Song Permanently?</h3>
            <p>Are you sure you want to permanently delete "{deleteTarget?.title}"? This action cannot be undone.</p>
          </div>
        </div>
        <div className="songs-form-footer">
          <button className="songs-cancel-button" onClick={() => deleteDialog.current?.close()}>
            Cancel
          </button>
          <button
            className="songs-submit-button"
            onClick={() => deleteTarget && void permanentlyDeleteSong(deleteTarget)}
          >
            Delete Permanently
          </button>
        </div>
      </dialog>

      {formOpen && (
        <div className="songs-modal-backdrop" role="presentation">
          <section
            className="songs-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="songs-form-title"
          >
            <div className="songs-modal-header">
              <div>
                <span className="songs-modal-eyebrow">
                  VERSESERVER / CATALOGUE
                </span>
                <h3 id="songs-form-title">
                  {editingSong ? "Edit song" : "Add a new song"}
                </h3>
                <p>
                  {editingSong
                    ? "Update the song's catalogue information."
                    : "Create a catalogue entry and upload its MP3 audio."}
                </p>
              </div>
              <button
                type="button"
                className="songs-modal-close"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close form"
              >
                <X size={19} />
              </button>
            </div>

            {error && (
              <div className="songs-alert error songs-form-alert">
                {error}
              </div>
            )}

            <form className="songs-form" onSubmit={saveSong}>
              <div className="songs-form-grid">
                <label className="songs-field songs-field-full">
                  <span>Song title *</span>
                  <input
                    value={form.title}
                    onChange={(event) => updateForm("title", event.target.value)}
                    maxLength={160}
                    required
                    placeholder="Enter song title"
                  />
                </label>

                <label className="songs-field">
                  <span>Language</span>
                  <input
                    value={form.language}
                    onChange={(event) => updateForm("language", event.target.value)}
                    maxLength={35}
                    placeholder="e.g. Nepali"
                  />
                </label>

                <label className="songs-field">
                  <span>Duration (seconds)</span>
                  <input
                    type="number"
                    min="1"
                    max="86400"
                    value={form.durationSeconds}
                    onChange={(event) =>
                      updateForm("durationSeconds", event.target.value)
                    }
                    placeholder="e.g. 215"
                  />
                </label>

                <label className="songs-field">
                  <span>Release date</span>
                  <input
                    type="date"
                    value={form.releaseDate}
                    onChange={(event) =>
                      updateForm("releaseDate", event.target.value)
                    }
                  />
                </label>

                <label className="songs-field songs-field-full">
                  <span>Original lyrics *</span>
                  <textarea
                    value={form.lyrics}
                    onChange={(event) => updateForm("lyrics", event.target.value)}
                    maxLength={20000}
                    rows={8}
                    required
                    placeholder="Enter the original lyrics. Use Devanagari for Nepali and Hindi songs."
                  />
                  <small>These are the source lyrics VerseAI matches against the audio. For English songs, enter the English lyrics here.</small>
                </label>

                <label className="songs-field songs-field-full">
                  <span>Romanized lyrics (optional)</span>
                  <textarea
                    value={form.romanizedLyrics}
                    onChange={(event) =>
                      updateForm("romanizedLyrics", event.target.value)
                    }
                    maxLength={30000}
                    rows={8}
                    placeholder="Optional: enter Romanized lyrics, or leave blank for VerseAI to generate them..."
                  />
                  <small>Optional. VerseAI automatically generates Romanized display lyrics when this field is left blank.</small>
                </label>

                <label className="songs-field songs-field-full">
                  <span>Description</span>
                  <textarea
                    value={form.description}
                    onChange={(event) =>
                      updateForm("description", event.target.value)
                    }
                    maxLength={3000}
                    rows={3}
                    placeholder="Optional song description"
                  />
                </label>

                <div className="songs-field songs-field-full">
                  <span>Cover artwork</span>
                  <div className="songs-cover-editor">
                    <div className="songs-cover-preview">
                      {displayedCoverPreview ? (
                        <img src={displayedCoverPreview} alt="Song cover preview" />
                      ) : (
                        <Music2 size={34} />
                      )}
                    </div>
                    <div className="songs-cover-controls">
                      <label className="songs-cover-upload">
                        <Upload size={15} />
                        <strong>
                          {form.coverFile
                            ? form.coverFile.name
                            : displayedCoverPreview
                              ? "Replace artwork"
                              : "Choose artwork"}
                        </strong>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={saving}
                          onChange={async (event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (!file) return;

                            try {
                              const converted = await convertCoverToWebP(file);
                              setForm((current) => ({
                                ...current,
                                coverFile: converted,
                                removeCover: false,
                              }));
                              setError("");
                            } catch (err) {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Could not process this cover image.",
                              );
                            }
                          }}
                        />
                      </label>
                      <small>
                        Optional · JPEG, PNG, or WebP · Original up to 10 MB.
                        Automatically cropped to a square and converted to WebP
                        (1200 × 1200, up to 2 MB).
                      </small>
                      {(displayedCoverPreview || form.coverFile) && (
                        <button
                          type="button"
                          className="songs-cover-remove"
                          disabled={saving}
                          onClick={() =>
                            setForm((current) => ({
                              ...current,
                              coverFile: null,
                              removeCover: Boolean(editingSong?.coverImageUrl),
                            }))
                          }
                        >
                          Remove artwork
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="songs-field songs-field-full">
                  <span>Artists * (first selected artist is primary)</span>
                  <SearchableMultiSelect
                    label="Artists"
                    placeholder="Search existing artists..."
                    emptyMessage="No active artists available. Add an artist first."
                    options={metadata.artists}
                    selectedIds={form.artistIds}
                    onToggle={(id) => toggleSelection("artistIds", id)}
                  />
                </div>

                <div className="songs-field songs-field-full">
                  <span>Genres</span>
                  <SearchableMultiSelect
                    label="Genres"
                    placeholder="Search existing genres..."
                    emptyMessage="No genres have been created yet."
                    options={metadata.genres}
                    selectedIds={form.genreIds}
                    onToggle={(id) => toggleSelection("genreIds", id)}
                  />
                </div>

                <div className="songs-field songs-field-full">
                  <span>Moods</span>
                  <SearchableMultiSelect
                    label="Moods"
                    placeholder="Search existing moods..."
                    emptyMessage="No moods have been created yet."
                    options={metadata.moods}
                    selectedIds={form.moodIds}
                    onToggle={(id) => toggleSelection("moodIds", id)}
                  />
                </div>

                <label className="songs-explicit-option songs-field-full">
                  <input
                    type="checkbox"
                    checked={form.isExplicit}
                    onChange={(event) =>
                      updateForm("isExplicit", event.target.checked)
                    }
                  />
                  <span>Mark this song as explicit</span>
                </label>

                {(!editingSong || editingSong.status === "DRAFT") && (
                  <label className="songs-field songs-field-full songs-file-field">
                    <span>
                      MP3 audio {!editingSong || !getReadyAsset(editingSong) ? "*" : "(optional)"}
                    </span>
                    <div className="songs-file-drop">
                      <Upload size={21} />
                      <strong>
                        {form.audioFile
                          ? form.audioFile.name
                          : "Choose an MP3 file"}
                      </strong>
                      <small>MP3 only · Maximum file size 100 MB</small>
                      <input
                        type="file"
                        accept=".mp3,audio/mpeg"
                        required={
                          !editingSong ||
                          (editingSong.status === "DRAFT" &&
                            !getReadyAsset(editingSong))
                        }
                        onChange={(event) =>
                          updateForm(
                            "audioFile",
                            event.target.files?.[0] ?? null,
                          )
                        }
                      />
                    </div>
                  </label>
                )}
              </div>

              <div className="songs-form-footer">
                <button
                  type="button"
                  className="songs-cancel-button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="songs-submit-button"
                  disabled={saving || metadataLoading}
                >
                  {saving ? (
                    <>
                      <LoaderCircle className="songs-spinner" size={17} />
                      Saving...
                    </>
                  ) : (
                    <>
                      {editingSong ? <Check size={17} /> : <Upload size={17} />}
                      {editingSong ? "Save changes" : "Create and upload"}
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}