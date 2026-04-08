import { Router, type IRouter } from "express";
import { and, eq, ilike, or } from "drizzle-orm";
import { db, framesTable, detectionsTable } from "@workspace/db";
import { SearchDetectionsQueryParams } from "@workspace/api-zod";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";

const router: IRouter = Router();

const frameStorageDir = process.env.FRAME_STORAGE_DIR || path.join(process.cwd(), "frame_images");
const resolvedFrameStorageDir = path.resolve(frameStorageDir);
const pythonExecutable = process.env.PYTHON_EXECUTABLE || path.resolve(process.cwd(), "..", "..", "..", ".venv", "Scripts", "python.exe");
const pythonImageAnalysisScript = path.resolve(process.cwd(), "..", "..", "..", "python", "image_processing_ai.py");
const searchAiTimeoutMs = Number(process.env.SEARCH_AI_TIMEOUT_MS || 45000);

const STOP_WORDS = new Set(["with", "without", "the", "a", "an", "in", "on", "at", "of", "to", "for"]);

function getTermVariants(term: string): string[] {
  const normalized = term.trim().toLowerCase();
  if (!normalized) return [];

  if (normalized === "shirt") {
    return ["shirt", "shirtless", "no shirt", "topless", "bare chest", "bare-chest"];
  }

  return [normalized];
}

function resolveFrameImagePath(frame: { videoId: number; imageUrl: string; imageBase64?: string | null }): string | null {
  const filename = path.basename(frame.imageUrl || "");
  if (filename) {
    const persisted = path.join(resolvedFrameStorageDir, `video_${frame.videoId}`, filename);
    if (fs.existsSync(persisted)) {
      return persisted;
    }
  }

  if (frame.imageBase64 && frame.imageBase64.startsWith("data:image")) {
    const parts = frame.imageBase64.match(/^data:([^;]+);base64,(.*)$/);
    if (!parts || !parts[2]) return null;
    const tempPath = path.join(os.tmpdir(), `search-frame-${frame.videoId}-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`);
    fs.writeFileSync(tempPath, Buffer.from(parts[2], "base64"));
    return tempPath;
  }

  return null;
}

async function verifyFrameMatchesQueryWithAI(
  frame: { videoId: number; imageUrl: string; imageBase64?: string | null },
  rawQuery: string,
  effectiveTerms: string[]
): Promise<boolean> {
  const imagePath = resolveFrameImagePath(frame);
  if (!imagePath) return false;

  const providerRaw = (process.env.GENAI_PROVIDER || "both").toLowerCase();
  const provider = providerRaw === "openai" || providerRaw === "gemini" ? providerRaw : "both";
  const outputPath = `${imagePath}.search-ai.json`;
  const prompt = `Search query: "${rawQuery}". Determine if this surveillance frame matches the query. Focus on visual evidence only, especially clothing/shirt status. If not visible, say no match.`;

  const args = [
    pythonImageAnalysisScript,
    imagePath,
    "--provider",
    provider,
    "--use-opencv",
    "--use-yolo",
    "--analysis-mode",
    "hybrid",
    "--prompt",
    prompt,
    "--output",
    outputPath,
  ];

  const exitCode = await new Promise<number>((resolve) => {
    const py = spawn(pythonExecutable, args);
    const timer = setTimeout(() => {
      py.kill();
    }, searchAiTimeoutMs);

    py.on("close", (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });

    py.on("error", () => {
      clearTimeout(timer);
      resolve(1);
    });
  });

  if (exitCode !== 0 || !fs.existsSync(outputPath)) {
    if (imagePath.includes("search-frame-") && fs.existsSync(imagePath)) {
      fs.rmSync(imagePath, { force: true });
    }
    return false;
  }

  const raw = fs.readFileSync(outputPath, "utf8");
  fs.rmSync(outputPath, { force: true });
  if (imagePath.includes("search-frame-") && fs.existsSync(imagePath)) {
    fs.rmSync(imagePath, { force: true });
  }

  const parsed = JSON.parse(raw) as {
    analysis_summary?: string;
    results?: Array<{ analysis?: string }>;
    local_analysis?: { summary?: string };
    yolo?: { detections?: Array<{ label?: string }> };
  };

  const aiText = [
    parsed.analysis_summary || "",
    parsed.local_analysis?.summary || "",
    ...(parsed.results || []).map((r) => r.analysis || ""),
    ...((parsed.yolo?.detections || []).map((d) => d.label || "")),
  ]
    .join(" ")
    .toLowerCase();

  const queryHasWithoutShirt = rawQuery.toLowerCase().includes("without") && rawQuery.toLowerCase().includes("shirt");
  if (queryHasWithoutShirt) {
    const shirtlessSignals = ["shirtless", "no shirt", "topless", "bare chest", "bare-chest", "without shirt"];
    return shirtlessSignals.some((signal) => aiText.includes(signal));
  }

  return effectiveTerms.every((term) => {
    const variants = getTermVariants(term);
    return variants.some((variant) => aiText.includes(variant));
  });
}

router.get("/search", async (req, res): Promise<void> => {
  const parsed = SearchDetectionsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { q } = parsed.data;
  const rawTerms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const terms = rawTerms.filter((term) => !STOP_WORDS.has(term));
  const effectiveTerms = terms.length > 0 ? terms : rawTerms;

  if (effectiveTerms.length === 0) {
    res.json({ items: [], total: 0, query: q });
    return;
  }

  const frames = await db
    .select()
    .from(framesTable)
    .where(
      and(
        ...effectiveTerms.map((term) => {
          const variants = getTermVariants(term);
          return or(
            ...variants.flatMap((variant) => [
              ilike(framesTable.description, `%${variant}%`),
              ilike(framesTable.threatLevel, `%${variant}%`),
            ])
          );
        })
      )
    )
    .limit(50);

  const detectionMatches = await db
    .select()
    .from(detectionsTable)
    .where(
      and(
        ...effectiveTerms.map((term) => {
          const variants = getTermVariants(term);
          return or(
            ...variants.flatMap((variant) => [
              ilike(detectionsTable.label, `%${variant}%`),
              ilike(detectionsTable.action, `%${variant}%`),
              ilike(detectionsTable.description, `%${variant}%`),
              detectionsTable.clothingColor
                ? ilike(detectionsTable.clothingColor, `%${variant}%`)
                : undefined,
            ])
          );
        })
      )
    )
    .limit(100);

  const frameIdSet = new Set(frames.map((f) => f.id));
  for (const det of detectionMatches) {
    frameIdSet.add(det.frameId);
  }

  const allFrameIds = [...frameIdSet];
  const results = await Promise.all(
    allFrameIds.map(async (frameId) => {
      const [frame] = await db
        .select()
        .from(framesTable)
        .where(eq(framesTable.id, frameId));

      if (!frame) return null;

      const detections = await db
        .select()
        .from(detectionsTable)
        .where(eq(detectionsTable.frameId, frame.id));

      const fullText = [
        frame.description,
        frame.threatLevel,
        ...detections.map((d) => `${d.label} ${d.action} ${d.clothingColor || ""} ${d.description}`),
      ].join(" ").toLowerCase();

      const matchedTerms = effectiveTerms.filter((term) => {
        const variants = getTermVariants(term);
        return variants.some((variant) => fullText.includes(variant));
      });

      const aiMatch = await verifyFrameMatchesQueryWithAI(frame, q, effectiveTerms);

      return {
        frameId: frame.id,
        imageUrl: frame.imageUrl,
        imageBase64: frame.imageBase64,
        description: frame.description,
        threatLevel: frame.threatLevel,
        matchedTerms,
        aiMatch,
        detections,
        createdAt: frame.createdAt,
      };
    })
  );

  const validResults = results.filter((result) => {
    if (!result) return false;
    return result.aiMatch && effectiveTerms.every((term) => result.matchedTerms.includes(term));
  });

  res.json({
    items: validResults,
    total: validResults.length,
    query: q,
  });
});

export default router;
