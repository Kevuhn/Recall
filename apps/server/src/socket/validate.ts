import { z } from 'zod';
import { LIMITS, type ImportDocumentRequest, type Shape, type UploadRequest, type View } from '@recall/shared';

/** Coordinates are kept inside a generous box so a bad client can't poison state. */
const coord = z.number().min(-1_000_000).max(1_000_000);
const id = z.string().min(1).max(64);
const color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/);
const strokeWidth = z.number().min(0.5).max(200);

const strokeShape = z.object({
  id,
  type: z.enum(['pencil', 'eraser']),
  color,
  strokeWidth,
  points: z.array(coord).max(LIMITS.pointsPerMessage),
});

const rectShape = z.object({
  id,
  type: z.literal('rect'),
  color,
  strokeWidth,
  x: coord,
  y: coord,
  width: coord,
  height: coord,
});

const circleShape = z.object({
  id,
  type: z.literal('circle'),
  color,
  strokeWidth,
  x: coord,
  y: coord,
  radius: z.number().min(0).max(1_000_000),
});

export const shapeSchema = z.discriminatedUnion('type', [strokeShape, rectShape, circleShape]) satisfies z.ZodType<Shape>;

/** Only rects and circles are resized; strokes grow through extend_stroke. */
export const resizeSchema = z.discriminatedUnion('type', [rectShape, circleShape]);

export const joinSchema = z.object({
  roomId: z.string().trim().min(1).max(LIMITS.roomIdLength),
  username: z.string().trim().min(1).max(LIMITS.usernameLength),
  sessionKey: z.string().min(16).max(LIMITS.sessionKeyLength),
});

export const extendStrokeSchema = z.object({
  id,
  points: z.array(coord).min(2).max(LIMITS.pointsPerMessage),
});

export const viewSchema = z.object({
  centerX: coord,
  centerY: coord,
  width: z.number().min(10).max(1_000_000),
}) satisfies z.ZodType<View>;

export const idSchema = id;

export const lockedSchema = z.boolean();

export const uploadRequestSchema = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().max(100),
  size: z.number().int().positive().max(LIMITS.uploadBytes),
}) satisfies z.ZodType<UploadRequest>;

const pageSize = z.object({
  width: z.number().min(50).max(5_000),
  height: z.number().min(50).max(10_000),
});

export const importDocumentSchema = z.object({
  fileUrl: z.string().max(200),
  kind: z.enum(['image', 'pdf']),
  pages: z.array(pageSize).min(1).max(LIMITS.pagesPerImport),
}) satisfies z.ZodType<ImportDocumentRequest>;

/** Parses or returns undefined; invalid input from clients is silently dropped. */
export function parse<T>(schema: z.ZodType<T>, value: unknown): T | undefined {
  const result = schema.safeParse(value);
  return result.success ? result.data : undefined;
}
