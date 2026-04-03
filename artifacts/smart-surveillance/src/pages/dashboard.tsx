import { useGetStats, useGetFrames, getGetStatsQueryKey, getGetFramesQueryKey, useHealthCheck, getHealthCheckQueryKey, useGetRecentActivity, getGetRecentActivityQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Activity, AlertTriangle, Eye, FileVideo, ShieldAlert, BarChart, Server, ActivitySquare } from "lucide-react";
import { FrameCard } from "@/components/frame-card";
import { formatDistanceToNow } from "date-fns";

export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useGetStats({ 
    query: { queryKey: getGetStatsQueryKey(), refetchInterval: 5000 } 
  });
  
  const { data: framesData, isLoading: framesLoading } = useGetFrames(
    { limit: 6 },
    { query: { queryKey: getGetFramesQueryKey({ limit: 6 }), refetchInterval: 5000 } }
  );

  const { data: health } = useHealthCheck({
    query: { queryKey: getHealthCheckQueryKey(), refetchInterval: 30000 }
  });

  const { data: recentActivity } = useGetRecentActivity(
    { limit: 5 },
    { query: { queryKey: getGetRecentActivityQueryKey({ limit: 5 }), refetchInterval: 5000 } }
  );

  const StatCard = ({ title, value, icon: Icon, desc, className }: any) => (
    <Card className={`bg-card/50 border-border/50 backdrop-blur ${className}`}>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground uppercase font-mono tracking-wider">{title}</CardTitle>
        <Icon className="w-4 h-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-bold font-mono">{statsLoading ? "-" : value}</div>
        {desc && <p className="text-xs text-muted-foreground mt-1 font-mono uppercase">{desc}</p>}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold font-mono uppercase tracking-wider text-foreground">Tactical Overview</h1>
          <p className="text-muted-foreground font-mono text-sm mt-1">System metrics and recent anomalies.</p>
        </div>
        <div className="flex items-center gap-2 bg-secondary/50 px-3 py-1.5 rounded border border-border">
          <div className={`w-2 h-2 rounded-full ${health?.status === "ok" ? "bg-emerald-500 animate-pulse" : "bg-red-500"}`} />
          <span className={`text-xs font-mono uppercase tracking-widest ${health?.status === "ok" ? "text-emerald-500" : "text-red-500"}`}>
            System {health?.status === "ok" ? "Online" : "Offline"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard 
          title="Total Processed" 
          value={stats?.totalVideos || 0} 
          icon={FileVideo} 
          desc="Video Archives"
        />
        <StatCard 
          title="Frames Analyzed" 
          value={(stats?.totalFrames || 0).toLocaleString()} 
          icon={Activity} 
          desc="Extracted Context"
        />
        <StatCard 
          title="Entities Detected" 
          value={(stats?.totalDetections || 0).toLocaleString()} 
          icon={Eye} 
          desc="Objects & Persons"
        />
        <StatCard 
          title="Active Alerts" 
          value={stats?.unresolvedAlerts || 0} 
          icon={AlertTriangle} 
          desc="Requires Attention"
          className={stats?.unresolvedAlerts && stats.unresolvedAlerts > 0 ? "border-destructive/50 bg-destructive/5" : ""}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <h2 className="text-lg font-semibold font-mono uppercase tracking-wide flex items-center gap-2">
              <Eye className="w-5 h-5 text-primary" /> Recent Intercepts
            </h2>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {framesLoading ? (
              Array(4).fill(0).map((_, i) => <Card key={i} className="h-64 animate-pulse bg-card/50" />)
            ) : framesData?.items?.length === 0 ? (
              <div className="col-span-2 py-12 text-center text-muted-foreground font-mono uppercase border border-dashed border-border rounded-lg">
                No recent activity
              </div>
            ) : (
              framesData?.items?.map((frame) => (
                <FrameCard key={frame.id} frame={frame} showDetectionsList />
              ))
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <h2 className="text-lg font-semibold font-mono uppercase tracking-wide flex items-center gap-2">
              <BarChart className="w-5 h-5 text-primary" /> Threat Matrix
            </h2>
          </div>
          
          <Card className="bg-card/50 border-border/50">
            <CardContent className="p-6">
              <div className="space-y-6">
                <div>
                  <div className="flex justify-between text-sm mb-1 font-mono uppercase">
                    <span className="text-red-500">High Severity</span>
                    <span>{stats?.threatBreakdown?.high || 0}</span>
                  </div>
                  <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                    <div className="bg-red-500 h-full" style={{ width: `${Math.min(100, ((stats?.threatBreakdown?.high || 0) / Math.max(1, stats?.totalDetections || 1)) * 100)}%` }} />
                  </div>
                </div>
                
                <div>
                  <div className="flex justify-between text-sm mb-1 font-mono uppercase">
                    <span className="text-amber-500">Medium Severity</span>
                    <span>{stats?.threatBreakdown?.medium || 0}</span>
                  </div>
                  <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                    <div className="bg-amber-500 h-full" style={{ width: `${Math.min(100, ((stats?.threatBreakdown?.medium || 0) / Math.max(1, stats?.totalDetections || 1)) * 100)}%` }} />
                  </div>
                </div>
                
                <div>
                  <div className="flex justify-between text-sm mb-1 font-mono uppercase">
                    <span className="text-emerald-500">Low Severity</span>
                    <span>{stats?.threatBreakdown?.low || 0}</span>
                  </div>
                  <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                    <div className="bg-emerald-500 h-full" style={{ width: `${Math.min(100, ((stats?.threatBreakdown?.low || 0) / Math.max(1, stats?.totalDetections || 1)) * 100)}%` }} />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card/50 border-border/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground uppercase font-mono tracking-wider flex items-center gap-2">
                <ActivitySquare className="w-4 h-4" /> Activity Feed
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {recentActivity?.items?.map((activity: any, i: number) => (
                  <div key={i} className="flex gap-3">
                    <div className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${activity.threatLevel === 'high' ? 'bg-red-500' : activity.threatLevel === 'medium' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                    <div>
                      <p className="text-sm font-mono leading-tight">{activity.description || `New detection: ${activity.label}`}</p>
                      <p className="text-xs text-muted-foreground font-mono mt-1 uppercase">
                        {formatDistanceToNow(new Date(activity.createdAt), { addSuffix: true })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="bg-primary/5 border-primary/20">
            <CardContent className="p-6 flex items-start gap-4">
              <ShieldAlert className="w-8 h-8 text-primary shrink-0" />
              <div>
                <h3 className="font-mono uppercase font-bold text-primary mb-1">System Status</h3>
                <p className="text-sm font-mono text-muted-foreground leading-relaxed">
                  Surveillance nodes active. AI analysis engine running at optimal capacity. Recent threat level is <span className="text-foreground font-bold uppercase">{stats?.recentThreatLevel || "NORMAL"}</span>.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
