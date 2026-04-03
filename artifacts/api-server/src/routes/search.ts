import { Router, type IRouter } from "express";
import { eq, ilike, or } from "drizzle-orm";
import { db, framesTable, detectionsTable } from "@workspace/db";
import { SearchDetectionsQueryParams } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/search", async (req, res): Promise<void> => {
  const parsed = SearchDetectionsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { q } = parsed.data;
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);

  const frames = await db
    .select()
    .from(framesTable)
    .where(
      or(
        ...terms.map((term) =>
          or(
            ilike(framesTable.description, `%${term}%`),
            ilike(framesTable.threatLevel, `%${term}%`)
          )
        )
      )
    )
    .limit(50);

  const detectionMatches = await db
    .select()
    .from(detectionsTable)
    .where(
      or(
        ...terms.map((term) =>
          or(
            ilike(detectionsTable.label, `%${term}%`),
            ilike(detectionsTable.action, `%${term}%`),
            ilike(detectionsTable.description, `%${term}%`),
            detectionsTable.clothingColor
              ? ilike(detectionsTable.clothingColor, `%${term}%`)
              : undefined
          )
        )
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

      const matchedTerms = terms.filter((term) => fullText.includes(term));

      return {
        frameId: frame.id,
        imageUrl: frame.imageUrl,
        description: frame.description,
        threatLevel: frame.threatLevel,
        matchedTerms,
        detections,
        createdAt: frame.createdAt,
      };
    })
  );

  const validResults = results.filter(Boolean);

  res.json({
    items: validResults,
    total: validResults.length,
    query: q,
  });
});

export default router;
