import { useState, type ComponentType } from "react";
import { ChatButton } from "./ChatButton";
import { useToast } from "@/hooks/use-toast";

export function PublicChat() {
  const [Widget, setWidget] = useState<ComponentType<{initialOpen?: boolean}> | null>(null);
  const { toast } = useToast();
  async function open() {
    try {
      const { AIChatWidget } = await import("./AIChatWidget");
      setWidget(() => AIChatWidget);
    } catch {
      toast({title: "Chat could not load", description: "Check your connection and try again."});
    }
  }
  return Widget ? <Widget initialOpen /> : <ChatButton open={open} />;
}
