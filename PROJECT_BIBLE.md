# Meavox — Project Bible

Meavox is a **100% free, ad-free, crowd-sourced visual dining app**. It helps non-verbal diners and their families see literal food photos, prices, and accessibility details, then order using a high-contrast **Show Server** screen.

This file is the source of truth for product rules. If code and this file disagree, fix one of them on purpose.

---

## Current Status — v1.0 Parked

Parked on 2026-12-26. Active development is paused while beta feedback comes in. `main` is the only branch. The sections after this one are product rules; some describe things not built yet (see "Not built or not enforced").

### Live on `main`

- **Sites:** marketing landing page on `meavoxapp.com` (tip links: Ko-fi and crypto), web app on `app.meavoxapp.com`. Host routing is in `src/proxy.ts`.
- **Feedback and issue reports:** saved to Supabase, then logged to a Google Sheet (`scripts/feedback-sheet.gs`) and emailed to `support@meavoxapp.com` through Resend. See `src/app/api/feedback/route.ts` and `src/lib/feedbackNotify.ts`.
- **Prices:** optional. `0` means free, blank means the menu lists none.
- **Contributors:** navy/gold badges on menus and a Top Contributors board. Public names are shortened, and names derived from an email address are masked.
- **Owner claims:** admin approves or rejects at `/admin/claims`. Owners and admins can lock the whole menu, one item, its photo or its price.
- **Soft-delete and rollback:** deleted items are hidden, not removed. `/admin/history` shows changes with Restore / Undo (admins see all, owners see their restaurant). Postgres triggers and RLS enforce this and the locks.
- **Database:** `supabase/history_and_locking.sql` has been run on the live project. A fresh project needs `supabase/migration.sql` only.

### Not built or not enforced

- Discount codes, reviews and `owner_response` (section 3) are not built.
- Section 3 says owners can never edit accessibility ratings. Today any signed-in user, owners included, can edit the accessibility card.
- Any signed-in user can soft-delete an item that has no lock on an unlocked menu. On an unclaimed restaurant only an admin can restore it.
- There is no automated test suite.

### Parked for later

- Review incoming beta feedback (Google Sheet and `support@meavoxapp.com`).
- v2 features and polish, chosen from real user feedback.
- Formal donations are not wired up. Until then, keep nonprofit and donation-organization details out of this repo.

---

## 1. Brand

| Token | Value | Use |
|---|---|---|
| Deep Navy | `#0B1F3A` | Header, primary buttons, Show Server background, body text |
| Gold | `#D4AF37` | Accents, brand wordmark, focus rings, Show Server call-to-action |
| White | `#FFFFFF` | App background (clean, uncluttered) |

- Defined as Tailwind theme colors in `src/app/globals.css`: `bg-navy`, `text-gold`, etc.
- Mobile-first. Minimum tap target 48×48 px; primary actions 56 px+ tall.
- High contrast always (WCAG AA minimum, AAA on the Show Server screen).
- No ads, no paywalls, no tracking pixels. Ever.

## 2. Core loop

1. **Find restaurant** — search via Google Places. Every restaurant is deduplicated on `google_place_id` (unique). If it already exists in Supabase, reuse it; never create a second row.
2. **Batch menu scan** — a diner photographs multiple menu pages in one session. OCR/AI extracts items, then a **review/edit screen** lets the user fix names, descriptions, prices, sizes, and dietary tags before anything is saved.
3. **Generate-once literal food images** — each new menu item gets exactly one AI image, generated from the literal prompt template below, stored, and reused for everyone. Never regenerate on view.
4. **Menu grid** — large tappable photo cards: photo, name, price, dietary tags (`GF`, `V`, `Spicy`), and a subtle source badge (`AI Preview` or `Owner Photo`).
5. **Show Server** — a pinned button opens a full-screen, high-contrast order summary showing each item's photo, chosen size, and modifiers (*plain, no sauce, sauce on the side, cut in half, no ice*), with optional voice read-aloud.

## 3. Owner Claim Lock rule

When a restaurant owner verifies and claims a listing:

**Owners can lock** (community can no longer edit):
- Menu items (name, description, availability)
- Prices
- Owner-uploaded real photos (`image_source = 'owner'`) — these replace the AI preview
- Discount codes

**Community always owns** (owners can never edit or delete):
- Accessibility ratings
- Reviews

Owners may only attach an `owner_response` to a review. This must be enforced in Supabase Row Level Security, not just the UI.

## 4. Literal AI food image prompt template

Use this verbatim; substitute only the bracketed fields.

> Plain, realistic restaurant photograph of [ITEM NAME]: [EXACT MENU DESCRIPTION]. Served on a simple white ceramic plate on a neutral wooden or matte table. Natural indoor overhead lighting, 45-degree dining perspective. Include only the exact ingredients described—no extra garnishes, no artistic plating, no steam effects, no dramatic shadows, no text, no watermarks, no hands or utensils obstructing the food.

The image must show what will actually arrive at the table. Accuracy beats beauty. AI images are always labeled `AI Preview`.

The template is also exported from `src/lib/imagePrompt.ts`.

## 5. Tech stack

- Next.js (App Router, TypeScript), Tailwind CSS v4, installable PWA (`src/app/manifest.ts`)
- Supabase (`@supabase/supabase-js`) — client in `src/lib/supabase.ts`
- Icons: `lucide-react`
- Google Places API — server-side only via `GOOGLE_PLACES_API_KEY`

## 6. Secrets

- Real keys live only in `.env.local` (git-ignored). `.env.local.example` holds placeholders.
- `NEXT_PUBLIC_*` values are visible in the browser — only the Supabase URL and **anon** key go there. Never put the Supabase `service_role` key or Google key behind a `NEXT_PUBLIC_` prefix.
