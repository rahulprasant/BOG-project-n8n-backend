import { Link, useLocation } from "wouter";
import { Shield, Activity, Search, History, Bell, Menu, X } from "lucide-react";
import { useGetAlerts } from "@workspace/api-client-react";
import { getGetAlertsQueryKey } from "@workspace/api-client-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { AlertBanner } from "./alert-banner";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { data: alertsData } = useGetAlerts(
    { resolved: false },
    { query: { queryKey: getGetAlertsQueryKey({ resolved: false }), refetchInterval: 5000 } }
  );

  const unresolvedHighAlerts = alertsData?.items?.filter(a => a.threatLevel === "high") || [];

  const navItems = [
    { href: "/", label: "Command Center", icon: Shield },
    { href: "/dashboard", label: "Dashboard", icon: Activity },
    { href: "/search", label: "Intelligence", icon: Search },
    { href: "/history", label: "History logs", icon: History },
  ];

  return (
    <div className="min-h-[100dvh] flex flex-col bg-background text-foreground dark">
      {unresolvedHighAlerts.length > 0 && (
        <AlertBanner alerts={unresolvedHighAlerts} />
      )}
      
      <header className="border-b border-border bg-card sticky top-0 z-40">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 text-primary font-mono font-bold text-lg tracking-wider uppercase">
            <Shield className="h-6 w-6" />
            <span>Smart Surveillance</span>
          </div>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href;
              return (
                <Link key={item.href} href={item.href}>
                  <div
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer",
                      isActive
                        ? "bg-primary/10 text-primary border border-primary/20"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </div>
                </Link>
              );
            })}
          </nav>

          {/* Mobile Menu Toggle */}
          <button
            className="md:hidden p-2 text-muted-foreground hover:text-foreground"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {/* Mobile Nav */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-border bg-card p-4 flex flex-col gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href;
              return (
                <Link key={item.href} href={item.href}>
                  <div
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 px-4 py-3 rounded-md text-sm font-medium transition-colors cursor-pointer",
                      isActive
                        ? "bg-primary/10 text-primary border border-primary/20"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    {item.label}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </header>

      <main className="flex-1 flex flex-col relative">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
        <div className="relative z-10 flex-1 flex flex-col p-4 md:p-6 lg:p-8 container mx-auto max-w-7xl">
          {children}
        </div>
      </main>
    </div>
  );
}
