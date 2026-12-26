import type { Metadata, Viewport } from "next";
import BrandMark from "@/components/BrandMark";
import AuthLinkForwarder from "@/components/landing/AuthLinkForwarder";
import TipJar from "@/components/landing/TipJar";

const APP_URL = "https://app.meavoxapp.com";
const description =
  "Clear dish photos, read-aloud descriptions, and real accessibility reviews—so everyone can choose what they want to eat with confidence.";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.meavoxapp.com"),
  title: "Meavox — See it. Show it. Order it.",
  description,
  alternates: { canonical: "/" },
  openGraph: {
    title: "Meavox — See it. Show it. Order it.",
    description,
    url: "/",
    siteName: "Meavox",
    images: ["/meavox-logo.jpg"],
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0D1D36",
  width: "device-width",
  initialScale: 1,
};

const STEPS = [
  {
    title: "Find or scan a menu",
    body: "Search nearby restaurants or snap a photo of a printed menu to turn dense text into clean, visual dish cards.",
  },
  {
    title: "Browse visually",
    body: "See real dish photos, prices, sizes, and dietary tags at a glance—making it easier to compare options without overwhelm.",
  },
  {
    title: "Show your server or Listen",
    body: "Tap any dish to show your server clearly on screen, or use the built-in Listen button to have the item read aloud.",
  },
];

const FOOTER_LINKS = [
  { label: "Support", href: "mailto:support@meavoxapp.com" },
  { label: "Restaurant Owners", href: "mailto:ownerclaim@meavoxapp.com" },
  { label: "Privacy Policy", href: `${APP_URL}/privacy` },
  { label: "Terms of Use", href: `${APP_URL}/terms` },
];

const wrap = "mx-auto w-full max-w-5xl px-5";

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-brand-navy-dark text-white">
      <AuthLinkForwarder />
      <a href="#main" className="sr-only focus:not-sr-only focus:bg-brand-gold focus:p-3 focus:font-bold focus:text-brand-navy-dark">
        Skip to content
      </a>

      <header className="border-b border-white/15 bg-brand-navy">
        <div className={`${wrap} flex min-h-16 items-center justify-between gap-3 py-2`}>
          <div className="flex items-center gap-3">
            <BrandMark />
            <span className="text-2xl font-extrabold tracking-tight text-brand-gold">Meavox</span>
          </div>
          <a
            href={APP_URL}
            className="flex min-h-11 items-center rounded-full border-2 border-brand-gold px-4 text-center font-bold text-brand-gold"
          >
            Open Web App
          </a>
        </div>
      </header>

      <main id="main" className="flex-1">
        <section aria-labelledby="hero-title" className="bg-brand-navy">
          <div className={`${wrap} flex flex-col items-center gap-5 py-14 text-center md:py-24`}>
            <p className="text-lg font-bold text-brand-gold">See it. Show it. Order it.</p>
            <h1 id="hero-title" className="max-w-3xl text-balance text-4xl font-extrabold leading-tight md:text-5xl">
              Visual restaurant menus built for independence at the table.
            </h1>
            <p className="max-w-2xl text-lg text-white/90">{description}</p>
            <div className="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <a
                href={APP_URL}
                className="flex min-h-14 items-center justify-center rounded-2xl bg-brand-gold px-8 text-lg font-extrabold text-brand-navy-dark"
              >
                Try the Web App
              </a>
              <a
                href="#origin"
                className="flex min-h-14 items-center justify-center rounded-2xl border-2 border-white px-8 text-lg font-bold"
              >
                Our Story
              </a>
            </div>
            <ul className="flex flex-wrap justify-center gap-3 text-sm font-semibold text-white/90">
              <li className="rounded-full border border-white/40 px-4 py-2">iOS App Store — Coming Soon</li>
              <li className="rounded-full border border-white/40 px-4 py-2">Google Play — Coming Soon</li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="how-title" className={`${wrap} py-14`}>
          <h2 id="how-title" className="text-center text-3xl font-extrabold">
            How It Works
          </h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="rounded-2xl border border-white/25 bg-brand-navy p-5">
                <span
                  aria-hidden
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-gold text-xl font-extrabold text-brand-navy-dark"
                >
                  {i + 1}
                </span>
                <h3 className="mt-4 text-xl font-bold">{step.title}</h3>
                <p className="mt-2 text-white/90">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="origin" aria-labelledby="origin-title" className="bg-brand-navy">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-5 py-14 text-lg">
            <h2 id="origin-title" className="text-3xl font-extrabold">
              Built by a family that needed it.
            </h2>
            <p>
              Meavox started at our own dinner table. Our nonverbal son needed a simple way to see his food options and
              pick what he wanted for himself—without anyone having to guess for him.
            </p>
            <p>
              What began as a visual menu tool for our family is growing into a community resource: clear dish photos,
              read-aloud options, and real accessibility reviews from people who actually dine there. Our goal is
              simple—more independence, less stress, and genuine dignity when going out to eat.
            </p>
            <p className="mt-2 rounded-2xl border-2 border-brand-gold p-5 font-bold text-brand-gold">
              Built by families with support needs, for families with support needs.
            </p>
          </div>
        </section>

        <section id="support" aria-labelledby="support-title" className="mx-auto w-full max-w-2xl px-5 py-14 text-center">
          <h2 id="support-title" className="text-3xl font-extrabold">
            Support Meavox
          </h2>
          <p className="mt-4 text-lg text-white/90">
            Meavox is free for families and diners. If you want to help keep the lights on and support ongoing
            development, you can leave a quick tip below.
          </p>
          <TipJar />
          <p className="mt-6 text-sm text-white/80">
            Contributions are voluntary tips to support development and hosting of the Meavox project and are not
            tax-deductible donations.
          </p>
        </section>
      </main>

      <footer className="border-t border-white/15 bg-brand-navy">
        <div className={`${wrap} py-6 text-center`}>
          <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-x-6">
            {FOOTER_LINKS.map((link) => (
              <a key={link.label} href={link.href} className="inline-flex min-h-11 items-center underline underline-offset-2">
                {link.label}
              </a>
            ))}
          </nav>
          <p className="mt-3 text-sm text-white/80">© 2026 Meavox. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
