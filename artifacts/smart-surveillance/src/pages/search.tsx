import { useState, useRef, useEffect } from "react";
import { Search as SearchIcon, Send, Bot, User, Loader2 } from "lucide-react";
import { useSearchDetections, getSearchDetectionsQueryKey } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FrameCard } from "@/components/frame-card";
import { cn } from "@/lib/utils";

type Message = {
  id: string;
  role: "user" | "ai";
  content: string;
  query?: string;
};

export default function Search() {
  const [messages, setMessages] = useState<Message[]>([
    { id: "1", role: "ai", content: "Intel query interface online. Describe the entity or event you are looking for (e.g., 'person in red shirt', 'suspicious activity')." }
  ]);
  const [input, setInput] = useState("");
  const [activeQuery, setActiveQuery] = useState<string | null>(null);
  
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: searchResults, isLoading, isFetching } = useSearchDetections(
    { q: activeQuery || "" },
    { query: { enabled: !!activeQuery, queryKey: getSearchDetectionsQueryKey({ q: activeQuery || "" }) } }
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, searchResults]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userQuery = input.trim();
    const newMsg: Message = { id: Date.now().toString(), role: "user", content: userQuery };
    
    setMessages(prev => [...prev, newMsg]);
    setInput("");
    setActiveQuery(userQuery);
  };

  useEffect(() => {
    if (activeQuery && searchResults && !isFetching) {
      const count = searchResults.total;
      const aiMsg: Message = { 
        id: Date.now().toString(), 
        role: "ai", 
        content: `Search complete for "${activeQuery}". Found ${count} matches in the archives.`,
        query: activeQuery
      };
      setMessages(prev => [...prev, aiMsg]);
      setActiveQuery(null); // Reset to allow re-searching
    }
  }, [searchResults, isFetching, activeQuery]);

  return (
    <div className="flex flex-col h-[calc(100vh-10rem)] max-h-[800px] border border-border/50 rounded-lg overflow-hidden bg-card/30 backdrop-blur shadow-2xl">
      <div className="bg-secondary/50 border-b border-border/50 p-3 flex items-center gap-3">
        <Bot className="w-5 h-5 text-primary" />
        <div>
          <h2 className="font-mono uppercase font-bold text-sm tracking-widest">Tactical Intel Search</h2>
          <p className="text-[10px] font-mono text-muted-foreground uppercase">NLP Query Interface v2.4</p>
        </div>
      </div>

      <ScrollArea className="flex-1 p-4" ref={scrollRef}>
        <div className="space-y-6 pb-4">
          {messages.map((msg, i) => (
            <div key={msg.id} className="space-y-4">
              <div className={cn(
                "flex gap-3 max-w-[85%]",
                msg.role === "user" ? "ml-auto flex-row-reverse" : ""
              )}>
                <div className={cn(
                  "w-8 h-8 rounded shrink-0 flex items-center justify-center border",
                  msg.role === "user" ? "bg-primary/20 border-primary/30 text-primary" : "bg-secondary border-border text-muted-foreground"
                )}>
                  {msg.role === "user" ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                </div>
                <div className={cn(
                  "p-3 rounded-lg font-mono text-sm",
                  msg.role === "user" 
                    ? "bg-primary/10 border border-primary/20 text-primary-foreground" 
                    : "bg-secondary/50 border border-border text-foreground"
                )}>
                  {msg.content}
                </div>
              </div>

              {/* Show results if this AI message has an associated query and it matches the current results */}
              {msg.role === "ai" && msg.query && searchResults?.query === msg.query && searchResults?.items?.length > 0 && (
                <div className="pl-11 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {searchResults.items.map((item) => (
                    <FrameCard 
                      key={item.frameId} 
                      frame={{
                        ...item,
                        id: item.frameId,
                        videoId: 0, // Mock
                        timestampSeconds: 0,
                        threatLevel: item.threatLevel as any,
                        imageBase64: null,
                      }} 
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
          
          {isLoading && (
            <div className="flex gap-3 max-w-[85%]">
              <div className="w-8 h-8 rounded bg-secondary border border-border text-muted-foreground flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="p-3 rounded-lg font-mono text-sm bg-secondary/50 border border-border flex items-center gap-3 text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                ANALYZING ARCHIVES...
              </div>
            </div>
          )}
        </div>
      </ScrollArea>

      <div className="p-3 bg-secondary/30 border-t border-border/50">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input 
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Query intelligence database..." 
              className="pl-9 font-mono bg-card border-border/50 focus-visible:ring-primary/50"
              disabled={isLoading || isFetching}
            />
          </div>
          <Button type="submit" disabled={!input.trim() || isLoading || isFetching} className="font-mono uppercase tracking-wider shrink-0">
            <Send className="w-4 h-4 mr-2" /> Execute
          </Button>
        </form>
      </div>
    </div>
  );
}
