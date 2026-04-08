import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, videosTable, framesTable, detectionsTable, alertsTable } from "@workspace/db";
import path from "path";
import fs from "fs";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const frameStorageDir = process.env.FRAME_STORAGE_DIR || path.join(process.cwd(), "frame_images");
const resolvedFrameStorageDir = path.resolve(frameStorageDir);

// Reset stuck videos from "processing" back to "uploaded"
router.post("/admin/reset-stuck-videos", async (_req, res): Promise<void> => {
  try {
    const stuck = await db
      .select()
      .from(videosTable)
      .where(eq(videosTable.status, "processing"));

    if (stuck.length === 0) {
      res.json({ message: "No stuck videos found", count: 0 });
      return;
    }

    const updated = await db
      .update(videosTable)
      .set({ status: "uploaded" })
      .where(eq(videosTable.status, "processing"));

    logger.info({ count: stuck.length }, "Reset stuck videos");
    res.json({ 
      message: `Reset ${stuck.length} stuck videos back to 'uploaded'`,
      videos: stuck.map(v => ({ id: v.id, filename: v.originalName }))
    });
  } catch (err) {
    logger.error({ err }, "Reset failed");
    res.status(500).json({ error: String(err) });
  }
});

// Clear old frames and detections for a video (cleanup orphaned data)
router.post("/admin/cleanup-video/:id", async (req, res): Promise<void> => {
  try {
    const videoId = parseInt(req.params.id, 10);

    const frames = await db.select().from(framesTable).where(eq(framesTable.videoId, videoId));

    // Delete detections and alerts associated with frames
    for (const frame of frames) {
      await db.delete(detectionsTable).where(eq(detectionsTable.frameId, frame.id));
      await db.delete(alertsTable).where(eq(alertsTable.frameId, frame.id));
    }

    // Delete frames
    await db.delete(framesTable).where(eq(framesTable.videoId, videoId));

    // Reset video status
    await db
      .update(videosTable)
      .set({ status: "uploaded", frameCount: null, processedAt: null })
      .where(eq(videosTable.id, videoId));

    logger.info({ videoId }, "Video cleanup completed");
    res.json({ 
      message: "Video cleaned up and reset to uploaded", 
      videoId,
      deletedFrames: frames.length
    });
  } catch (err) {
    logger.error({ err }, "Cleanup failed");
    res.status(500).json({ error: String(err) });
  }
});

// Get video status
router.get("/admin/video-status/:id", async (req, res): Promise<void> => {
  try {
    const videoId = parseInt(req.params.id, 10);
    const [video] = await db.select().from(videosTable).where(eq(videosTable.id, videoId));
    
    if (!video) {
      res.status(404).json({ error: "Video not found" });
      return;
    }

    const frames = await db.select().from(framesTable).where(eq(framesTable.videoId, videoId));

    res.json({
      id: video.id,
      filename: video.originalName,
      status: video.status,
      frameCount: video.frameCount,
      uploadedAt: video.uploadedAt,
      processedAt: video.processedAt,
      frameDetails: {
        total: frames.length,
        frames: frames.slice(0, 5).map(f => ({ id: f.id, timestamp: f.timestampSeconds }))
      }
    });
  } catch (err) {
    logger.error({ err }, "Status check failed");
    res.status(500).json({ error: String(err) });
  }
});

// Backfill missing imageBase64 values from persisted frame files
router.post("/admin/backfill-frame-images", async (_req, res): Promise<void> => {
  try {
    const frames = await db.select().from(framesTable);
    let updatedCount = 0;
    const missing: Array<{ frameId: number; filePath: string }> = [];

    for (const frame of frames) {
      if (frame.imageBase64) {
        continue;
      }

      const frameFileName = path.basename(frame.imageUrl);
      const filePath = path.join(resolvedFrameStorageDir, `video_${frame.videoId}`, frameFileName);

      if (!fs.existsSync(filePath)) {
        missing.push({ frameId: frame.id, filePath });
        continue;
      }

      const dataUrl = `data:image/jpeg;base64,${fs.readFileSync(filePath).toString("base64")}`;
      await db
        .update(framesTable)
        .set({ imageBase64: dataUrl })
        .where(eq(framesTable.id, frame.id));
      updatedCount++;
    }

    logger.info({ updatedCount, missingCount: missing.length }, "Backfilled frame images");
    res.json({ updatedCount, missingCount: missing.length, missing });
  } catch (err) {
    logger.error({ err }, "Backfill frame images failed");
    res.status(500).json({ error: String(err) });
  }
});

export default router;
