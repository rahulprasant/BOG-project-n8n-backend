import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import multer from "multer";
import path from "path";
import fs from "fs";
import { db, videosTable, framesTable, detectionsTable, alertsTable } from "@workspace/db";
import { ProcessVideoParams } from "@workspace/api-zod";
import { analyzeFrame, generateFrameImageUrl } from "../lib/mockAI";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const uploadDir = "/tmp/uploads";
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniqueSuffix}${path.extname(file.originalname)}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [".mp4", ".avi", ".mov", ".mkv", ".webm"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only video files are allowed"));
    }
  },
});

router.get("/videos", async (_req, res): Promise<void> => {
  const videos = await db.select().from(videosTable).orderBy(videosTable.uploadedAt);
  const [{ count }] = await db.select({ count: db.$count(videosTable) }).from(videosTable);
  res.json({ items: videos, total: Number(count) });
});

router.post("/upload", upload.single("video"), async (req, res): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: "No video file provided" });
    return;
  }

  const [video] = await db
    .insert(videosTable)
    .values({
      filename: req.file.filename,
      originalName: req.file.originalname,
      status: "uploaded",
    })
    .returning();

  logger.info({ videoId: video.id, filename: video.originalName }, "Video uploaded");

  res.status(201).json(video);
});

router.post("/videos/:id/process", async (req, res): Promise<void> => {
  const paramsRaw = ProcessVideoParams.safeParse(req.params);
  if (!paramsRaw.success) {
    res.status(400).json({ error: paramsRaw.error.message });
    return;
  }

  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);

  const [video] = await db.select().from(videosTable).where(eq(videosTable.id, id));
  if (!video) {
    res.status(404).json({ error: "Video not found" });
    return;
  }

  await db.update(videosTable).set({ status: "processing" }).where(eq(videosTable.id, id));

  const updatedVideo = { ...video, status: "processing" };
  res.json(updatedVideo);

  processVideoAsync(id).catch((err) => {
    logger.error({ err, videoId: id }, "Video processing failed");
  });
});

async function processVideoAsync(videoId: number): Promise<void> {
  const [video] = await db.select().from(videosTable).where(eq(videosTable.id, videoId));
  if (!video) return;

  const TOTAL_DURATION = 60;
  const INTERVAL = 10;
  const frameTimestamps: number[] = [];

  for (let t = 0; t <= TOTAL_DURATION; t += INTERVAL) {
    frameTimestamps.push(t);
  }

  let frameCount = 0;

  for (const timestamp of frameTimestamps) {
    const imageUrl = generateFrameImageUrl(videoId, timestamp);
    const analysis = analyzeFrame(timestamp);

    const [frame] = await db
      .insert(framesTable)
      .values({
        videoId,
        imageUrl,
        imageBase64: null,
        timestampSeconds: timestamp,
        threatLevel: analysis.threatLevel,
        description: analysis.description,
      })
      .returning();

    for (const det of analysis.detections) {
      await db.insert(detectionsTable).values({
        frameId: frame.id,
        label: det.label,
        action: det.action,
        clothingColor: det.clothingColor,
        confidence: det.confidence,
        threatLevel: det.threatLevel,
        description: det.description,
      });
    }

    if (analysis.threatLevel === "high" || analysis.threatLevel === "medium") {
      const threatDetection = analysis.detections.find(
        (d) => d.threatLevel === analysis.threatLevel
      );
      await db.insert(alertsTable).values({
        frameId: frame.id,
        detectionId: null,
        threatLevel: analysis.threatLevel,
        message: `${analysis.threatLevel.toUpperCase()} threat detected: ${analysis.description}`,
        imageUrl,
        resolved: false,
      });
    }

    frameCount++;
  }

  await db
    .update(videosTable)
    .set({
      status: "completed",
      frameCount,
      processedAt: new Date(),
    })
    .where(eq(videosTable.id, videoId));

  logger.info({ videoId, frameCount }, "Video processing completed");
}

export default router;
