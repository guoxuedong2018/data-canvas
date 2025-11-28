"use client";

import { useEffect } from "react";
import { useAppStore } from "@/lib/store";

export default function ClientBody({
  children,
}: {
  children: React.ReactNode;
}) {
  const restoreSession = useAppStore((state) => state.restoreSession);

  useEffect(() => {
    // This runs only on the client after hydration
    document.body.className = "antialiased";
    
    // Restore user session from localStorage
    restoreSession();
  }, [restoreSession]);

  return <div className="antialiased">{children}</div>;
}
