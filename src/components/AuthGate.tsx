"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import SignInPrompt from "./SignInPrompt";
import { useAuth } from "@/lib/auth";

/** Shows its children only to signed-in users; everyone else gets a friendly sign-in card. */
export default function AuthGate({ message, children }: { message: string; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex items-center justify-center gap-3 py-20 text-lg font-semibold text-navy/70">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        Checking your account…
      </div>
    );
  }
  if (!user) return <div className="py-6"><SignInPrompt message={message} /></div>;
  return <>{children}</>;
}
