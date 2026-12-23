import { useEffect, useState, type FormEvent } from "react";
import { Check, ChevronRight, Film, RefreshCw, Search, Send, X } from "lucide-react";
import { apiRequest, type ApiResponse } from "../../lib/api";
import { VideoDialog, VideoPages, VideoSkeleton, VideoStudio, VideoThumbnail } from "./VideoStudio";
import { artist, dateTime, duration, sourceTitle, useVideoLocation, type Attempt, type Source, type Video } from "./video";

type Review = Source & { id: string; song: Video["song"]; aiJobs: Attempt[]; flow: Video };
type Results = ApiResponse<Review[]> & {
  categories: string[];
  counts: { pending: number; approved: number };
  pagination: { total: number; totalPages: number };
};
type Action = "APPROVE" | "REJECT" | "PUBLISH";

function ReviewRow({ request, open }: { request: Review; open: () => void }) {
  const job = request.aiJobs[0];
  const video = { ...request.flow, song: request.song, flowRequest: request };
  const [seconds, setSeconds] = useState(job.videoDurationSeconds || video.videoDurationSeconds);
  return <button className="vr-row" onClick={open}>
    <VideoThumbnail video={video} onDuration={setSeconds} />
    <span className="vr-name"><strong>{sourceTitle(video)}</strong><small>{artist(video)}</small></span>
    <span className="vr-category">{video.category.replaceAll("_", " ")}</span>
    <span className="vr-duration">{duration(seconds)}</span>
    <span className="vr-date">{dateTime(job.completedAt)}</span>
    <span className={job.reviewAccepted ? "vr-pill approved" : "vr-pill"}>
      {job.reviewAccepted ? "Approved" : "Pending"}
    </span>
    <ChevronRight size={17} />
  </button>;
}

function ReviewActions({ request, video, seconds, busy, setBusy, complete }: {
  request: Review; video: Video; seconds: number | null;
  busy: boolean; setBusy: (value: boolean) => void; complete: (message: string) => void;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [title, setTitle] = useState(sourceTitle(video) || "");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const job = request.aiJobs[0];
  const publishing = action === "PUBLISH";
  const rejecting = action === "REJECT";

  function open(value: Action) {
    setError("");
    setAction(value);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!action || busy || (publishing && !title.trim()) || (rejecting && !reason.trim())) return;
    setBusy(true);
    setError("");
    try {
      const body = publishing
        ? { jobId: job.id, title: title.trim(), description: description.trim() || null }
        : { jobId: job.id, action, ...(rejecting && { reason: reason.trim() }) };
      const response = await apiRequest(
        `/api/v1/flow-requests/${encodeURIComponent(request.id)}/${publishing ? "publish" : "review-decision"}`,
        { method: "PATCH", body: JSON.stringify(body) },
      );
      if (!response?.success) throw new Error(response?.message || "Decision could not be saved.");
      complete(response.message || "Decision saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save this decision.");
    } finally {
      setBusy(false);
    }
  }

  const heading = publishing ? "Publish video" : rejecting ? "Reject video" : "Accept video";
  return <>
    <div className="vr-actions">
      {job.reviewAccepted ? <button className="vr-btn primary" onClick={() => open("PUBLISH")}>
        <Send size={16} />Publish</button> : <>
        <button className="vr-btn danger" onClick={() => open("REJECT")}><X size={16} />Reject</button>
        <button className="vr-btn primary" onClick={() => open("APPROVE")}><Check size={16} />Accept</button>
      </>}
    </div>
    {action && <VideoDialog small title={heading} close={() => setAction(null)} busy={busy}>
      <form className="vr-form" onSubmit={submit}>
        <div className="vr-summary">
          <VideoThumbnail video={video} />
          <div><strong>{publishing ? title.trim() || "Enter a title" : sourceTitle(video)}</strong>
            {publishing && description.trim() && <p>{description.trim()}</p>}
            {publishing && <span>Source song · {sourceTitle(video)}</span>}
            <span>{artist(video)} · {video.category.replaceAll("_", " ")} · {duration(seconds)}</span>
          </div>
        </div>
        {publishing ? <>
          <label>Video Title
            <input required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} />
          </label>
          <label>Description (optional)
            <textarea rows={4} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          <p>This title and description will appear in Published Flows.</p>
        </> : rejecting ? <>
          <label>Rejection reason
            <textarea required maxLength={2000} rows={5} value={reason} onChange={e => setReason(e.target.value)} />
          </label>
          <p>This version will be retained and a new production attempt will start.</p>
        </> : <p>Accept this version for publication? It will remain private until you publish it.</p>}
        {error && <div role="alert">{error}</div>}
        <div className="vr-actions">
          <button type="button" className="vr-btn" disabled={busy} onClick={() => setAction(null)}>Cancel</button>
          <button type="submit" className={rejecting ? "vr-btn danger" : "vr-btn primary"}
            disabled={busy || (publishing && !title.trim()) || (rejecting && !reason.trim())}>
            {busy ? "Saving…" : publishing ? "Confirm publication" : rejecting ? "Send for revision" : "Confirm acceptance"}
          </button>
        </div>
      </form>
    </VideoDialog>}
  </>;
}

export default function ReadyForReviewPage() {
  const { page, params, selected, navigate, close } = useVideoLocation();
  const category = params.get("category") || "";
  const stage = params.get("stage") === "approved" ? "approved" : "pending";
  const sort = params.get("sort") === "oldest" ? "oldest" : "newest";
  const search = params.get("search") || "";
  const [results, setResults] = useState<Results>();
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const query = new URLSearchParams({ page: String(page), limit: "15", stage, sort, search });
  if (category) query.set("category", category);
  const path = "/api/v1/flow-requests/ready-for-review?" + query;

  const key = path + ":" + revision;
  const loading = loadedKey !== key;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const response = await apiRequest<Review[]>(path, { signal }) as Results;
        if (!response?.success || !response.counts || !response.pagination ||
            !Array.isArray(response.categories) || !Array.isArray(response.data) ||
            response.data.some(row => !row?.flow?.id || !row.aiJobs?.[0]?.id)) {
          throw new Error("Review data is incomplete. Refresh after the API is updated.");
        }
        if (!signal.aborted) {
          setResults(response);
          setError("");
        }
      } catch (err) {
        if (!signal.aborted) {
          setResults(undefined);
          setError(err instanceof Error ? err.message : "Could not load videos.");
        }
      } finally {
        if (!signal.aborted) setLoadedKey(key);
      }
    }
    const timer = window.setTimeout(load, search ? 220 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [path, key, search]);

  const rows = results?.data || [];
  const request = rows.find(row => row.aiJobs[0].id === selected);
  const change = (filter: Record<string, string | null>) => {
    setNotice("");
    navigate({ ...filter, page: 1, video: null });
  };
  return <section className="vr-page">
    <div className="vr-bar">
      <div className="vr-tabs">
        {(["pending", "approved"] as const).map(value =>
          <button key={value} aria-pressed={stage === value} onClick={() => change({ stage: value })}>
            {value === "pending" ? "Pending review" : "Approved"} <span>{results?.counts[value] ?? "–"}</span>
          </button>)}
      </div>
      <button className="vr-btn" disabled={loading} onClick={() => refresh(n => n + 1)}>
        <RefreshCw size={15} />Refresh
      </button>
    </div>
    <div className="vr-bar">
      <div className="vr-filters" role="group" aria-label="Category">
        {["", ...(results?.categories || [])].map(value =>
          <button className="vr-btn" key={value} aria-pressed={value === category}
            onClick={() => change({ category: value })}>{value.replaceAll("_", " ") || "ALL"}</button>)}
      </div>
      <label className="vr-search"><Search size={16} />
        <input aria-label="Search songs or artists" maxLength={160} placeholder="Search songs or artists…"
          value={search} onChange={e => navigate({ search: e.target.value, page: 1 }, true)} />
      </label>
      <select className="vr-btn" aria-label="Sort by completion date" value={sort}
        onChange={e => change({ sort: e.target.value })}>
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
      </select>
    </div>
    {notice && <div className="vr-notice" role="status">{notice}
      <button title="Dismiss" aria-label="Dismiss" onClick={() => setNotice("")}><X size={16} /></button></div>}
    {loading ? <VideoSkeleton /> : error ? <div role="alert" className="vr-state">
      {error}<button className="vr-btn" onClick={() => refresh(n => n + 1)}>Try again</button>
    </div> : <>
      {rows.length ? <div className="vr-list">
        <div className="vr-row vr-head" aria-hidden="true">
          <span /><span>Song / Artist</span><span>Category</span><span>Length</span>
          <span>Completed</span><span>Status</span><span />
        </div>
        {rows.map(row => <ReviewRow key={row.aiJobs[0].id + row.flow.playbackUrl}
          request={row} open={() => navigate({ video: row.aiJobs[0].id })} />)}
      </div> : <div className="vr-state"><Film size={26} />
        <strong>{search || category ? "No matching videos" : stage === "pending"
          ? "No videos awaiting review" : "No approved videos awaiting publication"}</strong>
        {page > 1 ? <button className="vr-btn" onClick={() => navigate({ page: 1 })}>First page</button>
          : search || category ? "Try a different artist, song or category." : "Refresh to check for new videos."}
      </div>}
      {results && <VideoPages page={page} pages={results.pagination.totalPages} total={results.pagination.total}
        change={value => navigate({ page: value })} />}
      {request && <VideoStudio key={selected} jobId={request.aiJobs[0].id}
        video={{ ...request.flow, song: request.song, flowRequest: request }}
        status={stage === "pending" ? "Pending review" : "Approved"} busy={busy} close={close}
        actions={(video, seconds) => <ReviewActions request={request} video={video}
          seconds={seconds} busy={busy} setBusy={setBusy}
          complete={message => {
            setNotice(message);
            navigate({ video: null, page: rows.length === 1 ? Math.max(1, page - 1) : page }, true);
            refresh(n => n + 1);
          }} />} />}
      {selected && !request && <div className="vr-notice">This version is no longer in the list.
        <button className="vr-btn" onClick={close}>Dismiss</button></div>}
    </>}
  </section>;
}
