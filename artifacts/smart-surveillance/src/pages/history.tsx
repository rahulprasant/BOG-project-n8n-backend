import { useState } from "react";
import { useGetFrames, getGetFramesQueryKey } from "@workspace/api-client-react";
import { FrameCard } from "@/components/frame-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Filter, Database } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function History() {
  const [threatLevel, setThreatLevel] = useState<string>("all");
  const [limit, setLimit] = useState(20);

  const { data, isLoading } = useGetFrames(
    { limit },
    { query: { queryKey: getGetFramesQueryKey({ limit }), refetchInterval: 10000 } }
  );

  const filteredFrames = data?.items?.filter(frame => 
    threatLevel === "all" ? true : frame.threatLevel === threatLevel
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-bold font-mono uppercase tracking-wider flex items-center gap-2">
            <Database className="w-6 h-6 text-primary" /> Master Log Archive
          </h1>
          <p className="text-muted-foreground font-mono text-sm mt-1">Comprehensive historical record of all processed intercepts.</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-secondary/50 border border-border px-3 py-1.5 rounded-md">
            <Filter className="w-4 h-4 text-muted-foreground" />
            <Select value={threatLevel} onValueChange={setThreatLevel}>
              <SelectTrigger className="w-[140px] h-8 border-0 bg-transparent shadow-none font-mono uppercase text-xs focus:ring-0 p-0 gap-2">
                <SelectValue placeholder="Threat Level" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="font-mono text-xs uppercase">All Levels</SelectItem>
                <SelectItem value="high" className="font-mono text-xs uppercase text-red-500">High Threat</SelectItem>
                <SelectItem value="medium" className="font-mono text-xs uppercase text-amber-500">Medium Threat</SelectItem>
                <SelectItem value="low" className="font-mono text-xs uppercase text-emerald-500">Low Threat</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array(8).fill(0).map((_, i) => (
            <div key={i} className="h-64 rounded-lg bg-card/50 border border-border/50 animate-pulse" />
          ))}
        </div>
      ) : filteredFrames?.length === 0 ? (
        <div className="py-20 flex flex-col items-center justify-center border border-dashed border-border rounded-lg bg-card/30">
          <Database className="w-12 h-12 text-muted-foreground mb-4 opacity-20" />
          <h3 className="font-mono uppercase text-lg font-bold text-muted-foreground">No Records Found</h3>
          <p className="font-mono text-sm text-muted-foreground/60 mt-1">Adjust filters or await new intelligence data.</p>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredFrames?.map(frame => (
              <FrameCard key={frame.id} frame={frame} showDetectionsList />
            ))}
          </div>
          
          {data?.total && data.total > limit && (
            <div className="flex justify-center pt-4">
              <Button 
                variant="outline" 
                className="font-mono uppercase tracking-widest border-primary/30 text-primary hover:bg-primary/10"
                onClick={() => setLimit(prev => prev + 20)}
              >
                Load Older Records
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
