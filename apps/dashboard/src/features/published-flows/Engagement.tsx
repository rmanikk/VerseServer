import { useEffect, useState } from "react";
import { apiRequest, type ApiResponse } from "../../lib/api";
import { dateTime } from "../flow-reviews/video";
import { VideoPages, VideoSkeleton } from "../flow-reviews/VideoStudio";

type Ranked = { id: string; title: string; likes?: number; views?: number; publishedAt?: string };
type Analytics = {
  total: number; visible: number; thisMonth: number; views: number; uniqueViewers: number;
  likes: number; comments: number; daily: { day: string; views: number }[] | null;
  topViewed: Ranked[] | null; topLiked: Ranked[] | null; recent: Ranked[] | null;
};
type Props = { revision: number; open: (id: string) => void };

export function Overview({ revision, open }: Props) {
  const [range, setRange] = useState("lifetime");
  const [result, setResult] = useState<{ key: string; stats?: Analytics; error?: string }>();
  const key = range + ":" + revision;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest<Analytics>("/api/v1/flows/analytics?range=" + range, { signal })
      .then(({ data }) => {
        if (!signal.aborted) setResult({ key, stats: data });
      }).catch(err => {
        if (!signal.aborted) setResult({ key, error: err.message });
      });
    return () => controller.abort();
  }, [key, range]);
  const stats = result?.stats;
  const daily = stats?.daily ?? [];
  const peak = daily.reduce((n, item) => Math.max(n, item.views), 1);
  const rate = stats?.views ? (100 * (stats.likes + stats.comments) / stats.views).toFixed(1) + "%" : "—";
  function rank(label: string, items: Ranked[] | null) {
    return <section><h4>{label}</h4>
      {!items?.length && <small>No activity yet</small>}
      {items?.slice(0, 3).map(item => <button key={item.id} onClick={() => open(item.id)}>
        <span>{item.title}</span><strong>{item.views ?? item.likes ??
          new Date(item.publishedAt + "Z").toLocaleDateString()}</strong>
      </button>)}
    </section>;
  }
  return <section className="pf-overview">
    <header><h4>Audience &amp; engagement</h4>
      <select aria-label="Analytics range" value={range} onChange={e => setRange(e.target.value)}>
        <option value="lifetime">Lifetime</option>
        {[7,30,90].map(d => <option value={d} key={d}>Last {d} days</option>)}
      </select>
    </header>
    {result?.key !== key ? <VideoSkeleton /> : !stats ? <p role="alert">{result.error}</p> : <>
      <div className="pf-metrics">
        {Object.entries({ Published: stats.total, "This month": stats.thisMonth,
          Views: stats.views, "Unique viewers": stats.uniqueViewers, Likes: stats.likes,
          Comments: stats.comments, Engagement: rate }).map(([label, value]) =>
          <div key={label}><small>{label}</small><strong>{value.toLocaleString()}</strong></div>)}
      </div>
      <div className="pf-panels">
        <section><h4>Daily views · UTC</h4>
          {daily.length ? <div className="pf-chart" tabIndex={0}>
            {daily.map(d => <div key={d.day} title={d.day + " · " + d.views + " views"}>
              <strong>{d.views}</strong><i style={{ height: 38 * d.views / peak + 2 }} />
              <small>{d.day}</small>
            </div>)}
          </div> : <small>No recorded views</small>}
        </section>
        {rank("Most viewed", stats.topViewed)}
        {rank("Most liked", stats.topLiked)}
        {rank("Recently published", stats.recent)}
      </div>
      <small>Catalogue includes {stats.visible} visible and {stats.total - stats.visible} hidden Flows.
        Range applies to engagement since tracking began. Only days with views are shown.
        Engagement = (remaining likes + comments) ÷ views × 100.</small>
    </>}
  </section>;
}

type Comment = {
  id: string; displayName: string; userId: string; body: string; createdAt: string; flowId: string;
  flow: { title: string; status: string; publishedAt: string };
};
type Result = ApiResponse<Comment[]> & { pagination: { total: number; totalPages: number } };

export function Moderation({ revision, open, flowId, filter, changed }: Props & {
  flowId: string; filter: (id: string) => void; changed: () => void;
}) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [result, setResult] = useState<{ key: string; response?: Result; error?: string }>();
  const query = new URLSearchParams({ page: String(page), search, ...(flowId && { flowId }) });
  const url = "/api/v1/flows/comments?" + query;
  const key = url + ":" + revision;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      apiRequest<Comment[]>(url, { signal }).then(response => {
        if (!signal.aborted) setResult({ key, response: response as Result });
      }).catch(err => {
        if (!signal.aborted) setResult({ key, error: err.message });
      });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [url, key]);
  const data = result?.response;
  async function remove(item: Comment) {
    if (!window.confirm(`Permanently delete this comment by ${item.displayName} on "${item.flow.title}"?`)) return;
    setBusy(true);
    setFailure("");
    try {
      await apiRequest("/api/v1/flows/comments/" + item.id, { method: "DELETE" });
      if (data?.data.length === 1 && page > 1) setPage(page - 1);
      changed();
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "Could not delete comment.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="pf-comments">
    <header><h4>Comment moderation</h4>
      <input type="search" aria-label="Search comments" placeholder="Comment, person or Flow" maxLength={160}
        value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
      {flowId && <button className="published-secondary-button" onClick={() => filter("")}>Show all Flows</button>}
    </header>
    {failure && <p role="alert">{failure}</p>}
    {result?.key !== key ? <VideoSkeleton /> : !data ? <p role="alert">{result.error}</p>
      : !data.data.length ? <p>No matching comments.</p> : <>
        {data.data.map(item => <article key={item.id}>
          <div><strong>{item.displayName}</strong> <small>{item.userId} · {dateTime(item.createdAt)}</small>
            <p>{item.body}</p>
            <button className="pf-link" onClick={() => open(item.flowId)}>{item.flow.title}</button>
            <small> · {item.flow.status} · Published {dateTime(item.flow.publishedAt)}</small>
          </div>
          {!flowId && <button className="published-secondary-button" onClick={() => filter(item.flowId)}>Only this Flow</button>}
          <button className="vr-btn danger" disabled={busy} onClick={() => void remove(item)}>Delete comment</button>
        </article>)}
        <VideoPages noun="comment" page={page} total={data.pagination.total} pages={data.pagination.totalPages} change={setPage} />
      </>}
  </section>;
}
