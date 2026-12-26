import type { ReactNode } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { AuthProvider } from "@/lib/auth";
import { FavoritesProvider } from "@/lib/favorites";

/** Header, footer and sign-in state for the web app. The marketing page renders without it. */
export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <FavoritesProvider>
        <Header />
        <main className="mx-auto w-full max-w-md flex-1 px-4 pb-8 pt-4 md:max-w-2xl">
          {children}
        </main>
        <Footer />
      </FavoritesProvider>
    </AuthProvider>
  );
}
