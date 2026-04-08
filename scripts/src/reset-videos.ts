import { db, videosTable, framesTable, detectionsTable, alertsTable } from "../../lib/db/src/index.js";
import { eq } from "drizzle-orm";

async function resetStuckVideos() {
  try {
    console.log("🔍 Finding stuck videos...");
    const stuck = await db
      .select()
      .from(videosTable)
      .where(eq(videosTable.status, "processing"));

    if (stuck.length === 0) {
      console.log("✅ No stuck videos found!");
      return;
    }

    console.log(`📌 Found ${stuck.length} stuck videos:`);
    stuck.forEach((v) => {
      console.log(`  - ID: ${v.id}, File: ${v.originalName}, Status: ${v.status}`);
    });

    console.log("\n🧹 Resetting to 'uploaded' status...");
    
    // Reset each stuck video
    for (const video of stuck) {
      // Clean up associated frames, detections, alerts
      const frames = await db
        .select()
        .from(framesTable)
        .where(eq(framesTable.videoId, video.id));

      for (const frame of frames) {
        await db.delete(detectionsTable).where(eq(detectionsTable.frameId, frame.id));
        await db.delete(alertsTable).where(eq(alertsTable.frameId, frame.id));
      }

      await db.delete(framesTable).where(eq(framesTable.videoId, video.id));

      // Reset video
      await db
        .update(videosTable)
        .set({ status: "uploaded", frameCount: null, processedAt: null })
        .where(eq(videosTable.id, video.id));

      console.log(`✅ Reset video ${video.id} - removed ${frames.length} frames`);
    }

    console.log("\n✨ All stuck videos reset successfully!");
    console.log("You can now re-process them from the dashboard.\n");
  } catch (err) {
    console.error("❌ Error during reset:", err);
    process.exit(1);
  }
}

resetStuckVideos().then(() => process.exit(0));
