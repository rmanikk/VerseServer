import {
  S3Client,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { env } from "../../config/env.js";

/**
 * Dedicated B2 client for VerseFlow video storage.
 * This client never uses the music bucket credentials.
 */
export const flowVideoB2Client = new S3Client({
  endpoint: env.B2_FLOWS_ENDPOINT,
  region: env.B2_FLOWS_REGION,
  credentials: {
    accessKeyId: env.B2_FLOWS_KEY_ID,
    secretAccessKey: env.B2_FLOWS_APPLICATION_KEY,
  },
});

/**
 * Verify that the dedicated VerseFlow bucket is accessible.
 */
export async function checkFlowVideoStorageConnection(): Promise<void> {
  await flowVideoB2Client.send(
    new HeadBucketCommand({
      Bucket: env.B2_FLOWS_BUCKET_NAME,
    }),
  );
}

interface CreateFlowVideoUploadUrlInput {
  objectKey: string;
  contentType: string;
  contentLengthBytes: number;
  expiresInSeconds?: number;
}

/**
 * Generate a temporary signed URL for direct video upload.
 */
export async function createFlowVideoUploadUrl({
  objectKey,
  contentType,
  contentLengthBytes,
  expiresInSeconds = 300,
}: CreateFlowVideoUploadUrlInput): Promise<string> {
  if (!objectKey.trim()) {
    throw new Error("A valid Flow video object key is required.");
  }

  if (!contentType.trim()) {
    throw new Error("A valid video content type is required.");
  }

  if (!Number.isSafeInteger(contentLengthBytes) || contentLengthBytes <= 0) {
    throw new Error("A valid video file size is required.");
  }

  const command = new PutObjectCommand({
    Bucket: env.B2_FLOWS_BUCKET_NAME,
    Key: objectKey,
    ContentType: contentType,
    ContentLength: contentLengthBytes,
  });

  return getSignedUrl(flowVideoB2Client, command, {
    expiresIn: expiresInSeconds,
  });
}

interface CreateFlowVideoDownloadUrlInput {
  download?: boolean;
  objectKey: string;
  contentType: string;
  expiresInSeconds?: number;
}

/**
 * Generate a temporary signed URL for video playback.
 */
export async function createFlowVideoDownloadUrl({
  download = false,
  objectKey,
  contentType,
  expiresInSeconds = 300,
}: CreateFlowVideoDownloadUrlInput): Promise<string> {
  if (!objectKey.trim()) {
    throw new Error("A valid Flow video object key is required.");
  }

  const command = new GetObjectCommand({
    Bucket: env.B2_FLOWS_BUCKET_NAME,
    Key: objectKey,
    ResponseContentType: contentType,
    ResponseContentDisposition: download ? 'attachment; filename="VerseFlow.mp4"' : "inline",
  });

  return getSignedUrl(flowVideoB2Client, command, {
    expiresIn: expiresInSeconds,
  });
}

export interface FlowVideoObjectMetadata {
  contentLength: number;
  contentType: string | undefined;
}

/**
 * Check whether an uploaded video exists and retrieve its metadata.
 * Returns null when the object does not exist.
 */
export async function getFlowVideoObjectMetadata(
  objectKey: string,
): Promise<FlowVideoObjectMetadata | null> {
  if (!objectKey.trim()) {
    throw new Error("A valid Flow video object key is required.");
  }

  try {
    const result = await flowVideoB2Client.send(
      new HeadObjectCommand({
        Bucket: env.B2_FLOWS_BUCKET_NAME,
        Key: objectKey,
      }),
    );

    if (result.ContentLength === undefined) {
      throw new Error("Storage did not return the uploaded video size.");
    }

    return {
      contentLength: result.ContentLength,
      contentType: result.ContentType,
    };
  } catch (error) {
    const storageError = error as {
      name?: string;
      $metadata?: { httpStatusCode?: number };
    };

    if (
      storageError.name === "NotFound" ||
      storageError.name === "NoSuchKey" ||
      storageError.$metadata?.httpStatusCode === 404
    ) {
      return null;
    }

    throw error;
  }
}

/**
 * Permanently delete a video object from the Flow bucket.
 */
export async function deleteFlowVideoObject(
  objectKey: string,
): Promise<void> {
  if (!objectKey.trim()) {
    throw new Error("A valid Flow video object key is required.");
  }

  await flowVideoB2Client.send(
    new DeleteObjectCommand({
      Bucket: env.B2_FLOWS_BUCKET_NAME,
      Key: objectKey,
    }),
  );
}


/**
 * Store a completed VerseAI MP4 in the dedicated Flow video bucket.
 */
export async function uploadFlowVideoBuffer(input: {
  objectKey: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  if (!input.objectKey.trim() || input.body.length <= 0) {
    throw new Error("A valid Flow video object and non-empty buffer are required.");
  }

  await flowVideoB2Client.send(
    new PutObjectCommand({
      Bucket: env.B2_FLOWS_BUCKET_NAME,
      Key: input.objectKey,
      Body: input.body,
      ContentType: input.contentType,
      ContentLength: input.body.length,
    }),
  );
}
