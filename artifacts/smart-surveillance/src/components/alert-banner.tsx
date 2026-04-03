import { AlertTriangle, X } from "lucide-react";
import { Alert } from "@workspace/api-client-react";
import { useResolveAlert, getGetAlertsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";

interface AlertBannerProps {
  alerts: Alert[];
}

export function AlertBanner({ alerts }: AlertBannerProps) {
  const resolveAlert = useResolveAlert();
  const queryClient = useQueryClient();

  const handleResolveAll = () => {
    alerts.forEach((alert) => {
      resolveAlert.mutate({ id: alert.id }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetAlertsQueryKey({ resolved: false }) });
          queryClient.invalidateQueries({ queryKey: getGetAlertsQueryKey() });
        }
      });
    });
  };

  return (
    <div className="bg-destructive/10 border-b border-destructive/20 text-destructive-foreground px-4 py-3 flex items-center justify-between sticky top-0 z-50 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <div className="bg-destructive p-1.5 rounded-full text-destructive-foreground animate-pulse">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div>
          <p className="font-bold text-sm tracking-wide uppercase text-destructive">
            CRITICAL THREAT DETECTED ({alerts.length})
          </p>
          <p className="text-xs text-destructive/80 font-mono">
            {alerts[0]?.message} {alerts.length > 1 && `and ${alerts.length - 1} more`}
          </p>
        </div>
      </div>
      <Button 
        variant="outline" 
        size="sm" 
        className="border-destructive/30 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors text-xs uppercase tracking-wider h-8"
        onClick={handleResolveAll}
        disabled={resolveAlert.isPending}
      >
        Acknowledge All
      </Button>
    </div>
  );
}
