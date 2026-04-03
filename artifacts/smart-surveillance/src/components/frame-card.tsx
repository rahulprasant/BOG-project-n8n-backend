import { Frame, Detection } from "@workspace/api-client-react";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDistanceToNow } from "date-fns";
import { Shield, Eye, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

interface FrameCardProps {
  frame?: Frame;
  detection?: Detection;
  showDetectionsList?: boolean;
}

export function ThreatBadge({ level, className }: { level: "low" | "medium" | "high", className?: string }) {
  const colors = {
    low: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
    medium: "bg-amber-500/10 text-amber-500 border-amber-500/20",
    high: "bg-red-500/10 text-red-500 border-red-500/20",
  };

  return (
    <Badge variant="outline" className={cn("uppercase tracking-wider font-mono text-[10px] px-2 py-0.5", colors[level], className)}>
      {level} Threat
    </Badge>
  );
}

export function FrameCard({ frame, detection, showDetectionsList = false }: FrameCardProps) {
  if (!frame && !detection) return null;

  const imageUrl = frame?.imageUrl || (detection as any)?.frame?.imageUrl || "/placeholder.jpg"; // Handle detection without populated frame locally if needed
  const threatLevel = frame?.threatLevel || detection?.threatLevel || "low";
  const description = frame?.description || detection?.description || "";
  const timestamp = frame?.createdAt || detection?.createdAt;
  const detections = frame?.detections || (detection ? [detection] : []);

  return (
    <Card className="overflow-hidden border-border bg-card/50 backdrop-blur-sm group flex flex-col h-full">
      <div className="relative aspect-video overflow-hidden bg-black/50 border-b border-border">
        {imageUrl ? (
          <img 
            src={imageUrl} 
            alt="Surveillance frame" 
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            onError={(e) => {
              (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1557597774-9d273605dfa9?q=80&w=2000&auto=format&fit=crop";
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground font-mono text-xs">
            NO SIGNAL
          </div>
        )}
        
        {/* Tactical UI Overlay */}
        <div className="absolute inset-0 pointer-events-none border-[1px] border-primary/20 m-2" />
        <div className="absolute top-2 left-2 pointer-events-none w-4 h-4 border-t-2 border-l-2 border-primary/50" />
        <div className="absolute top-2 right-2 pointer-events-none w-4 h-4 border-t-2 border-r-2 border-primary/50" />
        <div className="absolute bottom-2 left-2 pointer-events-none w-4 h-4 border-b-2 border-l-2 border-primary/50" />
        <div className="absolute bottom-2 right-2 pointer-events-none w-4 h-4 border-b-2 border-r-2 border-primary/50" />

        <div className="absolute top-3 right-3 flex gap-2">
          <ThreatBadge level={threatLevel as any} />
        </div>

        <div className="absolute bottom-3 left-3 flex items-center gap-1.5 text-white/80 bg-black/60 px-2 py-1 rounded text-xs font-mono backdrop-blur-md border border-white/10">
          <Clock className="w-3 h-3" />
          {timestamp ? formatDistanceToNow(new Date(timestamp), { addSuffix: true }) : "Unknown time"}
        </div>
      </div>

      <CardContent className="p-4 flex-1 flex flex-col gap-3">
        <p className="text-sm text-foreground leading-relaxed line-clamp-2 font-mono">
          {description}
        </p>

        {showDetectionsList && detections.length > 0 && (
          <div className="mt-auto pt-3 border-t border-border/50">
            <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider mb-2 font-semibold">
              <Eye className="w-3 h-3" />
              Detected Entities ({detections.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {detections.slice(0, 3).map((d) => (
                <span key={d.id} className="text-[10px] px-1.5 py-0.5 bg-secondary text-secondary-foreground rounded font-mono border border-border">
                  {d.label} {(d.confidence * 100).toFixed(0)}%
                </span>
              ))}
              {detections.length > 3 && (
                <span className="text-[10px] px-1.5 py-0.5 bg-secondary text-secondary-foreground rounded font-mono border border-border">
                  +{detections.length - 3} more
                </span>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
