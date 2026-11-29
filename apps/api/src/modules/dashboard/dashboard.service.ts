import { prisma } from "../../lib/prisma.js";
import { checkB2Connection } from "../../services/b2-storage.service.js";

export async function getDashboardOverview() {
  const [
    totalSongs,
    publishedSongs,
    activeArtists,
    pendingSongSubmissions,
    pendingArtistApplications,
    recentApplications,
    recentSubmissions,
  ] = await Promise.all([
    prisma.song.count(),
    prisma.song.count({ where: { status: "APPROVED" } }),
    prisma.artist.count({ where: { status: "ACTIVE" } }),
    prisma.songSubmission.count({ where: { status: "PENDING" } }),
    prisma.artistApplication.count({ where: { status: "PENDING" } }),
    prisma.artistApplication.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        proposedName: true,
        status: true,
        createdAt: true,
      },
    }),
    prisma.songSubmission.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        createdAt: true,
        song: {
          select: { title: true },
        },
        artist: {
          select: { name: true },
        },
      },
    }),
  ]);

  const activities = [
    ...recentApplications.map((application) => ({
      id: `application-${application.id}`,
      type: "artist_application" as const,
      title: "Artist application received",
      description: application.proposedName,
      status: application.status,
      createdAt: application.createdAt,
    })),
    ...recentSubmissions.map((submission) => ({
      id: `submission-${submission.id}`,
      type: "song_submission" as const,
      title: "Song submission received",
      description: `${submission.song.title} — ${submission.artist.name}`,
      status: submission.status,
      createdAt: submission.createdAt,
    })),
  ]
    .sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .slice(0, 8)
    .map((activity) => ({
      ...activity,
      createdAt: activity.createdAt.toISOString(),
    }));

  return {
    stats: {
      totalSongs,
      publishedSongs,
      activeArtists,
      pendingSongSubmissions,
      pendingArtistApplications,
    },
    recentActivity: activities,
  };
}

export async function getDashboardStorage() {
  const [assetSummary, assetsByStatus, readyAssets, b2Connection] =
    await Promise.all([
      prisma.audioAsset.aggregate({
        _count: { _all: true },
        _sum: { fileSizeBytes: true },
      }),
      prisma.audioAsset.groupBy({
        by: ["status"],
        _count: { _all: true },
        _sum: { fileSizeBytes: true },
      }),
      prisma.audioAsset.count({
        where: { status: "READY" },
      }),
      checkB2Connection()
        .then(() => "connected" as const)
        .catch(() => "unavailable" as const),
    ]);

  return {
    provider: "Backblaze B2",
    connectionStatus: b2Connection,
    totalTrackedAssets: assetSummary._count._all,
    readyAssets,
    totalTrackedBytes: Number(assetSummary._sum.fileSizeBytes ?? 0n),
    assetsByStatus: assetsByStatus.map((item) => ({
      status: item.status,
      count: item._count._all,
      totalBytes: Number(item._sum.fileSizeBytes ?? 0n),
    })),
  };
}
