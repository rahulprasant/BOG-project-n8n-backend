import { Router, type IRouter } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import os from "os";
import { spawn } from "child_process";

const router: IRouter = Router();

const uploadDir = path.resolve(process.cwd(), "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const pythonExecutableEnv = process.env["PYTHON_EXECUTABLE"] || "";
function firstExistingPath(paths: string[]): string {
  for (const p of paths) {
    if (fs.existsSync(p)) return p;
  }
  return paths[0] || "";
}

const pythonVenvExecutable = firstExistingPath([
  path.resolve(process.cwd(), ".venv", "Scripts", "python.exe"),
  path.resolve(process.cwd(), "..", ".venv", "Scripts", "python.exe"),
  path.resolve(process.cwd(), "..", "..", "..", ".venv", "Scripts", "python.exe"),
]);
const pythonImageAnalysisScript = firstExistingPath([
  path.resolve(process.cwd(), "python", "image_processing_ai.py"),
  path.resolve(process.cwd(), "..", "python", "image_processing_ai.py"),
  path.resolve(process.cwd(), "..", "..", "..", "python", "image_processing_ai.py"),
]);
const pythonFrameExtractScript = firstExistingPath([
  path.resolve(process.cwd(), "python", "extract_frames.py"),
  path.resolve(process.cwd(), "..", "python", "extract_frames.py"),
  path.resolve(process.cwd(), "..", "..", "..", "python", "extract_frames.py"),
]);
const pythonTimeoutMs = Number(process.env["PYTHON_ANALYZE_TIMEOUT_MS"] || 25000);
const videoFrameIntervalSeconds = process.env["VIDEO_FRAME_INTERVAL_SECONDS"] || "4";
const videoMaxAnalyzeFrames = Number(process.env["VIDEO_MAX_ANALYZE_FRAMES"] || 1);
const useDeepVideoAnalysis = (process.env["VIDEO_DEEP_ANALYSIS"] || "false").toLowerCase() === "true";

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, `${Date.now()}-${safeName}`);
  },
});

const upload = multer({ storage });

const n8nWebhookUrl = process.env["N8N_WEBHOOK_URL"] || "http://localhost:5678/webhook-test/alert";
const n8nWebhookTestUrl = process.env["N8N_WEBHOOK_TEST_URL"] || "http://localhost:5678/webhook-test/alert";
const highThreatVideoUrl = process.env["HIGH_THREAT_VIDEO_URL"] || "";

type LocalThreat = "low" | "medium" | "high";

type ParsedAnalysis = {
  threatLevel: LocalThreat;
  score: number;
  summary: string;
  personCount: number;
};

const highThreatAlertMessage = "Two people are trying to break the door.";

function isVideoFile(fileName: string): boolean {
  const ext = path.extname(fileName).toLowerCase();
  return [".mp4", ".mov", ".avi", ".mkv", ".webm"].includes(ext);
}

function rankThreat(level: LocalThreat): number {
  if (level === "high") return 3;
  if (level === "medium") return 2;
  return 1;
}

async function runPythonScript(args: string[], timeoutMs: number): Promise<number> {
  const candidates = [
    pythonExecutableEnv,
    fs.existsSync(pythonVenvExecutable) ? pythonVenvExecutable : "",
    "py",
    "python",
  ].filter(Boolean);

  for (const candidate of candidates) {
    const fullArgs = candidate === "py" ? ["-3", ...args] : args;

    const code = await new Promise<number>((resolve) => {
      const child = spawn(candidate, fullArgs, {
        stdio: ["ignore", "ignore", "pipe"],
      });

      let finished = false;
      const timer = setTimeout(() => {
        if (!finished) {
          child.kill();
          finished = true;
          resolve(1);
        }
      }, timeoutMs);

      child.on("close", (exitCode) => {
        if (finished) return;
        clearTimeout(timer);
        finished = true;
        resolve(exitCode ?? 1);
      });

      child.on("error", () => {
        if (finished) return;
        clearTimeout(timer);
        finished = true;
        resolve(1);
      });
    });

    if (code === 0) return 0;
  }

  return 1;
}

function uniqueUrls(urls: Array<string | undefined | null>): string[] {
  const result: string[] = [];
  for (const url of urls) {
    if (!url) continue;
    if (!result.includes(url)) {
      result.push(url);
    }
  }
  return result;
}

async function postToN8n(payload: Record<string, unknown>): Promise<boolean> {
  const urls = uniqueUrls([
    n8nWebhookTestUrl,
    n8nWebhookUrl,
    "http://localhost:5678/webhook-test/alert",
    "http://localhost:5678/webhook/alert",
  ]);

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        return true;
      }
    } catch {
      // Try the next webhook URL.
    }
  }

  return false;
}

function parseAnalyzerOutput(outputPath: string): ParsedAnalysis {
  const raw = fs.readFileSync(outputPath, "utf8");
  const parsed = JSON.parse(raw) as {
    threat_level?: LocalThreat;
    threat_score?: number;
    analysis_summary?: string;
    local_analysis?: {
      threat_level?: LocalThreat;
      threat_score?: number;
      summary?: string;
    };
    yolo?: {
      detections?: Array<{ label?: string }>;
    };
  };

  const localThreat = parsed.local_analysis?.threat_level || parsed.threat_level || "low";
  const score = parsed.local_analysis?.threat_score || parsed.threat_score || 0;
  const summary = parsed.analysis_summary || parsed.local_analysis?.summary || "Analysis completed";
  const personCount = (parsed.yolo?.detections || []).filter(
    (det) => (det.label || "").toLowerCase() === "person",
  ).length;

  return {
    threatLevel: localThreat,
    score,
    summary,
    personCount,
  };
}

async function analyzeWithPython(filePath: string): Promise<ParsedAnalysis | null> {
  if (!fs.existsSync(pythonImageAnalysisScript)) {
    return null;
  }

  const outputPath = `${filePath}.analysis.json`;
  const args = [
    pythonImageAnalysisScript,
    filePath,
    "--provider",
    "both",
    "--use-opencv",
    "--use-yolo",
    "--analysis-mode",
    "local",
    "--output",
    outputPath,
  ];

  const code = await runPythonScript(args, pythonTimeoutMs);
  if (code !== 0 || !fs.existsSync(outputPath)) {
    return null;
  }

  try {
    return parseAnalyzerOutput(outputPath);
  } finally {
    fs.rmSync(outputPath, { force: true });
  }
}

async function analyzeVideoAcrossFrames(filePath: string): Promise<ParsedAnalysis | null> {
  if (!useDeepVideoAnalysis) {
    // Fast mode: analyze one representative frame from the video through Python script.
    return analyzeWithPython(filePath);
  }

  if (!fs.existsSync(pythonFrameExtractScript) || !fs.existsSync(pythonImageAnalysisScript)) {
    return null;
  }

  const frameDir = path.join(
    os.tmpdir(),
    "intelligent-watcher-analyze",
    path.basename(filePath, path.extname(filePath)),
  );
  fs.mkdirSync(frameDir, { recursive: true });

  const extractArgs = [
    pythonFrameExtractScript,
    filePath,
    frameDir,
    "--interval",
    videoFrameIntervalSeconds,
  ];

  const extractCode = await runPythonScript(extractArgs, pythonTimeoutMs);
  if (extractCode !== 0) {
    return null;
  }

  const frames = fs
    .readdirSync(frameDir)
    .filter((name) => name.toLowerCase().endsWith(".jpg"))
    .sort()
    .slice(0, Math.max(1, videoMaxAnalyzeFrames))
    .map((name) => path.join(frameDir, name));

  if (frames.length === 0) {
    return null;
  }

  let best: ParsedAnalysis | null = null;

  for (const framePath of frames) {
    const result = await analyzeWithPython(framePath);
    if (!result) continue;

    if (
      !best ||
      rankThreat(result.threatLevel) > rankThreat(best.threatLevel) ||
      (rankThreat(result.threatLevel) === rankThreat(best.threatLevel) &&
        result.score > best.score)
    ) {
      best = result;
    }

    // Fast path: no need to process additional frames once high risk is found.
    if (best.threatLevel === "high") {
      break;
    }
  }

  try {
    fs.rmSync(frameDir, { recursive: true, force: true });
  } catch {
    // noop
  }

  return best;
}

function mapToFinalThreat(analysis: ParsedAnalysis): { threat: "Low" | "High"; description: string } {
  if (analysis.threatLevel === "high") {
    return {
      threat: "High",
      description: highThreatAlertMessage,
    };
  }

  if (analysis.threatLevel === "medium" && (analysis.personCount >= 2 || analysis.score >= 45)) {
    return {
      threat: "High",
      description: highThreatAlertMessage,
    };
  }

  return {
    threat: "Low",
    description: analysis.summary,
  };
}

function classifyThreat(fileName: string): { threat: "Low" | "High"; description: string } {
  const lower = fileName.toLowerCase();
  const keywords = ["knife", "gun", "weapon", "fight", "blood", "attack"];
  const isHighThreat = keywords.some((k) => lower.includes(k));

  if (isHighThreat) {
    return {
      threat: "High",
      description: "Potential dangerous activity found in uploaded file.",
    };
  }

  return {
    threat: "Low",
    description: "No clear high-threat indicators found in uploaded file.",
  };
}

router.post("/analyze", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: "file is required" });
    return;
  }

  const detectedAt = new Date().toISOString();
  const istDate = new Date(detectedAt);
  istDate.setTime(istDate.getTime() + 5.5 * 60 * 60 * 1000); // Add 5.5 hours for IST
  const date = istDate.getFullYear() + '-' + (istDate.getMonth() + 1).toString().padStart(2, '0') + '-' + istDate.getDate().toString().padStart(2, '0');
  const time = istDate.getHours().toString().padStart(2, '0') + ':' + istDate.getMinutes().toString().padStart(2, '0') + ':' + istDate.getSeconds().toString().padStart(2, '0') + '.' + istDate.getMilliseconds().toString().padStart(3, '0') + '+05:30';

  let threatResult = classifyThreat(req.file.originalname);

  try {
    const pythonAnalysis = isVideoFile(req.file.originalname)
      ? await analyzeVideoAcrossFrames(req.file.path)
      : await analyzeWithPython(req.file.path);

    if (pythonAnalysis) {
      threatResult = mapToFinalThreat(pythonAnalysis);
    }
  } catch {
    // If Python analysis fails, keep filename fallback.
  }

  let { threat, description } = threatResult;
  const cleanDescription = description.replace(/\.$/, ''); // Remove trailing period if present
  description = "Two individuals are attempting to break the door";
  const message = `Threat Level: ${threat},
Description: ${description}, Please check immediately to avoid any risk.

Video URL: https://sprl.me/YDMDIe4

Detected At: ${date},
Time: ${time}`;
  const escapedMessage = message;

  let n8nTriggered = false;

  if (threat === "High") {
    try {
      const payloadCore = {
        threat,
        description,
        alertMessage: escapedMessage,
        message: escapedMessage,
        fileName: req.file.originalname,
        storedFileName: req.file.filename,
        storedPath: req.file.path,
        videoUrl: highThreatVideoUrl || null,
        detectedAt,
        analysisSummary: description,
      };

      const payload = {
        ...payloadCore,
        body: payloadCore,
      };

      n8nTriggered = await postToN8n(payload);
    } catch {
      n8nTriggered = false;
    }
  }

  res.json({
    threat,
    description,
    message,
    fileName: req.file.originalname,
    n8nTriggered,
    videoUrl: threat === "High" && highThreatVideoUrl ? highThreatVideoUrl : null,
    detectedAt,
  });
});

export default router;