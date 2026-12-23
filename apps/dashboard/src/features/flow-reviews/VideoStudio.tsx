import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Download, Film, LoaderCircle, RefreshCw, X } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { artist, dateTime, duration, sourceTitle, type Video } from "./video";
import "./ReadyForReviewPage.css";

export function VideoThumbnail({ video, onDuration }: {
  video: Video;
  onDuration?: (seconds: number) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="vr-thumb" aria-hidden="true">
      <Film size={15} />
      {video.playbackUrl && !failed && (
        <video muted playsInline preload="metadata" tabIndex={-1}
          src={video.playbackUrl + "#t=0.1"}
          onLoadedMetadata={event => onDuration?.(event.currentTarget.duration)}
          onError={() => setFailed(true)} />
      )}
    </span>
  );
}

export function VideoSkeleton() {
  return <div className="vr-list vr-skeleton" role="status" aria-label="Loading videos">
    {Array.from({ length: 5 }, (_, i) => <div key={i}><span /><span /><span /></div>)}
  </div>;
}

export function VideoPages({ page, total, pages, change, noun = "video" }: {
  noun?: string; page: number; total: number; pages: number; change: (value: number) => void;
}) {
  return <div className="vr-pages">
    <span>{total} {noun}{total === 1 ? "" : "s"}</span>
    <button className="vr-btn" aria-label="Previous page" title="Previous page"
      disabled={page <= 1} onClick={() => change(page - 1)}><ChevronLeft size={16} /></button>
    Page {page} of {Math.max(1, pages)}
    <button className="vr-btn" aria-label="Next page" title="Next page"
      disabled={page >= pages} onClick={() => change(page + 1)}><ChevronRight size={16} /></button>
  </div>;
}

export function VideoDialog({ children, title, close, busy = false, small = false }: {
  children: ReactNode; title: string; close: () => void; busy?: boolean; small?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={small ? "vr-dialog vr-small" : "vr-dialog"}
    aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <header><strong>{title}</strong>
      <button type="button" className="vr-btn" title="Close" aria-label="Close"
        disabled={busy} onClick={close}><X size={17} /></button>
    </header>
    {children}
  </dialog>;
}

type StudioProps = {
  video: Video | { id: string };
  jobId?: string;
  status: string;
  close: () => void;
  busy?: boolean;
  management?: (video: Video) => ReactNode;
  actions?: (video: Video, seconds: number | null) => ReactNode;
};

export function VideoStudio({ video, jobId, status, close, busy, actions, management }: StudioProps) {
  const player = useRef<HTMLVideoElement>(null);
  const [details, setDetails] = useState<Video | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [seconds, setSeconds] = useState("videoDurationSeconds" in video ? video.videoDurationSeconds : null);
  const [ready, setReady] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const url = `/api/v1/flows/${encodeURIComponent(video.id)}`
    + (jobId ? "?" + new URLSearchParams({ jobId }) : "");
  const current = details || ("title" in video ? video : null);
  const source = current?.flowRequest;
  const job = source?.aiJobs?.[0];

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Video>(url, { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      if (data) setDetails(data);
      if (!data?.playbackUrl) throw new Error("This Flow has no playable MP4.");
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message || "Unable to open video.");
    });
    return () => controller.abort();
  }, [url, retry]);

  async function download() {
    setDownloadError("");
    setDownloading(true);
    try {
      const { data } = await apiRequest<Video>(url + (jobId ? "&download=1" : "?download=1"));
      if (!data.playbackUrl) throw new Error("The original MP4 is unavailable.");
      const link = document.createElement("a");
      link.href = data.playbackUrl;
      link.download = "VerseFlow.mp4";
      link.rel = "noreferrer";
      link.click();
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Unable to download the video.");
    } finally {
      setDownloading(false);
    }
  }

  return <VideoDialog title={jobId ? "Video review" : "Flow details"} close={close} busy={busy}>
    <div className="vr-studio">
      <div className="vr-stage">
        {error ? <div className="vr-state" role="alert">
          <Film size={24} />{error}
          <button className="vr-btn" onClick={() => {
            setError(""); setDetails(null); setReady(false); setRetry(n => n + 1);
          }}><RefreshCw size={15} />Reload video</button>
        </div> : <>
          {!ready && <span className="vr-wait" role="status"><LoaderCircle size={22} />Loading video…</span>}
          {details?.playbackUrl && <video key={retry} ref={player} controls playsInline
            preload="auto" aria-label={current?.title} src={details.playbackUrl}
            onLoadedMetadata={e => setSeconds(e.currentTarget.duration)}
            onCanPlay={() => setReady(true)}
            onError={() => setError("Video unavailable or link expired. Reload to get a fresh link.")} />}
        </>}
      </div>
      {current && <section className="vr-info">
        <div className="vr-tags"><span>{current.category.replaceAll("_", " ")}</span><b>{management ? current.status : status}</b></div>
        <h3>{jobId ? sourceTitle(current) : current.title}</h3>
        <p>{artist(current)}</p>
        {current.description && <p className="vr-copy">{current.description}</p>}
        <dl>
          {sourceTitle(current) && <><dt>Source song</dt><dd>{sourceTitle(current)}</dd></>}
          <dt>Duration</dt><dd>{duration(seconds || job?.videoDurationSeconds)}</dd>
          {current.videoFileSizeBytes && <><dt>MP4 size</dt><dd>{(Number(current.videoFileSizeBytes) / 1048576).toFixed(2)} MB</dd></>}
          {job && <>
            <dt>Completed</dt><dd>{dateTime(job.completedAt)}</dd>
            <dt>Attempt</dt><dd>#{job.attempt} · {job.status}</dd>
            <dt>Job ID</dt><dd>{job.verseAiJobId || job.id}</dd>
          </>}
        </dl>
        {source?.message && <p className="vr-copy">{source.message}</p>}
        {source?.youtubeUrl && <a href={source.youtubeUrl} target="_blank" rel="noreferrer">Original source ↗</a>}
        <div><button className="vr-btn" disabled={downloading} onClick={download}>
          <Download size={15} />Download original MP4</button></div>
        {downloadError && <p role="alert">{downloadError}</p>}
        {management && details && management(details)}
        {actions && ready && !error && (
          <div onClickCapture={() => player.current?.pause()}>
            {actions(current, seconds)}
          </div>
        )}
        {source?.aiJobs?.length ? <div className="vr-history">
          <h4>Review history</h4>
          {source.aiJobs.map(item => <article key={item.id}>
            <strong>#{item.attempt} · {item.reviewAccepted === null
              ? item.status === "COMPLETED" ? "Generated" : item.status
              : item.reviewAccepted ? "Accepted" : "Rejected"}</strong>
            <span>{item.reviewedByAdmin && item.reviewedByAdmin.name + " · "}
              {dateTime(item.reviewedAt || item.completedAt)}</span>
            {item.reviewReason && <p>{item.reviewReason}</p>}
          </article>)}
        </div> : null}
      </section>}
    </div>
  </VideoDialog>;
}
