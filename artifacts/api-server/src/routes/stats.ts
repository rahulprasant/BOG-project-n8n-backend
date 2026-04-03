import { Router, type IRouter } from "express";
import { eq, desc, sql } from "drizzle-orm";
import { db, framesTable, detectionsTable, alertsTable, videosTable } from "@workspace/db";
import { GetRecentActivityQueryParams } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/stats", async (_req, res): Promise<void> => {
  const [{ count: totalVideos }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videosTable);
  const [{ count: totalFrames }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(framesTable);
  const [{ count: totalDetections }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(detectionsTable);
  const [{ count: totalAlerts }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(alertsTable);
  const [{ count: unresolvedAlerts }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(alertsTable)
    .where(eq(alertsTable.resolved, false));

  const [{ count: lowCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(framesTable)
    .where(eq(framesTable.threatLevel, "low"));
  const [{ count: mediumCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(framesTable)
    .where(eq(framesTable.threatLevel, "medium"));
  const [{ count: highCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(framesTable)
    .where(eq(framesTable.threatLevel, "high"));

  const recentAlerts = await db
    .select()
    .from(alertsTable)
    .where(eq(alertsTable.resolved, false))
    .orderBy(desc(alertsTable.createdAt))
    .limit(1);

  let recentThreatLevel: "normal" | "medium" | "high" = "normal";
  if (recentAlerts.length > 0) {
    const level = recentAlerts[0].threatLevel;
    if (level === "high") recentThreatLevel = "high";
    else if (level === "medium") recentThreatLevel = "medium";
  }

  res.json({
    totalVideos: totalVideos ?? 0,
    totalFrames: totalFrames ?? 0,
    totalDetections: totalDetections ?? 0,
    totalAlerts: totalAlerts ?? 0,
    unresolvedAlerts: unresolvedAlerts ?? 0,
    threatBreakdown: {
      low: lowCount ?? 0,
      medium: mediumCount ?? 0,
      high: highCount ?? 0,
    },
    recentThreatLevel,
  });
});

router.get("/stats/recent-activity", async (req, res): Promise<void> => {
  const parsed = GetRecentActivityQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { limit = 10 } = parsed.data;

  const detections = await db
    .select()
    .from(detectionsTable)
    .orderBy(desc(detectionsTable.createdAt))
    .limit(limit);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(detectionsTable);

  res.json({ items: detections, total: count ?? 0 });
});

export default router;
