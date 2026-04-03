import { useState, useRef } from "react";
import { Upload, Video, Play, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useGetVideos, useProcessVideo, getGetVideosQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { formatDistanceToNow } from "date-fns";

export default function Home() {
  const { data: videosData, isLoading } = useGetVideos({ query: { queryKey: getGetVideosQueryKey(), refetchInterval: 5000 } });
  const processVideoMutation = useProcessVideo();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append("video", file);

    try {
      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error("Upload failed");
      
      const data = await response.json();
      
      toast({
        title: "Upload Successful",
        description: "Video has been uploaded. Processing will start shortly.",
      });

      // Automatically trigger processing
      processVideoMutation.mutate({ id: data.id }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetVideosQueryKey() });
        }
      });
      
    } catch (error) {
      toast({
        title: "Upload Failed",
        description: "There was an error uploading the video.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleProcess = (id: number) => {
    processVideoMutation.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "Processing Started", description: "Video analysis initialized." });
        queryClient.invalidateQueries({ queryKey: getGetVideosQueryKey() });
      }
    });
  };

  return (
    <div className="flex flex-col gap-8 max-w-5xl mx-auto w-full">
      <section className="py-12 md:py-20 flex flex-col items-center text-center gap-6">
        <div className="inline-flex items-center justify-center p-3 bg-primary/10 rounded-full mb-4 border border-primary/20">
          <Shield className="w-12 h-12 text-primary" />
        </div>
        <h1 className="text-4xl md:text-6xl font-bold tracking-tight text-foreground uppercase font-mono">
          Global <span className="text-primary">Overwatch</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl font-mono leading-relaxed">
          AI-powered command center for real-time video surveillance analysis.
          Upload footage to detect threats, identify entities, and extract actionable intelligence.
        </p>

        <Card className="w-full max-w-md mt-8 border-dashed bg-card/30 backdrop-blur">
          <CardContent className="pt-6 pb-6 flex flex-col items-center justify-center text-center gap-4">
            <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center">
              {isUploading ? <Loader2 className="w-8 h-8 text-primary animate-spin" /> : <Upload className="w-8 h-8 text-primary" />}
            </div>
            <div>
              <h3 className="text-lg font-semibold font-mono uppercase tracking-wide">Secure Ingestion</h3>
              <p className="text-sm text-muted-foreground mt-1">Upload MP4, AVI, or MOV files for AI analysis</p>
            </div>
            
            <input 
              type="file" 
              accept="video/*" 
              className="hidden" 
              ref={fileInputRef}
              onChange={handleUpload}
              disabled={isUploading}
            />
            
            <Button 
              size="lg" 
              className="w-full mt-2 uppercase tracking-widest font-mono" 
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
            >
              {isUploading ? "UPLOADING DATA..." : "SELECT FOOTAGE"}
            </Button>
          </CardContent>
        </Card>
      </section>

      <section>
        <div className="flex items-center justify-between mb-6 border-b border-border pb-4">
          <h2 className="text-2xl font-bold uppercase tracking-wider font-mono">Archive Feed</h2>
          <Badge variant="outline" className="font-mono">{videosData?.total || 0} Records</Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {isLoading ? (
            Array(4).fill(0).map((_, i) => (
              <Card key={i} className="h-32 animate-pulse bg-card/50" />
            ))
          ) : videosData?.items?.length === 0 ? (
            <div className="col-span-full py-12 text-center text-muted-foreground font-mono">
              NO RECORDS FOUND IN ARCHIVE
            </div>
          ) : (
            videosData?.items?.map((video) => (
              <Card key={video.id} className="bg-card/50 hover:bg-card transition-colors border-border/50">
                <CardContent className="p-4 flex items-center gap-4">
                  <div className="w-12 h-12 bg-secondary rounded flex items-center justify-center shrink-0 border border-border">
                    <Video className="w-6 h-6 text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-semibold text-sm truncate font-mono" title={video.originalName}>
                      {video.originalName}
                    </h4>
                    <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground font-mono">
                      <span>{formatDistanceToNow(new Date(video.uploadedAt), { addSuffix: true })}</span>
                      <span className="flex items-center gap-1">
                        {video.status === 'completed' && <CheckCircle className="w-3 h-3 text-emerald-500" />}
                        {video.status === 'processing' && <Loader2 className="w-3 h-3 text-amber-500 animate-spin" />}
                        {video.status === 'failed' && <AlertCircle className="w-3 h-3 text-destructive" />}
                        {video.status === 'uploaded' && <Upload className="w-3 h-3 text-blue-500" />}
                        <span className="uppercase tracking-wider">{video.status}</span>
                      </span>
                    </div>
                  </div>
                  {video.status === 'uploaded' && (
                    <Button 
                      size="sm" 
                      variant="outline" 
                      className="shrink-0 font-mono text-xs uppercase"
                      onClick={() => handleProcess(video.id)}
                      disabled={processVideoMutation.isPending}
                    >
                      <Play className="w-3 h-3 mr-2" /> Process
                    </Button>
                  )}
                  {video.status === 'completed' && (
                    <Button size="sm" variant="secondary" className="shrink-0 font-mono text-xs uppercase" asChild>
                      <a href={`/history?videoId=${video.id}`}>View Logs</a>
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

// Temporary inline shield icon to fix import
function Shield(props: any) {
  return <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinelinejoin="round" {...props}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>;
}
