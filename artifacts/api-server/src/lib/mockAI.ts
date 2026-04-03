import { logger } from "./logger";

export type ThreatLevel = "low" | "medium" | "high";

export interface DetectionResult {
  label: string;
  action: string;
  clothingColor: string | null;
  confidence: number;
  threatLevel: ThreatLevel;
  description: string;
}

export interface FrameAnalysisResult {
  detections: DetectionResult[];
  threatLevel: ThreatLevel;
  description: string;
}

const ACTIONS = [
  { action: "walking", threat: "low" as ThreatLevel, weight: 40 },
  { action: "standing", threat: "low" as ThreatLevel, weight: 30 },
  { action: "running", threat: "medium" as ThreatLevel, weight: 10 },
  { action: "sitting", threat: "low" as ThreatLevel, weight: 15 },
  { action: "fighting", threat: "high" as ThreatLevel, weight: 2 },
  { action: "suspicious activity", threat: "high" as ThreatLevel, weight: 1 },
  { action: "loitering", threat: "medium" as ThreatLevel, weight: 5 },
  { action: "climbing", threat: "medium" as ThreatLevel, weight: 3 },
  { action: "carrying a bag", threat: "low" as ThreatLevel, weight: 10 },
  { action: "using a phone", threat: "low" as ThreatLevel, weight: 8 },
];

const COLORS = ["red", "blue", "black", "white", "green", "yellow", "gray", "orange", "purple", null];
const LABELS = ["person", "group of people", "security guard", "vehicle", "unidentified individual"];

const DESCRIPTIONS_BY_THREAT: Record<ThreatLevel, string[]> = {
  low: [
    "Normal activity detected. Individual appears to be going about their day.",
    "Person observed walking through the area without unusual behavior.",
    "Subject is stationary — no signs of suspicious activity.",
    "Individual carrying belongings, appears to be a regular visitor.",
  ],
  medium: [
    "Unusual movement pattern detected. Monitoring recommended.",
    "Subject has been observed loitering in the area for an extended period.",
    "Individual is running — could indicate urgency or attempted escape.",
    "Suspicious behavior detected. Camera is tracking the subject.",
  ],
  high: [
    "ALERT: Physical altercation detected between multiple individuals.",
    "ALERT: Suspicious activity — possible break-in attempt detected.",
    "CRITICAL: Violent behavior observed. Immediate response required.",
    "ALERT: Unauthorized access attempt detected in restricted area.",
  ],
};

function weightedRandom<T>(items: Array<{ weight: number } & T>): T {
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  let random = Math.random() * totalWeight;
  for (const item of items) {
    random -= item.weight;
    if (random <= 0) {
      return item;
    }
  }
  return items[items.length - 1];
}

function randomChoice<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function calcFrameThreat(detections: DetectionResult[]): ThreatLevel {
  if (detections.some((d) => d.threatLevel === "high")) return "high";
  if (detections.some((d) => d.threatLevel === "medium")) return "medium";
  return "low";
}

export function analyzeFrame(timestampSeconds: number): FrameAnalysisResult {
  const numDetections = Math.floor(Math.random() * 3) + 1;
  const detections: DetectionResult[] = [];

  for (let i = 0; i < numDetections; i++) {
    const actionEntry = weightedRandom(ACTIONS);
    const color = randomChoice(COLORS);
    const label = randomChoice(LABELS);
    const confidence = 0.65 + Math.random() * 0.3;

    const descriptionList = DESCRIPTIONS_BY_THREAT[actionEntry.threat];
    const description = randomChoice(descriptionList);

    detections.push({
      label,
      action: actionEntry.action,
      clothingColor: color,
      confidence: Math.round(confidence * 100) / 100,
      threatLevel: actionEntry.threat,
      description,
    });
  }

  const frameThreat = calcFrameThreat(detections);
  const descList = DESCRIPTIONS_BY_THREAT[frameThreat];
  const frameDescription = randomChoice(descList);

  logger.debug({ timestampSeconds, frameThreat, detections: detections.length }, "Frame analyzed");

  return {
    detections,
    threatLevel: frameThreat,
    description: frameDescription,
  };
}

export function generateFrameImageUrl(videoId: number, timestamp: number): string {
  const seed = videoId * 1000 + Math.floor(timestamp);
  return `https://picsum.photos/seed/${seed}/640/360`;
}
