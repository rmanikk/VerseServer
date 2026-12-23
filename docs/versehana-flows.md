# VerseHana Flows API

Deploy pending Prisma migrations through 20261223010000_flow_engagement before
starting the updated API. Existing published rows need no backfill. No views,
likes or comments are inferred from prior plays.

## Server integration

VerseServer authenticates administrators and the VerseHana service. It cannot
read VerseHana login sessions. This API requires the trusted VerseHana backend
to validate the active user session and account permissions on every request.
Use HTTPS and send both headers to /api/v1/versehana/flows, including media
and Range requests. Never give the service secret or signing code to the app.

- x-versehana-service-secret carries the existing service credential.
- Authorization carries Bearer followed by a server-issued HS256 JWT signed
  with the UTF-8 bytes of VERSEHANA_SERVICE_SECRET. Require iss=versehana,
  aud=verseserver-flows, role=USER, sub=stable case-sensitive non-recycled
  account ID, name=public display name, iat and exp in Unix seconds with a
  lifetime of at most 300 seconds. Use canonical nonempty strings up to 160
  characters for name and up to 191 for sub. Never sign user-supplied identity fields.
  Service authentication alone, admin tokens and expired assertions fail.

The backend should forward only the user's own results and proxy the media
stream without buffering. Do not log credentials, playback tickets or receipts.
No new login, user provisioning or mobile changes ship with this API.

## Endpoints relative to /api/v1/versehana/flows

Successful JSON responses contain success=true and data. Lists also return
pagination with page (one-based), limit (default 20, maximum 100), total and
totalPages. Errors contain success=false and message. Expect 400 for invalid
input, 401 for missing credentials and 404 for unavailable content, expired
playback tickets or comments outside the user's ownership. Media uses HTTP
streaming status codes including 206, 416 and 502.

| Method and path | Input and result |
| --- | --- |
| GET / | Optional page, limit, category (FlowCategory), search (up to 160 characters). Newest first. |
| GET /:id | Single visible Flow. Both reads include id, title, description, category, publishedAt, videoDurationSeconds, song with artist credits if available, views, likes, comments and liked. No storage keys. |
| PUT /:id/like | Empty body. Idempotently like and return liked and likes. |
| DELETE /:id/like | Empty body. Idempotently unlike. |
| GET /:id/comments | Optional page, limit, search. Newest first. Each item includes id, flowId, displayName, body, createdAt and mine. |
| POST /:id/comments | JSON `{"body":"Great performance"}`. Trimmed length 1–2000. Returns 201 and the new comment. |
| DELETE /:id/comments/:commentId | Permanently remove own comment. |
| POST /:id/playback | Empty body. Returns a signed relative playbackUrl and expiresInSeconds. |
| GET /:id/media?ticket=… | Use playbackUrl as returned. Supports single byte ranges. Returns MP4 and X-View-Receipt. Obtain fresh playbackUrl on expiry. |
| POST /:id/views | JSON `{"receipt":"…","watchedSeconds":3}`. Returns counted true or false. |

Only send a view after active playback for three seconds, or the full duration
for shorter videos with a known duration. Do not send on prefetch, seek, pause,
list or admin preview. Keep the first successful stream receipt through seeks.
Submit within five minutes. The server checks elapsed time, viewer, Flow and
signature. A database constraint counts at most one play per UTC day per user
per Flow. This limits replays but cannot prove a human watched the frames.
A unique viewer is one distinct subject across the selected videos and period.

## Admin management

All /api/v1/flows routes require an active admin bearer token. GET / accepts
status=PUBLISHED or ARCHIVED, category, search, sort=newest|oldest|likes|views|comments,
page and limit. Rows include lifetime _count. GET /:id adds uniqueViewers and
recent events for catalogue items. PATCH /:id accepts title (1–160) and/or
description (nullable, up to 5000). PATCH /:id/archive hides and PATCH /:id/restore
shows a Flow. GET /comments accepts search, flowId, page, limit. DELETE
/comments/:commentId permanently moderates a comment.

GET /analytics?range=7|30|90|lifetime defaults to lifetime. Catalogue counts,
current month and recent publication dates include hidden items and do not
change with the range. Remaining likes and comments created within the range
and counted views use UTC calendar days including today. Engagement percentage
is 100 times the sum of those likes and comments divided by views, undefined
when views are zero. Removing comments, unliking and deleting Flows removes
their contributions. Daily series contains only days with recorded views.

DELETE /:id removes the publication and its engagement. History and catalogue
credits survive. The cleanup result is retained for media still referenced by
a Flow or job, none for missing keys, or queued for asynchronous B2 deletion.
Monitor FlowVideoCleanup rows with deletedAt null. Retry starts at one minute
and backs off to hourly. Completed rows prevent reusing retired upload keys.
Use the dedicated Flow bucket, separate from music and image storage.
