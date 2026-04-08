import { Router, type IRouter } from "express";
import { eq, desc, and, sql } from "drizzle-orm";
import fs from "fs";
import path from "path";
import { db, framesTable, detectionsTable } from "@workspace/db";
import {
  GetFramesQueryParams,
  GetFrameParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/frames/:id/image", async (req, res): Promise<void> => {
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

  if (frame.imageBase64 && frame.imageBase64.startsWith("data:image")) {
    const [, mime = "image/jpeg", data = ""] = frame.imageBase64.match(/^data:([^;]+);base64,(.*)$/) || [];
    if (data) {
      res.setHeader("Content-Type", mime);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(Buffer.from(data, "base64"));
      return;
    }
  }

  const imageUrl = frame.imageUrl || "";
  const filename = path.basename(imageUrl);
  const frameStorageDir = process.env.FRAME_STORAGE_DIR || path.join(process.cwd(), "frame_images");
  const fallbackPath = path.resolve(path.join(frameStorageDir, `video_${frame.videoId}`, filename));

  if (filename && fs.existsSync(fallbackPath)) {
    res.sendFile(fallbackPath);
    return;
  }

  res.status(404).json({ error: "Frame image not found" });
});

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
