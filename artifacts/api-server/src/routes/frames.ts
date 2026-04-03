import { Router, type IRouter } from "express";
import { eq, desc, and, sql } from "drizzle-orm";
import { db, framesTable, detectionsTable } from "@workspace/db";
import {
  GetFramesQueryParams,
  GetFrameParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/frames", async (req, res): Promise<void> => {
  const parsed = GetFramesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { limit = 50, offset = 0, videoId } = parsed.data;

  const conditions = videoId
    ? [eq(framesTable.videoId, Number(videoId))]
    : [];

  const frames = await db
    .select()
    .from(framesTable)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(framesTable.createdAt))
    .limit(limit)
    .offset(offset);

  const framesWithDetections = await Promise.all(
    frames.map(async (frame) => {
      const detections = await db
        .select()
        .from(detectionsTable)
        .where(eq(detectionsTable.frameId, frame.id));
      return { ...frame, detections };
    })
  );

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(framesTable)
    .where(conditions.length ? and(...conditions) : undefined);

  res.json({ items: framesWithDetections, total: countRow?.count ?? 0 });
});

router.get("/frames/:id", async (req, res): Promise<void> => {
  const params = GetFrameParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [frame] = await db
    .select()
    .from(framesTable)
    .where(eq(framesTable.id, params.data.id));

  if (!frame) {
    res.status(404).json({ error: "Frame not found" });
    return;
  }

  const detections = await db
    .select()
    .from(detectionsTable)
    .where(eq(detectionsTable.frameId, frame.id));

  res.json({ ...frame, detections });
});

export default router;
