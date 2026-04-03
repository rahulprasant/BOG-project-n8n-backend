import { Router, type IRouter } from "express";
import { eq, desc, sql } from "drizzle-orm";
import { db, detectionsTable } from "@workspace/db";
import { GetDetectionsQueryParams } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/detections", async (req, res): Promise<void> => {
  const parsed = GetDetectionsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { limit = 50, offset = 0, threatLevel } = parsed.data;

  const { and } = await import("drizzle-orm");
  const conditions = threatLevel
    ? [eq(detectionsTable.threatLevel, threatLevel)]
    : [];

  const detections = await db
    .select()
    .from(detectionsTable)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(detectionsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(detectionsTable)
    .where(conditions.length ? and(...conditions) : undefined);

  res.json({ items: detections, total: countRow?.count ?? 0 });
});

export default router;
