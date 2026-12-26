import { Suspense } from "react";
import LoginForm from "@/components/LoginForm";

export const metadata = { title: "Sign in — Meavox" };

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="py-20 text-center text-lg font-semibold text-navy/70">Loading…</p>}>
      <LoginForm />
    </Suspense>
  );
}
