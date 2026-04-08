import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import multer from "multer";
import path from "path";
import fs from "fs";
import os from "os";
import { spawn } from "child_process";
import ffmpegStatic from "ffmpeg-static";
import nodemailer from "nodemailer";
import { db, videosTable, framesTable, detectionsTable, alertsTable } from "@workspace/db";
import { ProcessVideoParams } from "@workspace/api-zod";
import { type FrameAnalysisResult, type ThreatLevel } from "../lib/mockAI";
import { logger } from "../lib/logger";

const router: IRouter = Router();

// Use persistent storage directories instead of temp
const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), "..", "..", "uploads");
const tempFramesDir = process.env.FRAMES_DIR || path.join(process.cwd(), "..", "..", "temp_frames");
const frameStorageDir = process.env.FRAME_STORAGE_DIR || path.join(process.cwd(), "frame_images");
const resolvedUploadDir = path.resolve(uploadDir);
const resolvedTempFramesDir = path.resolve(tempFramesDir);
const resolvedFrameStorageDir = path.resolve(frameStorageDir);
const ffmpegCommand = process.env.FFMPEG_PATH || ffmpegStatic || "ffmpeg";
const pythonExecutable = process.env.PYTHON_EXECUTABLE || path.resolve(process.cwd(), "..", "..", "..", ".venv", "Scripts", "python.exe");
const pythonImageAnalysisScript = path.resolve(process.cwd(), "..", "..", "..", "python", "image_processing_ai.py");
const pythonFrameExtractScript = path.resolve(process.cwd(), "..", "..", "..", "python", "extract_frames.py");
const pythonFrameAnalyzeTimeoutMs = Number(process.env.PYTHON_FRAME_ANALYZE_TIMEOUT_MS || 60000);
const legacyUploadDirs = [
  resolvedUploadDir,
  path.join(os.tmpdir(), "intelligent-watcher-uploads"),
  path.resolve(process.cwd(), "uploads"),
  path.resolve(process.cwd(), "..", "..", "uploads"),
].filter((value, index, arr) => arr.indexOf(value) === index);

function resolveVideoPath(filename: string): string {
  for (const dir of legacyUploadDirs) {
    const candidate = path.join(dir, filename);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return path.join(resolvedUploadDir, filename);
}

// Initialize directories
[resolvedUploadDir, resolvedTempFramesDir, resolvedFrameStorageDir].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

router.get("/frames/:videoId/:filename", (req, res): void => {
  const videoId = parseInt(req.params.videoId, 10);
  const filename = path.basename(req.params.filename || "");

  if (Number.isNaN(videoId) || !filename) {
    res.status(400).json({ error: "Invalid frame path" });
    return;
  }

  const persistentPath = path.join(resolvedFrameStorageDir, `video_${videoId}`, filename);
  if (fs.existsSync(persistentPath)) {
    res.sendFile(path.resolve(persistentPath));
    return;
  }

  const tempPath = path.join(resolvedTempFramesDir, `video_${videoId}`, filename);
  if (fs.existsSync(tempPath)) {
    res.sendFile(path.resolve(tempPath));
    return;
  }

  res.status(404).json({ error: "Frame image not found" });
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, resolvedUploadDir);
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
  try {
    const videos = await db.select().from(videosTable).orderBy(videosTable.uploadedAt);

    let total = videos.length;
    try {
      const countResult = await db.select({ count: db.$count(videosTable) }).from(videosTable);
      total = Number(countResult?.[0]?.count ?? videos.length);
    } catch (err) {
      logger.error({ err }, "Failed to fetch videos count, falling back to items length");
      total = videos.length;
    }

    res.json({ items: videos, total });
  } catch (err) {
    logger.error({ err }, "Failed to fetch videos");
    res.status(500).json({ error: "Failed to fetch videos" });
  }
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

  logger.info({ videoId: video.id, filename: video.originalName }, "Video uploaded successfully");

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

// New robust processing workflow with proper error handling
async function processVideoAsync(videoId: number): Promise<void> {
  try {
    logger.info({ videoId }, "Processing started");
    const [video] = await db.select().from(videosTable).where(eq(videosTable.id, videoId));
    
    if (!video) {
      logger.warn({ videoId }, "Video not found");
      return;
    }

    const videoPath = resolveVideoPath(video.filename);
    
    // Verify video file exists
    if (!fs.existsSync(videoPath)) {
      logger.error({ videoId, videoPath, uploadDir: resolvedUploadDir, filename: video.filename, checkedDirs: legacyUploadDirs }, "Video file not found on disk");
      await updateVideoStatus(videoId, "failed", 0);
      
      // Try alternate path resolution
      const files = fs.existsSync(resolvedUploadDir) ? fs.readdirSync(resolvedUploadDir) : [];
      logger.error({ videoId, uploadDir: resolvedUploadDir, availableFiles: files }, "Available files in upload directory");
      return;
    }

    // Extract frames using FFmpeg
    const frameDir = path.join(resolvedTempFramesDir, `video_${videoId}`);
    fs.mkdirSync(frameDir, { recursive: true });

    const frameCount = await extractFrames(videoId, videoPath, frameDir);
    
    if (frameCount === 0) {
      logger.warn({ videoId }, "No frames extracted");
      await updateVideoStatus(videoId, "failed", 0);
      cleanupFrameDir(frameDir);
      return;
    }

    // Process extracted frames
    const processedCount = await processFrames(videoId, frameDir);

    // Finalize
    await updateVideoStatus(videoId, "completed", processedCount);
    cleanupFrameDir(frameDir);
    
    logger.info({ videoId, processedCount }, "Processing completed");
  } catch (err) {
    logger.error({ videoId, err: String(err) }, "Processing error");
    await updateVideoStatus(videoId, "failed", 0).catch(() => {});
  }
}

// Extract frames from video
async function extractFrames(videoId: number, videoPath: string, outputDir: string): Promise<number> {
  return new Promise((resolve) => {
    const framePattern = path.join(outputDir, "frame_%04d.jpg");
    let settled = false;

    const finish = (value: number): void => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(value);
    };
    
    // Use ffmpeg CLI for better cross-platform compatibility
    const ffmpegProcess = spawn(ffmpegCommand, [
      "-i", videoPath,
      "-vf", "fps=1/10",        // 1 frame per 10 seconds
      "-q:v", "2",              // High quality
      framePattern
    ]);

    let completed = false;
    const timeout = setTimeout(() => {
      if (!completed) {
        logger.warn({ videoId }, "FFmpeg timeout, killing process");
        ffmpegProcess.kill("SIGTERM");
        finish(0);
      }
    }, 15 * 60 * 1000); // 15 minutes timeout

    ffmpegProcess.on("close", (code) => {
      clearTimeout(timeout);
      completed = true;
      
      if (code === 0) {
        const frames = fs.readdirSync(outputDir).filter(f => f.endsWith(".jpg"));
        logger.info({ videoId, count: frames.length }, "Frames extracted");
        finish(frames.length);
      } else {
        logger.warn({ videoId, code }, "FFmpeg extraction failed, trying Python OpenCV extraction");
        extractFramesWithPython(videoId, videoPath, outputDir)
          .then((count) => finish(count))
          .catch((err) => {
            logger.error({ videoId, err: String(err) }, "Python frame extraction failed");
            finish(0);
          });
      }
    });

    ffmpegProcess.on("error", (err) => {
      clearTimeout(timeout);
      completed = true;
      logger.error({ videoId, err: String(err) }, "FFmpeg process error, waiting for close event fallback");
    });

    // Suppress stderr output
    ffmpegProcess.stderr?.on("data", () => {});
  });
}

async function extractFramesWithPython(videoId: number, videoPath: string, outputDir: string): Promise<number> {
  if (!fs.existsSync(pythonFrameExtractScript)) {
    logger.error({ videoId, pythonFrameExtractScript }, "Python frame extraction script not found");
    return 0;
  }

  return new Promise((resolve) => {
    const py = spawn(pythonExecutable, [pythonFrameExtractScript, videoPath, outputDir, "--interval", "10"]);
    let stdout = "";
    let stderr = "";

    py.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    py.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    py.on("close", (code) => {
      if (code !== 0) {
        logger.error({ videoId, code, stderr }, "Python frame extraction process failed");
        resolve(0);
        return;
      }

      const parsed = parseInt(stdout.trim(), 10);
      const frameCount = Number.isNaN(parsed) ? fs.readdirSync(outputDir).filter((f) => f.endsWith(".jpg")).length : parsed;
      logger.info({ videoId, frameCount }, "Frames extracted by Python");
      resolve(frameCount);
    });

    py.on("error", (err) => {
      logger.error({ videoId, err: String(err) }, "Failed to spawn Python frame extractor");
      resolve(0);
    });
  });
}

// Process extracted frames
async function processFrames(videoId: number, frameDir: string): Promise<number> {
  const frameFiles = fs.readdirSync(frameDir)
    .filter(f => f.endsWith(".jpg"))
    .sort((a, b) => {
      const numA = parseInt(a.match(/\d+/)?.[0] || "0");
      const numB = parseInt(b.match(/\d+/)?.[0] || "0");
      return numA - numB;
    });

  let processedCount = 0;
  const persistentVideoFrameDir = path.join(resolvedFrameStorageDir, `video_${videoId}`);
  fs.mkdirSync(persistentVideoFrameDir, { recursive: true });

  for (let i = 0; i < frameFiles.length; i++) {
    try {
      const frameFile = frameFiles[i];
      const framePath = path.join(frameDir, frameFile);
      const persistentFramePath = path.join(persistentVideoFrameDir, frameFile);
      fs.copyFileSync(framePath, persistentFramePath);
      const frameBase64 = `data:image/jpeg;base64,${fs.readFileSync(persistentFramePath).toString("base64")}`;
      const timestamp = i * 10; // 10 seconds per frame

      const analysis = await analyzeFrameWithPythonOrFallback(framePath, timestamp);

      // Insert frame
      const [frame] = await db
        .insert(framesTable)
        .values({
          videoId,
          imageUrl: `/api/frames/${videoId}/${frameFile}`,
          imageBase64: frameBase64,
          timestampSeconds: timestamp,
          threatLevel: analysis.threatLevel,
          description: analysis.description,
        })
        .returning();

      // Insert detections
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

      // Create alerts for threats
      if (["high", "medium"].includes(analysis.threatLevel)) {
        await db.insert(alertsTable).values({
          frameId: frame.id,
          detectionId: null,
          threatLevel: analysis.threatLevel,
          message: `${analysis.threatLevel.toUpperCase()} threat: ${analysis.description}`,
          imageUrl: `/api/frames/${videoId}/${frameFile}`,
          resolved: false,
        });

        // Send email for high threats
        if (analysis.threatLevel === "high") {
          sendAlertEmailAsync(analysis.description).catch(() => {});
        }
      }

      processedCount++;
    } catch (err) {
      logger.error({ videoId, frameIndex: i, err: String(err) }, "Frame processing error");
    }
  }

  try {
    fs.rmSync(path.join(resolvedTempFramesDir, `video_${videoId}`), { recursive: true, force: true });
  } catch (err) {
    logger.warn({ videoId, err: String(err) }, "Unable to clean temp frame directory");
  }

  return processedCount;
}

async function analyzeFrameWithPythonOrFallback(framePath: string, timestamp: number): Promise<FrameAnalysisResult> {
  const safeFallback = (): FrameAnalysisResult => ({
    detections: [
      {
        label: "analysis_unavailable",
        action: "unavailable",
        clothingColor: null,
        confidence: 0.01,
        threatLevel: "low",
        description: "Frame analysis unavailable. Reprocess recommended.",
      },
    ],
    threatLevel: "low",
    description: "Frame analysis unavailable. Reprocess recommended.",
  });

  try {
    if (!fs.existsSync(pythonImageAnalysisScript)) {
      return safeFallback();
    }

    const providerRaw = (process.env.GENAI_PROVIDER || "both").toLowerCase();
    const provider = providerRaw === "openai" || providerRaw === "gemini" ? providerRaw : "both";
    const analysisModeRaw = (process.env.GENAI_ANALYSIS_MODE || "hybrid").toLowerCase();
    const analysisMode = analysisModeRaw === "local" || analysisModeRaw === "ai" ? analysisModeRaw : "hybrid";
    const analysisPrompt = process.env.GENAI_PROMPT ||
      "Analyze this surveillance frame. Identify people, clothing details, and whether anyone appears without a shirt (shirtless/no shirt). Provide concise risk notes.";

    const outputPath = `${framePath}.analysis.json`;

    const args = [
      pythonImageAnalysisScript,
      framePath,
      "--provider",
      provider,
      "--use-opencv",
      "--use-yolo",
      "--prompt",
      analysisPrompt,
      "--analysis-mode",
      analysisMode,
      "--output",
      outputPath,
    ];

    const exitCode = await new Promise<number>((resolve) => {
      const py = spawn(pythonExecutable, args);
      let stderr = "";
      const killTimer = setTimeout(() => {
        logger.warn({ framePath, timeoutMs: pythonFrameAnalyzeTimeoutMs }, "Python frame analysis timeout reached, killing process and using fallback");
        py.kill();
      }, pythonFrameAnalyzeTimeoutMs);

      py.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });

      py.on("close", (code) => {
        clearTimeout(killTimer);
        if (code !== 0) {
          logger.warn({ framePath, code, stderr }, "Python frame analysis failed, using fallback analysis");
        }
        resolve(code ?? 1);
      });

      py.on("error", (err) => {
        clearTimeout(killTimer);
        logger.warn({ framePath, err: String(err) }, "Python analyzer process spawn failed, using fallback analysis");
        resolve(1);
      });
    });

    if (exitCode !== 0 || !fs.existsSync(outputPath)) {
      return safeFallback();
    }

    const raw = fs.readFileSync(outputPath, "utf8");
    fs.rmSync(outputPath, { force: true });
    const parsed = JSON.parse(raw) as {
      threat_level?: ThreatLevel;
      threat_score?: number;
      analysis_summary?: string;
      local_analysis?: { threat_level?: ThreatLevel; threat_score?: number; summary?: string; inferred_action?: string };
      yolo?: { detections?: Array<{ label: string; confidence: number }> };
    };

    const localThreat = parsed.local_analysis?.threat_level || parsed.threat_level || "low";
    const frameThreat = localThreat;
    const text = parsed.analysis_summary || parsed.local_analysis?.summary || "AI analysis completed";
    const inferredAction = parsed.local_analysis?.inferred_action || "detected";
    const yoloDetections = parsed.yolo?.detections || [];

    const detections = (yoloDetections.length > 0 ? yoloDetections : [{ label: "scene", confidence: 0.7 }]).map((d) => ({
      label: d.label,
      action: inferredAction,
      clothingColor: null,
      confidence: d.confidence,
      threatLevel: frameThreat,
      description: text.slice(0, 400),
    }));

    return {
      detections,
      threatLevel: frameThreat,
      description: text.slice(0, 800),
    };
  } catch (err) {
    logger.warn({ framePath, err: String(err) }, "Error in Python frame analysis, using fallback analysis");
    return safeFallback();
  }
}

// Update video status
async function updateVideoStatus(videoId: number, status: string, frameCount: number): Promise<void> {
  await db
    .update(videosTable)
    .set({
      status,
      frameCount,
      processedAt: status === "completed" ? new Date() : undefined,
    })
    .where(eq(videosTable.id, videoId));
}

// Cleanup frame directory
function cleanupFrameDir(dirPath: string): void {
  try {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch (err) {
    logger.warn({ dirPath, err: String(err) }, "Cleanup failed");
  }
}

// Send alert email asynchronously (non-blocking)
async function sendAlertEmailAsync(description: string): Promise<void> {
  try {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: process.env.ALERT_EMAIL_TO,
      subject: "🚨 HIGH Threat Detected",
      text: `Alert: ${description}`,
    });

    logger.info("Alert email sent");
  } catch (err) {
    logger.error({ err: String(err) }, "Email send failed");
  }
}

// DELETE endpoint to delete a video and all associated data
router.delete("/videos/:id", async (req, res): Promise<void> => {
  try {
    const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const videoId = parseInt(rawId, 10);

    if (isNaN(videoId)) {
      res.status(400).json({ error: "Invalid video ID" });
      return;
    }

    const [video] = await db.select().from(videosTable).where(eq(videosTable.id, videoId));
    
    if (!video) {
      res.status(404).json({ error: "Video not found" });
      return;
    }

    // Delete video file from disk
    const videoPath = resolveVideoPath(video.filename);
    if (fs.existsSync(videoPath)) {
      try {
        fs.unlinkSync(videoPath);
        logger.info({ videoId, videoPath }, "Video file deleted");
      } catch (err) {
        logger.warn({ videoId, videoPath, err: String(err) }, "Failed to delete video file");
        // Don't fail the entire operation if file deletion fails
      }
    }

    // Get all frames for this video
    const frames = await db.select().from(framesTable).where(eq(framesTable.videoId, videoId));

    // Delete detections and alerts for each frame
    for (const frame of frames) {
      try {
        await db.delete(detectionsTable).where(eq(detectionsTable.frameId, frame.id));
        await db.delete(alertsTable).where(eq(alertsTable.frameId, frame.id));
      } catch (err) {
        logger.warn({ frameId: frame.id, err: String(err) }, "Failed to delete frame data");
      }
    }

    // Delete all frames
    try {
      await db.delete(framesTable).where(eq(framesTable.videoId, videoId));
      fs.rmSync(path.join(resolvedFrameStorageDir, `video_${videoId}`), { recursive: true, force: true });
    } catch (err) {
      logger.warn({ videoId, err: String(err) }, "Failed to delete frames");
    }

    // Delete the video record
    try {
      await db.delete(videosTable).where(eq(videosTable.id, videoId));
    } catch (err) {
      logger.error({ videoId, err: String(err) }, "Failed to delete video record");
      res.status(500).json({ error: "Failed to delete video from database: " + String(err) });
      return;
    }

    logger.info({ videoId, filename: video.originalName, framesDeleted: frames.length }, "Video deleted completely");
    res.json({ 
      message: "Video deleted successfully",
      videoId,
      deletedFrames: frames.length
    });
  } catch (err) {
    logger.error({ err: String(err) }, "Video deletion failed");
    res.status(500).json({ error: "Deletion failed: " + String(err) });
  }
});

export default router;
