# 12 — Decision Log (Architecture Decision Records)

**Project:** Tetra Ops
**Purpose:** Document non-trivial architectural and product decisions, the context that drove them, alternatives considered, and consequences. This is a living document — add entries as new decisions arise.

---

## How to Read This Doc

Each decision follows the **ADR (Architecture Decision Record)** format:

- **DR-XXX:** Sequential ID
- **Title:** Brief, descriptive
- **Status:** `Accepted` / `Superseded by DR-YYY` / `Rejected`
- **Date:** When decided
- **Context:** Why was a decision needed?
- **Decision:** What did we choose?
- **Alternatives Considered:** What else did we evaluate?
- **Consequences:** What does this mean going forward?

---

## How to Add Entries

When you make a non-trivial decision while building, add a new entry. Examples that warrant an ADR:

- Choosing between architectural patterns
- Selecting libraries or services
- Defining business rules with technical implications
- Deviating from FSD spec for a real reason
- Choosing data model trade-offs

**Don't ADR:** small implementation choices (e.g., "named this variable X"), one-off bug fixes, cosmetic tweaks.

---

## Index

- [DR-001: Server Components by Default](#dr-001-server-components-by-default)
- [DR-002: Hybrid File Storage (Supabase + Google Drive)](#dr-002-hybrid-file-storage-supabase--google-drive)
- [DR-003: Snapshot Settlements Instead of Recalculate](#dr-003-snapshot-settlements-instead-of-recalculate)
- [DR-004: No Formal Test Suite for V1](#dr-004-no-formal-test-suite-for-v1)
- [DR-005: Append-Only Ledger for Finance](#dr-005-append-only-ledger-for-finance)
- [DR-006: Skip Historical Data Migration](#dr-006-skip-historical-data-migration)
- [DR-007: Next.js + Supabase as Core Stack](#dr-007-nextjs--supabase-as-core-stack)
- [DR-008: PWA Instead of Native Apps](#dr-008-pwa-instead-of-native-apps)
- [DR-009: Single Tenant for V1](#dr-009-single-tenant-for-v1)
- [DR-010: Mix English + Bahasa Indonesia in Codebase](#dr-010-mix-english--bahasa-indonesia-in-codebase)
- [DR-011: Owner Pool Only on Profitable Events](#dr-011-owner-pool-only-on-profitable-events)
- [DR-012: Rama Direct Sales Sliding Commission Scale](#dr-012-rama-direct-sales-sliding-commission-scale)
- [DR-013: Rama Receives Double Benefit on Direct Channel](#dr-013-rama-receives-double-benefit-on-direct-channel)
- [DR-014: Manual WhatsApp via wa.me Links (No API)](#dr-014-manual-whatsapp-via-wame-links-no-api)
- [DR-015: Crew Rekap Required Before Settlement](#dr-015-crew-rekap-required-before-settlement)
- [DR-016: Sinking Funds CRUD-able by Super Admin](#dr-016-sinking-funds-crud-able-by-super-admin)
- [DR-017: Single-Page Booking Form Instead of Multi-Step Wizard](#dr-017-single-page-booking-form-instead-of-multi-step-wizard)
- [DR-018: shadcn/ui Instead of Component Library](#dr-018-shadcnui-instead-of-component-library)
- [DR-019: Biome Instead of ESLint + Prettier](#dr-019-biome-instead-of-eslint--prettier)
- [DR-020: Dark Mode as Default](#dr-020-dark-mode-as-default)

---

## DR-001: Server Components by Default

**Status:** Accepted
**Date:** Project inception

### Context
Next.js 15 supports both Server Components (RSC) and Client Components. Each has different implications:
- Server Components: render on server, ship zero JS to client, can directly access DB
- Client Components: shipped as JS to browser, support interactivity, hooks, browser APIs

Decision needed: which is the default mental model for this project?

### Decision
**Server Components are the default.** Client Components only when interactivity, hooks, or browser-only APIs are needed. Mark `'use client'` at the smallest possible boundary.

### Alternatives Considered
1. **Client Components by default (legacy React mindset):** Easier mental model for those new to RSC, but ships unnecessary JS.
2. **Mixed without convention:** Each developer decides per file. Leads to inconsistency.

### Consequences
- ✅ Smaller JS bundles (faster page loads, especially on mobile)
- ✅ Direct DB access in components (less plumbing)
- ✅ Better SEO (though minor concern for internal app)
- ⚠️ Steeper learning curve initially
- ⚠️ Some component patterns require restructuring (e.g., interactive parts must be extracted)
- ⚠️ Can't use libraries that depend on browser APIs in Server Components

---

## DR-002: Hybrid File Storage (Supabase + Google Drive)

**Status:** Accepted
**Date:** Project inception

### Context
The app handles two categories of files:
1. **Small, app-managed:** avatars, item images, brand assets (<500KB each)
2. **Large, user-owned:** event photos, design files, payment proofs (1-50MB each)

Supabase free tier: 1GB total storage. Could be exhausted quickly with category 2 files.

Google Drive: practically unlimited via Rama's personal Google account (or Google Workspace).

### Decision
**Use both:**
- Supabase Storage for category 1 (small, app-managed)
- Google Drive (via API, single-account auth from Rama) for category 2

### Alternatives Considered
1. **Supabase Storage only:** Would hit free tier limit within 6-12 months. Upgrade ~$25/mo just for storage.
2. **Google Drive for everything:** Adds latency for small/critical assets. Auth complexity for avatars.
3. **AWS S3 / R2:** More setup, costs money beyond free tiers.

### Consequences
- ✅ Free tier viable indefinitely
- ✅ Drive familiar to team (Indonesian creative teams already use Drive heavily)
- ✅ Files stay accessible even if Tetra Ops goes offline (Drive is independent)
- ⚠️ Two systems to maintain
- ⚠️ Drive API rate limits (10k requests/100s — generous but real)
- ⚠️ Single point of failure: if Rama's Google account suspended, app loses Drive access
- ⚠️ Refresh token management complexity

---

## DR-003: Snapshot Settlements Instead of Recalculate

**Status:** Accepted
**Date:** Project inception

### Context
When an event is settled (closed), the system computes:
- Net profit
- Sinking fund allocations
- Owner pool distribution
- Crew fees
- HPP (cost of goods sold)

These calculations depend on:
- Fixed rates (crew tier rates, owner pool size, commission rules)
- Inventory costs (purchase_price_avg)
- Custom overrides during settlement

These rates can change over time. Question: when viewing a historical settlement, should the system show numbers from when it was closed (snapshot) or recalculate from current rates?

### Decision
**Snapshot at settlement.** All calculated values stored in `event_settlements` table at the moment settlement is closed. Historical settlements never change unless explicitly reopened by super admin.

### Alternatives Considered
1. **Recalculate on view:** Always show current rates applied retroactively. Simpler schema (less columns) but wrong-feeling — historical reports would mutate as rates change.
2. **Hybrid:** Snapshot calculated values but reference rate tables. Complex, error-prone.

### Consequences
- ✅ Historical reports are immutable and trustworthy
- ✅ Auditable — exactly what was decided at the time
- ✅ Rate changes don't break old settlements
- ⚠️ More columns in `event_settlements` table (~25 numeric fields)
- ⚠️ Reopening a settlement requires reversal logic (handled via journal entries)

---

## DR-004: No Formal Test Suite for V1

**Status:** Accepted
**Date:** Project inception

### Context
Standard practice for production apps: unit tests, integration tests, E2E tests with CI/CD gates.

Reality of this project:
- Solo developer (Rama) with no prior coding experience
- Vibecoding pace with AI assistance
- Internal tool with ~12 known users (not public-facing)
- Time spent writing tests = time NOT building features
- TypeScript + Zod provide strong runtime + compile-time safety

### Decision
**No formal test suite for V1.** Quality gates are:
- Manual testing every change before commit
- TypeScript strict mode + Zod runtime validation
- Audit log catches financial mutation issues
- Dogfood with real team for 2 weeks before "official" launch

Add Playwright E2E tests for critical paths (booking, settlement, payment) only when bugs become recurring.

### Alternatives Considered
1. **Full TDD:** Write tests first. Aspirational, but unrealistic given coding skill level + AI flow.
2. **Just unit tests:** Test business logic in `lib/calculations/`. Reasonable but still slow.
3. **Just E2E tests:** Cover happy paths only. Could be done.

### Consequences
- ✅ Faster build velocity in V1
- ✅ Less mental overhead
- ⚠️ Bugs may slip through (acceptable for internal tool)
- ⚠️ Refactoring is riskier without tests as safety net
- ⚠️ Will need to add tests in V2 as app stabilizes

### Future Trigger
Add tests when:
- Same bug recurs 3+ times → write test for that scenario
- Refactor larger than 5 files → write characterization tests first
- App reaches multi-tenant or external users (V2)

---

## DR-005: Append-Only Ledger for Finance

**Status:** Accepted
**Date:** Project inception

### Context
Financial data needs strong integrity. If we allow updating/deleting payments, journal entries, etc., bugs could silently corrupt financial reports.

### Decision
**Financial entries are append-only.** Corrections happen via reversal entries (negative amounts), not direct edits or deletes.

Tables affected:
- `payments` — has `is_reversed` flag
- `journal_entries` — has `is_reversed`, `reversed_by_entry_id`
- `journal_lines` — never updated
- `stock_movements` — never updated, corrections via new movements
- `owner_earnings` — never updated, corrections via new entries
- `sinking_fund_movements` — never updated

### Alternatives Considered
1. **Allow updates with audit trail:** More flexible UI but harder to guarantee integrity.
2. **Soft delete with restore:** Loses the temporal nature of corrections.

### Consequences
- ✅ Auditable — can reconstruct state at any historical point
- ✅ Mistakes are visible (reversal entries show what happened)
- ✅ Easy to compute balances (just SUM with sign)
- ⚠️ More verbose for simple corrections (need a reversal + new entry)
- ⚠️ UI must handle "reversed" filtering correctly

---

## DR-006: Skip Historical Data Migration

**Status:** Accepted
**Date:** Project inception

### Context
The existing Apps Script v1 contains ~100 historical events with associated payments, settlements, and inventory data. Migrating this data would:
- Take significant effort (data shape mismatch)
- Risk data corruption from bad mapping
- Provide limited ongoing value (history is in v1, accessible read-only)

### Decision
**Skip historical migration.** Start fresh with Tetra Ops. Apps Script v1 stays accessible as read-only historical archive.

What gets migrated to Tetra Ops:
- ~20 active upcoming events: manual entry via Onboarding Wizard
- Master data (paket, addons): pre-seeded from PDF pricelist
- Inventory: CSV import via wizard
- Bank balances: manual entry per account at go-live date
- Team members: manual entry in wizard

### Alternatives Considered
1. **Full migration via script:** ~2-3 days work, error-prone with messy historical data.
2. **Migrate only past 6 months:** Half-measure, still complex.
3. **Migrate just summary stats (no transactions):** Limited value.

### Consequences
- ✅ Faster go-live (~30-60 min onboarding vs days of migration)
- ✅ No risk of data corruption
- ✅ Clean baseline for new system
- ⚠️ Cannot generate historical reports across both systems
- ⚠️ Annual reports for 2026 will be partial (only post-go-live data)

---

## DR-007: Next.js + Supabase as Core Stack

**Status:** Accepted
**Date:** Project inception

### Context
Many viable stacks exist. Need to pick one for the long haul.

### Decision
**Next.js 15 (App Router) + Supabase + Vercel.**

### Alternatives Considered

| Stack | Pros | Cons |
|-------|------|------|
| Next.js + Supabase | Free tier, AI-friendly, mature | Vercel/Supabase lock-in |
| Next.js + Firebase | Free tier, Google ecosystem | Less SQL flexibility, harder reports |
| SvelteKit + Supabase | Smaller bundles, fast | Smaller community, less AI training |
| Remix + Supabase | Server-first, good UX patterns | Less mature, smaller ecosystem |
| Custom Express + Postgres | Full control | More code to write/maintain |
| Refine.dev | Built-in admin patterns | Opinionated, harder to customize |

### Consequences
- ✅ Most popular stack → best AI assistance (Claude/GPT trained heavily on this)
- ✅ Free tier covers our scale comfortably
- ✅ Both services have generous limits before paid
- ✅ Strong communities + documentation
- ⚠️ If Vercel pricing changes, costs could spike
- ⚠️ Supabase relatively young (founded 2020) — long-term stability TBD
- ⚠️ Lock-in: harder to migrate off Supabase later (RLS, Auth, Storage all tied)

---

## DR-008: PWA Instead of Native Apps

**Status:** Accepted
**Date:** Project inception

### Context
Crew uses phones primarily. Native apps (iOS/Android) offer:
- Push notifications
- Better offline
- App store presence
- Native feel

PWA offers:
- Single codebase
- Instant updates (no app store review)
- Free
- "Add to Home Screen" approximates native install

### Decision
**PWA for V1.** Reconsider native if push notifications become critical.

### Alternatives Considered
1. **React Native:** Significant complexity, multiple codebases (web + native).
2. **Native iOS + Native Android:** Triple the code. Not feasible solo.
3. **Capacitor wrapper:** PWA wrapped as native. Adds steps without huge gain.

### Consequences
- ✅ Single codebase
- ✅ Free (no Apple/Google developer fees)
- ✅ Instant updates
- ⚠️ iOS push notifications limited (improving but partial)
- ⚠️ Some users might not "install" → won't get full PWA experience
- ⚠️ Background sync limited on iOS

---

## DR-009: Single Tenant for V1

**Status:** Accepted
**Date:** Project inception

### Context
Could design for multi-tenancy from day one (multiple photobooth businesses use same app, isolated data). Or could be single-tenant (Tetra only).

Multi-tenancy adds:
- Tenant ID on every table
- Tenant-aware RLS policies
- Tenant onboarding flows
- Different pricing/feature tiers
- Significant complexity

### Decision
**Single tenant for V1.** Build for Tetra only. Design domain logic to be portable but don't add tenant_id columns yet.

### Alternatives Considered
1. **Multi-tenant from day one:** Future-proof but 2-3x complexity for V1.
2. **Single tenant with tenant_id reserved:** Add tenant_id but always set to 1. Half-measure.

### Consequences
- ✅ Faster V1 build
- ✅ Simpler RLS policies
- ✅ Lower cognitive load
- ⚠️ Major rework needed if Tetra Ops becomes SaaS for other photobooth operators
- ⚠️ Need to schema-migrate everything if multi-tenant later

### Future Trigger
Reconsider if:
- Tetra expands to franchise model
- 3+ external operators express interest in using the app
- Anthropic/business decides to productize

---

## DR-010: Mix English + Bahasa Indonesia in Codebase

**Status:** Accepted
**Date:** Project inception

### Context
This codebase is Indonesian-market focused. Users see Indonesian UI. But code conventions in the JavaScript ecosystem are English.

### Decision
**Mixed approach with clear rules:**

**English (code-facing):**
- All variable names, function names, type names, file names
- All comments, JSDoc, technical docs
- All database table/column names
- All API/Server Action names
- All error codes (`VALIDATION_ERROR`, etc.)

**Bahasa Indonesia (user-facing):**
- All UI labels, button text, messages
- All form placeholders, helper text
- All toast messages, error messages
- Generated PDFs (invoice, BAST, reports)
- WhatsApp templates
- README and onboarding docs intended for non-developers

### Alternatives Considered
1. **All English (including UI):** Confusing for non-tech-savvy team.
2. **All Bahasa Indonesia (including code):** Breaks JS conventions, alienates AI assistance.
3. **i18n library from day one:** Overkill for single-language internal app.

### Consequences
- ✅ AI assistance works well (English code)
- ✅ Team uses app comfortably (Indonesian UI)
- ⚠️ Translation layer needed (UI strings)
- ⚠️ Inconsistency between developer terms and user terms (e.g., "event" → "acara" in UI)

### Implementation Note
String externalization not required for V1 (single-language). UI strings can live inline in components. Add proper i18n only if multi-language ever requested.

---

## DR-011: Owner Pool Only on Profitable Events

**Status:** Accepted
**Date:** Project inception

### Context
Owner pool = Rp 200k per event distributed to 4 owners (Rp 50k each). Question: should this distribute on every event, or only when event is profitable?

If distributed on losses: owners take money out of the business when business is losing money. Bad for cash flow.

If only on profits: aligns owner take-home with business performance.

### Decision
**Owner pool only distributes if `net_profit > 0`.** Loss events skip pool entirely.

Same applies to sinking funds: only allocated on profit.

### Alternatives Considered
1. **Always distribute (regardless of profit):** Simple but financially harmful.
2. **Distribute proportional to profit:** E.g., 10% of profit. Complex, hard to predict.
3. **Distribute fixed amount but adjust if losses pile up:** Too complex.

### Consequences
- ✅ Owner take-home aligned with business health
- ✅ Loss events don't compound damage
- ✅ Simple rule, easy to understand
- ⚠️ Owners might feel "unfair" if 1 loss event blocks payout from many profitable ones in the same month — addressed by monthly view in dashboard

---

## DR-012: Rama Direct Sales Sliding Commission Scale

**Status:** Accepted
**Date:** Project inception

### Context
Rama is the primary salesperson via direct channel (Tetra phone, IG DMs, etc.). When Rama makes a sale, gets a commission. But how to align commission with discount given?

If flat commission regardless of discount: Rama might give big discounts to close deals, hurting margins.

If commission ties to discount: Rama incentivized to negotiate firmly.

### Decision
**Sliding scale based on discount:**
- No discount applied → Rp 100,000 commission
- Discount ≤ 10% → Rp 50,000 commission
- Discount > 10% → Rp 0 commission

### Alternatives Considered
1. **Flat Rp 100k regardless:** Simple but encourages over-discounting.
2. **% of grand total:** Standard approach but tied to size, not negotiation skill.
3. **Custom per event:** Inconsistent, hard to predict.

### Consequences
- ✅ Aligns Rama's interest with maintaining prices
- ✅ Predictable
- ⚠️ Edge cases at threshold (10.01% gets Rp 0 — feels harsh)
- ⚠️ Doesn't reward big-ticket sales differently
- ⚠️ Configurable in settings — can be adjusted later if rules need tweaking

---

## DR-013: Rama Receives Double Benefit on Direct Channel

**Status:** Accepted
**Date:** Project inception

### Context
Rama works two roles: as owner (gets profit pool share) and as salesperson (gets direct commission). For Direct channel events, does Rama get both?

### Decision
**Yes. Rama gets both:**
- Direct commission (Rp 100k / 50k / 0 based on discount)
- Owner pool share (Rp 50k of the Rp 200k pool)

For Direct events, Rama's total per event = direct commission + Rp 50k pool share.

### Alternatives Considered
1. **Either/or (Rama picks one):** Forces awkward choice. Sales work + ownership are distinct contributions.
2. **Reduced pool share for Rama on Direct:** E.g., other owners get Rp 50k, Rama gets Rp 25k. Punitive feeling.

### Consequences
- ✅ Recognizes Rama's dual role
- ✅ Incentivizes Rama to keep selling Direct (most profitable channel)
- ⚠️ Other owners might perceive unfairness — addressed by transparent dashboard showing all earnings
- ⚠️ Doesn't extend if other owners start selling Direct (currently only Rama does this)

### Future Consideration
If other owners start selling Direct, generalize the rule: any owner who sells gets the direct commission AND their pool share.

---

## DR-014: Manual WhatsApp via wa.me Links (No API)

**Status:** Accepted
**Date:** Project inception

### Context
WhatsApp Business API exists but:
- Requires verified business account
- Costs per message after free tier
- Setup complexity (Meta approval)
- Locked-in to API provider

Alternative: `wa.me` links open WhatsApp with pre-filled message. User clicks "Send" manually.

### Decision
**Use `wa.me` links with pre-filled templates.** No API integration in V1.

### Alternatives Considered
1. **WhatsApp Business API:** Automated sending. Costs ~Rp 100-300 per message. Setup overhead.
2. **Twilio WhatsApp:** Same cost model. More setup.
3. **No WhatsApp integration:** Owner manually composes messages. Slow.

### Consequences
- ✅ Free
- ✅ Works immediately, no setup
- ✅ Owner reviews each message before sending (avoids automated spam)
- ⚠️ Manual click required (one extra step)
- ⚠️ Cannot truly automate reminders — must show in dashboard for owner to send
- ⚠️ Cannot track delivery/read status

### Future Trigger
Switch to API if:
- >50 messages/day need sending
- Read receipts important for compliance
- Two-way conversation tracking needed

---

## DR-015: Crew Rekap Required Before Settlement

**Status:** Accepted
**Date:** Project inception

### Context
After event ends, owner needs to know consumable usage (sleeves, media, FD, etc.) to:
- Auto-deduct inventory
- Calculate accurate HPP
- Close event books

Currently in v1, owner manually transcribes WhatsApp reports from crew. Slow and error-prone.

### Decision
**Crew submits rekap (consumable usage) via mobile app, with photo proof, before owner can settle.**

The form:
- Total cetak (system auto-calculates media set + sleeve)
- FD + Pouch used
- Add-on materials (photomagnet, keychain, etc.)
- Required: 1+ photo proof

Owner can edit submitted rekap before settlement (with audit log).

### Alternatives Considered
1. **Owner enters all data manually (status quo):** Slow, error-prone.
2. **Crew submits via WhatsApp, owner transcribes:** Status quo.
3. **Auto-detect from booth software:** Doesn't exist for our hardware.

### Consequences
- ✅ Reduces owner workload by ~70% per settlement
- ✅ Faster turnaround (owner can settle hours after event)
- ✅ Photo proof reduces disputes
- ⚠️ Requires crew compliance (must submit rekap) — addressed by gating fee disbursement to rekap submission
- ⚠️ Owner must trust crew numbers — mitigated by photo + spot-checks

---

## DR-016: Sinking Funds CRUD-able by Super Admin

**Status:** Accepted
**Date:** Project inception

### Context
Initial sinking funds (Equipment 5%, Maintenance 3%, Crew Reserve Rp 100k flat, Emergency 2%) cover most needs. But business priorities change over time.

### Decision
**Sinking funds are fully CRUD-able by super admin via Settings.** Allocation rules (% or flat) and target balances editable. Can add/remove/disable funds.

### Alternatives Considered
1. **Hardcoded 4 funds:** Rigid. Requires code change to adjust rules.
2. **Read-only configuration:** Same rigidity.

### Consequences
- ✅ Business adapts without code changes
- ✅ Future-proof (e.g., if Tetra wants Marketing fund, can add it)
- ⚠️ More complex schema (`sinking_funds` table with config)
- ⚠️ Risk of misconfiguration breaking allocations — UI safeguards (confirmation modals, default reset button) mitigate

---

## DR-017: Single-Page Booking Form Instead of Multi-Step Wizard

**Status:** Accepted
**Date:** Project inception

### Context
v1 used multi-step wizard for new booking. User feedback: tedious, especially for power user (Rama) who creates dozens per month.

### Decision
**Single-page form with collapsible sections + sticky summary bar.**

### Alternatives Considered
1. **Keep multi-step wizard:** Familiar but slow.
2. **Hybrid: wizard for first-time users, single-page after:** Complex to maintain.

### Consequences
- ✅ Power user (Rama) fills form in <2 min
- ✅ All fields visible at once for context
- ✅ Sticky summary shows running total live
- ⚠️ Visually denser (might intimidate first-time users)
- ⚠️ Sections can collapse for cleaner view
- ⚠️ Mobile UX challenging — single page works because owner mostly desktop

---

## DR-018: shadcn/ui Instead of Component Library

**Status:** Accepted
**Date:** Project inception

### Context
Component options:
- **Radix UI / shadcn/ui:** Headless primitives, copy-paste components, owned in repo
- **Material UI / Mantine / Ant Design:** Pre-styled, opinionated
- **Chakra UI:** Themeable, but larger bundle
- **Build custom from scratch:** Maximum control, maximum effort

### Decision
**shadcn/ui** as foundation. Components copied into `src/components/ui/`. Customized for Tetra brand.

### Alternatives Considered
1. **Material UI:** Heavy, opinionated styles. Hard to brand authentically.
2. **Chakra UI:** Good DX, but larger bundle and less aligned with Tailwind workflow.
3. **Custom from scratch:** Too slow, reinventing wheels.

### Consequences
- ✅ Owned components — full customization control
- ✅ Pairs perfectly with Tailwind (Tetra's CSS choice)
- ✅ AI assistants familiar with shadcn patterns
- ✅ No library version lock-in
- ⚠️ Each component update requires manual sync (rare)
- ⚠️ Can't `npm update` components

---

## DR-019: Biome Instead of ESLint + Prettier

**Status:** Accepted
**Date:** Project inception

### Context
JavaScript tooling traditionally: ESLint (linter) + Prettier (formatter). Biome unifies these into single tool, written in Rust, much faster.

### Decision
**Biome.** Single tool for linting + formatting.

### Alternatives Considered
1. **ESLint + Prettier:** Standard but slower, more config files.
2. **No linter (just TypeScript):** Misses many issues.

### Consequences
- ✅ Faster (10x+ vs ESLint)
- ✅ Single config file (`biome.json`)
- ✅ Less dependency footprint
- ⚠️ Smaller plugin ecosystem than ESLint (some specialty rules unavailable)
- ⚠️ Newer tool — some VS Code integrations less polished

---

## DR-020: Dark Mode as Default

**Status:** Accepted
**Date:** Project inception

### Context
Most professional tools (Linear, Notion, Vercel) default to dark or have strong dark themes. Owner Rama works late nights often. Dark mode reduces eye strain.

### Decision
**Default to dark mode.** Light mode toggleable. Stored in user preferences.

### Alternatives Considered
1. **Default to light, dark toggleable:** Standard but Rama prefers dark.
2. **System default (auto):** Respects OS, but users might not know app supports both.

### Consequences
- ✅ Reduces eye strain for night work
- ✅ Better OLED battery on phones (crew app)
- ✅ Premium feel
- ⚠️ First impression for new users might be unexpected
- ⚠️ Requires careful design — must avoid pure black, ensure contrast

---

## DR-021: Next.js 16 Instead of Next.js 15 in Pre-Phase Setup

**Status:** Accepted
**Date:** 2026-05-06

### Context
The master prompt and earlier docs reference "Next.js 15". When `pnpm create next-app@latest` was run during Pre-Phase setup, the latest stable produced was **Next.js 16.2.4**. Pinning to v15 would mean swimming against the current — `create-next-app@15` invocations are still possible but the upgrade path to 16 is short and 16 is fully backward-compatible for App Router, Server Components, and Server Actions (the features the project actually uses).

### Decision
Adopt **Next.js 16.2.4** as the project's framework version. Treat references to "Next.js 15" in earlier docs as approximate ("modern App Router Next.js"), not a strict version pin.

### Alternatives Considered
1. **Pin to Next 15.x via `create-next-app@15`:** Matches docs literally; but means lagging one major version on day 1 and accepting an inevitable upgrade later for security/perf updates.
2. **Use Next 16:** Latest stable, longer support runway, no behavior changes that affect this project's surface area.

### Consequences
- ✅ Longer support window before forced upgrade
- ✅ Latest perf improvements (Turbopack default for `dev` and `build`)
- ⚠️ Must re-read [AGENTS.md](../AGENTS.md) — it warns AI assistants that "this is not the Next.js you know"; trust framework docs over training-data conventions
- ⚠️ Older snippets from FSD/API spec may use 15-era syntax; verify against `node_modules/next/dist/docs/` before copying

### Future Trigger
If a third-party package the project depends on explicitly requires Next ≤15 (unlikely), revisit.

---

## DR-022: Brand Asset Placeholders for Pre-Phase Setup

**Status:** Accepted
**Date:** 2026-05-06

### Context
The brand-assets/README.md specifies 8 canonical files (logo-full-color.svg/.png, logo-monochrome-dark.svg, logo-monochrome-light.svg, logomark-only.svg/.png, favicon.ico, apple-touch-icon.png). The actual provided assets in `brand-assets/` are **6 numbered PNGs** of the wordmark "tetra." in monochrome black or white — no SVGs, no full-color (crimson + gold) version, no square logomark, no favicon, no apple-touch-icon.

Setup cannot block on full brand asset delivery — Phase 1 Week 1 needs to start once Pre-Phase is done. So we proceeded with placeholder mappings.

### Decision
- `scripts/place-brand-assets.ts` maps numbered PNGs to canonical destination names in `public/brand/`:
  - `02. LOGO TETRA BLACK.png` → both `logo-full-color.png` (placeholder) and `logo-monochrome-dark.png`
  - `05. LOGO TETRA WHITE.png` → `logo-monochrome-light.png`
  - `01. LOGO TETRA BLACK.png` → `logomark-only.png` (wordmark stand-in; no proper square mark provided)
  - `06. LOGO TETRA WHITE.png` → `logomark-on-dark.png` (used as source for PWA icons)
- `scripts/generate-pwa-icons.ts` composites the white wordmark on a solid crimson `#DC2954` canvas to produce `icon-192.png`, `icon-512.png`, and `icon-maskable-512.png` (20% safe-zone for Android adaptive masking).
- Numbered originals stay untouched in `brand-assets/`.

### Alternatives Considered
1. **Block setup on receiving full brand kit:** Cleaner long-term, but stalls Phase 1 indefinitely.
2. **Use shadcn defaults / generic placeholder:** Even further from final intent; would require swapping every reference to a generic icon.
3. **Synthesise a logomark via sharp crop:** Possible (extract "ə." from wordmark), but feels worse than using the wordmark as a stand-in until proper assets land.

### Consequences
- ✅ Pre-Phase setup unblocked; PWA install shows a recognisable Tetra icon
- ⚠️ `logo-full-color.png` is currently monochrome black, not the spec'd crimson + gold lockup
- ⚠️ No SVG variants — every logo render is rasterised; minor crispness loss at non-native sizes
- ⚠️ No `favicon.ico` or `apple-touch-icon.png` — Next.js's default `src/app/favicon.ico` will serve until replaced
- ⚠️ `logomark-only.png` is a wordmark, not a square monogram — ill-suited for sidebar compact (32x32) renders

### Phase 1 Polish Follow-ups
- [ ] Rama provides crimson + gold full-color logo (SVG + PNG)
- [ ] Rama provides square logomark "T." or "ə." monogram (SVG + PNG, 512x512+)
- [ ] Rama provides `favicon.ico` (multi-size 16/32/48) and `apple-touch-icon.png` (180x180, crimson bg)
- [ ] Re-run `pnpm brand:place && pnpm brand:icons` after files land

### Future Trigger
When proper brand kit is delivered, drop the numbered-PNG mapping and update `scripts/place-brand-assets.ts` to use canonical filenames in `brand-assets/` directly.

---

## DR-023: Light-mode polish deferred to P5

**Status:** Accepted
**Date:** 2026-05-08

### Context
Sesi 5 redesign master plan (`~/.claude/plans/saya-mau-fokus-polish-eventual-gem.md`) lists light-mode polish as Polish-phase P5 (~4h). Open question whether to fast-track it earlier so the foundation tokens get tested in both themes simultaneously.

### Decision
Light mode is parked at P5. Foundation phases (F1-F4) and all Application phases (A1-A11) target dark mode (the app default). Light tokens are still wired in F1 for forward-compatibility but not actively tested or polished until P5.

### Consequences
- ✅ Reduces F1-F4 scope; one theme to verify per phase
- ✅ Concentrates designer effort where it lands first (dark = default for owners)
- ⚠️ Light-mode bugs may accumulate silently across application phases — need a P5 pass to find/fix them all at once

---

## DR-024: No brand photography in redesign — gradients + iconography only

**Status:** Accepted
**Date:** 2026-05-08

### Context
Master plan §"Open questions" raised whether to commission/integrate Tetra brand photography for hero sections (login, dashboard KPI hero, PDF cover) or rely solely on gradients + iconography.

### Decision
Skip brand photography entirely. All hero/empty/branded moments use the locked Sunrise + Aurora gradients (defined in F1) plus Lucide iconography. Rationale: photos add weight (KB + LCP cost) and Tetra Ops is a daily-use ops app where speed beats imagery.

### Consequences
- ✅ No photo asset pipeline to maintain (no `/public/brand/photos/`)
- ✅ Faster LCP on hero screens
- ✅ Brand stays consistent without depending on photo quality
- ⚠️ Hero moments lean heavily on gradient + typography craft — execute precisely

### Future Trigger
If marketing pages (separate from ops app) ever ship, they may revisit this and use photography there.

---

## DR-025: Empty-state copy generated by Claude (Indonesian, Tetra voice)

**Status:** Accepted
**Date:** 2026-05-08

### Context
Master plan §"Open questions" asked who writes empty-state copy across ~30+ list/table screens. Options: Rama writes manually, or Claude generates in Tetra voice.

### Decision
Claude generates Indonesian copy aligned with Tetra voice (warm, ops-team practical, not overly cute). Generated during the relevant Application phase (A1-A11), reviewed by Rama in PR. Pattern reference: `<EmptyState>` primitive in F3.

### Consequences
- ✅ Consistent voice across all empty states
- ✅ No bottleneck waiting on Rama's wordsmith time
- ⚠️ Rama must spot-check tone in each PR; flag any drift

### Future Trigger
If voice drifts (e.g., AI-generic tone creeps in), pull a few exemplars into a `docs/06_VOICE_GUIDE.md` reference file.

---

## DR-026: Booking publik + portal klien; booking pra-DP terpisah dari `events`

**Status:** Accepted (owner 2026-10-06; rencana lengkap di `docs/RENCANA-BOOKING-PORTAL.md`)
**Date:** 2026-10-06

### Context
PRD W1/W2 dan non-goal "customer self-service portal" ditulis Mei 2026. Sekarang data klien terkumpul manual lewat WA dan sering tercecer. Owner ingin klien memesan, membayar, dan menyetujui desain sendiri. Status lama `draft/confirmed/design_*` sudah dimatikan (20260618); status event sekarang murni berbasis tanggal.

### Decision
- Dokumen ini menggantikan PRD W1, W2, dan non-goal portal.
- Booking dari portal disimpan di tabel baru `client_bookings`. Event Ops baru dibuat lewat `createBookingCore` saat DP diterima. Sejak saat itu event masuk alur yang sudah ada.
- Draf **tidak** mengunci slot. Slot baru ditahan saat ada pembayaran yang menunggu konfirmasi, dan ketersediaan dicek ulang saat itu.
- DP minimal Rp500rb (`booking.dp_minimum`). Lead tanpa DP kedaluwarsa setelah 30 hari (`booking.lead_expiry_days`).
- Status event tidak ditambah. Tahap pipeline (lead → DP → desain → siap → hari H → selesai) dihitung dari data.

### Alternatives Considered
1. **Menghidupkan lagi status `draft/confirmed`:** semua laporan, cron, dan bot yang sudah menyaring 5 status harus diubah. Risikonya tinggi.
2. **Memakai `booking_inbox`:** bentuknya khusus bot (jsonb berkunci Indonesia) dan berhenti di `jadi_event`, padahal portal tetap hidup setelah event dibuat.

### Consequences
- ✅ Lead iseng tidak masuk laporan, jadwal crew, atau `/api/booth/bookings`.
- ✅ Setelah DP, semua fitur lama (crew, rekap, keuangan) berlaku tanpa perubahan.
- ⚠️ Ketersediaan perlu sumber tambahan: booking dengan pembayaran menunggu.

---

## DR-027: Identitas klien = nomor WA, sesi portal sendiri, verifikasi WA dari arah klien

**Status:** Accepted (owner 2026-10-06)
**Date:** 2026-10-06

### Context
Klien tidak boleh dipaksa membuat akun. Owner ingin verifikasi lewat WA karena klien memang chat dengan admin di WA. Bot WA (Baileys) dibatasi 15 `send-text` per hari dan tidak resmi.

### Decision
- Satu orang = satu nomor WA (`portal_people`). Email jadi cadangan.
- Sesi portal **dibuat sendiri, bukan Supabase Auth**: cookie httpOnly, token disimpan sebagai hash, bisa dicabut. Data portal dibaca di server dan dibatasi ke booking milik orang itu.
- **Verifikasi WA terbalik:** klien menekan tombol yang membuka WA dengan pesan berisi kode. Bot menerima pesan itu dan meneruskannya ke `POST /api/bot/portal-verify`. Kode terikat ke nonce browser, berlaku 10 menit, dan dibatasi jumlah percobaannya.
- Cadangannya kode OTP lewat email (Resend, gratis sampai 3.000/bulan).
- Agen AI (Hermes) **tidak** dipakai untuk OTP.

### Alternatives Considered
1. **Supabase Auth phone OTP:** butuh provider SMS, dan klien jadi bercampur dengan user owner/crew di `auth.users` (risiko kena pengecekan peran yang sudah ada).
2. **Bot mengirim OTP:** kena batas 15/hari dan risiko blokir untuk nomor baru.
3. **WhatsApp Cloud API resmi:** ±Rp357 per OTP, harus verifikasi Meta dan pakai nomor terpisah.

### Consequences
- ✅ Gratis, bukti kepemilikan nomor kuat, dan chat dengan admin otomatis terbuka.
- ✅ Klien terpisah total dari auth internal. Ini juga lebih mudah untuk SaaS nanti.
- ⚠️ Butuh perubahan di repo `TETRA WA BOT` (penerima pesan verifikasi + jalur kirim pesan portal di luar batas 15/hari).
- ⚠️ Klien di laptop tanpa WA harus memakai email.

---

## DR-028: Peran per booking, `managed_by`, dan dasbor WO

**Status:** Accepted (owner 2026-10-06)
**Date:** 2026-10-06

### Decision
- `booking_members.role` = `pemesan | pemilik | wo`:
  - Pemesan melihat tagihan dan membayar.
  - Pemilik acara mengurus detail dan desain (termasuk ACC).
  - WO melihat dan mengisi detail. WO juga membayar kalau WO yang memesan.
- `client_bookings.managed_by` = `klien | wo | tetra`. Admin Tetra selalu bisa mengisi.
- WO punya dasbor berisi semua booking tempat ia berperan sebagai WO. WO boleh booking langsung tanpa dicek admin. Channel dicatat `vendor`, dan komisi memakai default di `contacts`.

### Consequences
- ✅ Satu login WO untuk banyak klien. Ini nilai jual untuk SaaS.
- ⚠️ Pemetaan nomor WA WO ke `contacts` vendor harus dijaga, supaya komisi tidak salah.

---

## DR-029: Alur pembayaran portal (transfer manual dan Midtrans Snap)

**Status:** Accepted (owner 2026-10-06)
**Date:** 2026-10-06

### Context
RPC `record_payment_je` hanya menerima actor owner. Akun Midtrans dipakai bersama dengan Tetra Booth (Core API QRIS, `order_id` UUID). Akun produksi belum aktif.

### Decision
- Klien hanya membuat `payment_submissions`. Pencatatan ke `payments` + jurnal selalu lewat `logPaymentCore` yang sudah ada:
  - Transfer manual memakai actor = admin yang mengonfirmasi.
  - Midtrans memakai actor sistem dengan pola `MCP_ACTOR_EMAIL` yang sudah ada.
- Tolak transfer wajib disertai alasan, dan alasannya dikirim ke klien.
- Midtrans memakai **Snap**:
  - `order_id` berawalan `OPS-`.
  - Header `X-Override-Notification` di setiap transaksi mengarah ke `/api/webhooks/midtrans` milik Ops.
  - Signature SHA-512 diverifikasi, lalu status ditanya ulang ke API sebelum dicatat.
  - Dibangun di sandbox sampai akun produksi aktif.
- Biaya Midtrans **ditanggung Tetra**. Klien membayar sebesar nominal tagihan. Uang masuk dicatat penuh ke akun kliring "Saldo Midtrans", dan biayanya dicatat sebagai beban saat pencairan.

### Consequences
- ✅ Tidak ada jalur uang baru di luar RPC yang sudah teruji.
- ✅ Tidak bentrok dengan Booth: webhook Booth mengabaikan `order_id` non-UUID.
- ⚠️ Butuh akun bank baru (Saldo Midtrans) dan kebiasaan mencatat pencairan.

---

## DR-030: File portal di Supabase Storage privat, arsip di Google Drive

**Status:** Accepted
**Date:** 2026-10-06

### Context
Klien harus bisa mengunggah dan melihat file tanpa akun Google. Booth butuh URL frame final yang bisa diunduh server. Sekarang semua bukti dan desain ada di Drive.

### Decision
- Bukti bayar, brief, logo, referensi, dan versi desain disimpan di bucket privat Supabase Storage dan dibuka lewat signed URL berumur pendek.
- Saat DP diterima dan saat desain di-ACC, salinannya diarsip ke folder Drive event, sehingga struktur Drive yang sekarang tetap utuh.
- Setiap upload divalidasi di server: tipe MIME, ukuran, dan untuk desain juga rasio + resolusi minimal (aturan di `INTEGRASI-TETRA-BOOTH.md` §2.3). Gambar klien dikompres di browser.

### Consequences
- ✅ Klien tidak butuh Google. Signed URL bisa dipakai Booth.
- ⚠️ Kuota gratis Supabase 1 GB. Versi draf dihapus setelah acara selesai, dan file final hidup di Drive.

---

## DR-031: Modul desain: tahap rinci, diringkas ke `design_status`

**Status:** Accepted (owner 2026-10-06)
**Date:** 2026-10-06

### Decision
- Tabel `design_requests` (per event per spot) menyimpan `stage` = `brief | dikerjakan | menunggu_review | revisi | acc`. Nilai ini diringkas ke `events.design_status`: brief = belum; dikerjakan, menunggu_review, dan revisi = proses; acc = approved. Design Hub dan bot Telegram tetap bekerja.
- ACC oleh klien tetap melewati gate ukuran frame di `approveDesign`.
- Jalur utama: designer mendesain di Canva/Photoshop, lalu upload PNG overlay ke Ops. Setelah ACC, Booth mengunduh file itu ke R2, dan admin Booth menekan "Pasang desain dari Ops" (disetujui owner, dicatat di papan sinkron). `booth_layout_id` / `booth_preset_id` hanya rujukan opsional.
- Katalog template dikelola di Ops: gambar pratinjau, kategori, ukuran, dan rujukan Booth opsional.
- Revisi maksimal 3 kali (`design.revision_limit` = 3). Setelah 3 kali revisi, klien hanya bisa ACC atau menghubungi admin.
- Designer = `users.is_designer`. Iqbal tetap owner sekaligus designer. Role `designer` tanpa akses keuangan baru dibuat saat ada designer karyawan.

---

## DR-032: Rate limit endpoint publik di Postgres

**Status:** Accepted
**Date:** 2026-10-06

### Decision
Tabel `rate_limits` + RPC `hit_rate_limit(key, limit, window_sec)` dengan fixed window. Kuncinya per IP dan per nomor/email. Rate limit ini dipakai di verifikasi, booking, upload, dan webhook.

### Alternatives Considered
1. **Upstash/Redis:** menambah layanan dan rahasia baru untuk trafik ±puluhan booking per bulan.

### Future Trigger
Kalau trafik publik sampai membebani DB, pindah ke Redis atau Vercel Firewall.

---

## DR-033: Domain: `tetraphoto.com/booking` dan `/akun` lewat Next.js Multi-Zones

**Status:** Superseded by DR-036 (2026-10-07)
**Date:** 2026-10-06

### Decision
- Website marketing (repo `TETRA PHOTOBOOTH WEBSITE`) me-rewrite `/booking`, `/akun`, dan aset Ops ke aplikasi Ops.
- Ops memakai `assetPrefix` dan `serverActions.allowedOrigins: ['tetraphoto.com']`.
- Dashboard admin tetap di domain Ops.
- Fase 1 diuji dulu di domain Vercel Ops.

### Alternatives Considered
1. **Subdomain `booking.tetraphoto.com`:** lebih sederhana, tapi terasa seperti aplikasi lain. Ini dijadikan cadangan.

### Consequences
- ⚠️ Link antar-zona harus `<a>`, bukan `<Link>`.
- ⚠️ Vercel Hobby bersifat non-komersial. Naik ke Pro sebelum booking dibuka luas.

---

## DR-034: Kebijakan pembatalan dan pindah tanggal

**Status:** Superseded by DR-035 (2026-10-07)
**Date:** 2026-10-06

### Decision
- **Tetra membatalkan:** semua pembayaran dikembalikan penuh.
- **Force majeure:** pindah tanggal gratis. Kalau tidak bisa, uang dikembalikan dikurangi biaya pembatalan.
- **Biaya pembatalan** = Rp500.000 (sama dengan DP minimal, `booking.cancellation_fee`). Angka ini menggantikan "biaya riil" yang tadinya harus dirinci per kasus.
- **Klien membatalkan:**
  - H-30 atau lebih: semua pembayaran dikembalikan dikurangi biaya pembatalan.
  - H-29 sampai H-8: dikembalikan 50% dari total pembayaran, dengan potongan paling sedikit sebesar biaya pembatalan.
  - H-7 sampai hari H: tidak dikembalikan.
- **Pindah tanggal:** gratis selama slot tersedia, dengan tanggal baru paling lambat 6 bulan dari tanggal awal. Lewat dari itu dianggap batal.
- Syarat ini tampil dan disetujui di form booking bersama persetujuan PDP. Versinya disimpan di `booking.terms_version`.
- Refund dijalankan admin secara manual. Portal hanya menampilkan perkiraan nominal refund.

---

## DR-035: Kebijakan refund & pindah tanggal = halaman resmi tetraphoto.com

**Status:** Accepted (owner 2026-10-07)
**Date:** 2026-10-07

### Context
Setelah DR-034 disepakati, ternyata tetraphoto.com sudah menayangkan Syarat & Ketentuan, Kebijakan Refund, dan Kebijakan Privasi resmi dengan angka berbeda. Dua versi aturan yang berbeda akan membingungkan klien dan menyulitkan saat ada sengketa.

### Decision
- Sumber tunggal = halaman legal di tetraphoto.com. Portal (`/booking/syarat`) hanya merangkum dan menautkan.
- DP (minimal Rp500rb) ditahan sebagai biaya pembatalan, tidak dikembalikan.
- Pembayaran di luar DP saat klien batal: lebih dari H-14 kembali penuh; H-14 sampai H-3 kembali 50%; kurang dari H-3 tidak kembali (`refundEstimate`).
- Pindah tanggal tanpa biaya, diajukan paling lambat H-30, selama tanggal pengganti tersedia (`rescheduleError`).
- Tetra yang membatalkan: semua pembayaran termasuk DP dikembalikan.

### Consequences
- ✅ Satu aturan untuk website, portal, dan admin.
- ⚠️ Mengubah kebijakan = ubah halaman website, ringkasan portal, `refundEstimate`/`rescheduleError`, lalu naikkan `booking.terms_version`.

---

## DR-036: Domain Ops & portal = booking.tetraphoto.com

**Status:** Accepted (owner 2026-10-07, disampaikan lewat sesi Booth)
**Date:** 2026-10-07

### Decision
- Ops (admin + `/booking` + `/akun`) dilayani di subdomain `https://booking.tetraphoto.com`, menggantikan rencana Multi-Zones DR-033. Alamat `tetra-ops-lac.vercel.app` tetap hidup sebagai alias selama transisi.
- Semua URL absolut di kode memakai `NEXT_PUBLIC_APP_URL` (satu helper `appUrl()`), tanpa alamat Vercel yang di-hardcode.
- Website tetraphoto.com menautkan "Booking Online" ke domain ini.

### Consequences
- ✅ Klien tidak lagi melihat alamat vercel.app; tidak perlu `assetPrefix`/rewrite lintas aplikasi.
- ⚠️ Saat DNS aktif: ganti `NEXT_PUBLIC_APP_URL` (Vercel + `.env.local`), tambah redirect URL Supabase Auth, dan set `TETRA_OPS_ORIGIN` di bot WA (bot menolak `pdf_url` dari origin lain).

---

## DR-037: Domain tim = team.tetraphoto.com, domain klien = booking.tetraphoto.com

**Status:** Accepted (owner 2026-10-07)
**Date:** 2026-10-07

### Decision
- `ops.tetraphoto.com` tidak dipakai karena sudah menjadi Mission Control Hermes (VPS Sumopod); owner memilih `team.tetraphoto.com`.
- Satu aplikasi, dua domain. `booking.tetraphoto.com` hanya untuk klien: `/` = form booking, `/akun` = portal. Owner & crew memakai `team.tetraphoto.com` (login, dashboard, crew).
- Proxy mengalihkan halaman tim yang dibuka di domain booking ke ops, dan halaman klien yang dibuka di ops ke booking. Aktif hanya kalau env `OPS_HOST` diisi. `/api/*` tidak pernah dialihkan.
- `NEXT_PUBLIC_APP_URL` = domain ops (link Telegram, dokumen, admin); `PORTAL_BASE_URL` = domain booking (link WA ke klien, `portal_url` untuk Booth).

### Consequences
- ✅ Klien tidak pernah melihat halaman internal; tim punya alamat sendiri.
- ⚠️ Saat beralih: Supabase Site URL/Redirect ke ops, bot `TETRA_OPS_ORIGIN` ke ops (link PDF ikut `NEXT_PUBLIC_APP_URL`).

---

## DR-038: File portal klien di Cloudflare R2, bukan Supabase Storage

**Status:** Accepted (owner 2026-10-07)
**Date:** 2026-10-07

### Decision
- Bukti transfer, file desain (referensi/logo, versi PNG), dan pratinjau template disimpan di bucket R2 privat `tetra-ops-portal`, di akun Cloudflare yang sama dengan Tetra Booth tetapi bucket & kunci terpisah (Account API token, Object Read & Write, hanya bucket ini; terbukti 403 ke bucket Booth).
- Akses lewat endpoint S3 `{akun}.r2.cloudflarestorage.com` dengan SigV4 buatan sendiri (`src/lib/storage/r2.ts`, tanpa SDK). `*.r2.dev` tidak dipakai (diblokir Internet Positif, lihat Booth DECISIONS #63).
- Upload: server memvalidasi tipe & ukuran, lalu memberi URL PUT 15 menit yang ikut menandatangani `content-type` + `content-length`, jadi R2 menolak file yang beda tipe/ukuran. Baca: URL GET bertanda tangan (bukti 10 menit, portal 1 jam, `frame_url` Booth 7 hari = batas SigV4).
- CORS bucket: GET/PUT/HEAD dari booking., team., tetra-ops-lac.vercel.app, localhost:3000.
- Bucket Supabase `portal-private` dibiarkan (kosong saat pindah, tidak ada data dimigrasi).

### Consequences
- ✅ Kuota 10 GB gratis + unduhan tanpa biaya; pembersihan otomatis file draf tidak mendesak.
- ✅ Kebocoran kunci satu aplikasi tidak membuka file aplikasi lain; retensi/purge Booth tidak menyentuh file Ops.
- ⚠️ Env `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` wajib di Vercel; tanpa itu upload portal gagal.

---

## DR-039: Booking publik & halaman booking klien = desain v4

**Status:** Accepted (owner 2026-10-07)
**Date:** 2026-10-07

### Decision
- `/booking` (booking.tetraphoto.com) dibangun ulang mengikuti handoff `docs/design/booking-v4` (prototipe Claude Design): 14 layar wizard + pembuka + sukses, HP dan desktop (≥1024px, panel kiri kontekstual 600px). Kode di `src/components/portal/booking/`; state machine murni di `logic.ts` (+ test). Perbandingan berdampingan di `docs/design/booking-v4/compare/`.
- Verifikasi WA **tetap klien yang mengirim kode** ke WA Tetra (DR-027), bukan OTP keluar seperti di prototipe: layar "Kirim kode ke WhatsApp Tetra" menampilkan kode di 6 kotak + tombol Buka WhatsApp, lanjut otomatis setelah bot menerima. Cadangan email memakai 6 kotak ketik seperti prototipe.
- "Cek & kirim": dua centang — persetujuan data & syarat (wajib, UU PDP) + izin portofolio (opsional, `detail.izin_portofolio`).
- Halaman booking klien: bagian atas persis desain (gerbang 3 data = `missingForDp`, kartu Bayar DP sebesar DP minimal ke rekening default, "Boleh menyusul" accordion autosave); bagian lain (tahapan, pelunasan, galeri, desain, dokumen, anggota, ubah jadwal) dipertahankan di bawahnya.
- Data baru: jenis acara `engagement`; paket combo (Photo Stage/Magazine + Photobooth) kini punya baris 2R & polaroid berharga sama dengan 4R (migrasi `20261008_booking_v4.sql`); `detail.email`, `detail.backdrop` (tetra/client/later), `detail.backdrop_warna`.

### Consequences
- ✅ Copy, warna, ukuran, dan alur sama dengan prototipe; tanpa select/date/time picker bawaan.
- ⚠️ Selisih yang disengaja: tanpa skeleton palsu 600ms di layar paket (katalog sudah dimuat server); katalog "Intip desain" masih 6 tema contoh sampai template asli ada; draf hanya tersimpan di browser (belum autosave server sebelum dikirim); padding atas/bawah HP menyesuaikan browser asli (tanpa status bar mockup).

---

## DR-040: Dashboard klien = kerangka admin Tetra Booth

**Status:** Accepted (owner 2026-10-07)
**Date:** 2026-10-07

### Decision
- `/akun` dan `/akun/booking/[kode]` memakai kerangka yang sama dengan admin Tetra Booth (`tetra-booth/apps/web/app/admin/(app)`): sidebar putih 236px (item aktif butter + border tinta, kartu pengguna putus-putus + Keluar), top bar + laci `<dialog>` di bawah 1024px. Kode: `src/components/portal/dash/`.
- Dashboard booking: kepala halaman (judul, tanggal · venue, chip status, kode), kartu **Langkah berikutnya** (satu aksi sesuai tahap: lengkapi data → bayar DP → menunggu verifikasi → desain → pelunasan → galeri) + stepper 5 tahap, 4 kartu statistik layered (Hari acara, Pembayaran, Desain frame, Galeri), lalu bagian Pembayaran · Data acara | Desain frame · Galeri · Dokumen · Orang · Ubah jadwal.
- Galeri memakai `GET /api/ops/events/{project}` Booth (kontrak §5) + field aditif Booth #185 `cover_url`, `thumbs` (≤6, presigned 1 hari, tidak disimpan). Tidak di-iframe. Tetap di balik `portal.gallery_enabled` sampai env `TETRA_OPS_*` di Vercel Booth terisi.
- Kartu "Isi dashboard kamu" (sementara) dihapus — digantikan kartu statistik + langkah berikutnya.
- Event buatan admin bisa diberi dashboard: kartu **Dashboard klien** di detail event Ops (owner) → `inviteClientDashboard` membuat `client_bookings` status `resmi` yang menempel ke event (idempoten per event, `terms_version = "undangan-admin"`) + anggota `pemesan` dari WA klien, lalu kirim link lewat bot. Event yang desainnya sudah approved di Design Hub atau tanggalnya lewat tidak dibuatkan permintaan desain portal.

---

## Template for New Decisions

```markdown
## DR-XXX: [Decision Title]

**Status:** Accepted
**Date:** YYYY-MM-DD

### Context
[Why was this decision needed? What was the situation that forced a choice?]

### Decision
[What did we choose?]

### Alternatives Considered
1. **[Alternative 1]:** [Pros and cons]
2. **[Alternative 2]:** [Pros and cons]

### Consequences
- ✅ [Positive consequence]
- ✅ [Positive consequence]
- ⚠️ [Trade-off or risk]
- ⚠️ [Trade-off or risk]

### Future Trigger (optional)
[Conditions under which this decision should be revisited]
```

---

**End of Decision Log**

*Next document: [13_ONBOARDING_WIZARD.md](./13_ONBOARDING_WIZARD.md)*

## DR-041: Guest Cam = add-on berbayar; extend 3+ crew Rp750rb/jam

**Status:** Extend Accepted; **harga Guest Cam DITAHAN** (owner 2026-10-08) — owner membahas harga bertingkat per jumlah tamu di sesi Booth. Add-on Guest Cam disembunyikan dari booking publik (`is_public=false`) sampai final; Booth v1 juga belum punya cetak on-site, jadi "+ Print" belum bisa dijalankan.
**Date:** 2026-10-08

### Decision
- Harga dari riset Booth (`TETRA BOOTH APP/riset-bisnis-2026-10/competitors-b2c.md` §D3, 6 Okt 2026): **Guest Cam Digital Rp750rb/acara** (s.d. 300 tamu, album gabungan dengan booth, ucapan suara, simpan 6 bulan), **Guest Cam + Print Rp1,5 jt/acara** (cetak di printer booth). Upsell admin-only (tidak publik): tamu tak terbatas +Rp250rb, simpan 1 tahun +Rp150rb.
- Guest Cam **selalu add-on**, tidak termasuk di paket mana pun. Gratis hanya lewat campaign (mis. "booking photobooth sekarang dapat free Guest Cam") → dicatat sebagai `event_bonuses` atau kode promo.
- Extend: paket 2 crew tetap **Rp500rb/jam**; paket combo (`photostage_combo`, `magazine_combo`, 3+ crew) **Rp750rb/jam** (add-on terpisah "Tambahan Durasi 1 Jam (3+ crew)").
- Harga Photo Stage tetap pricelist website (keputusan 7 Okt di sesi Booth); tier Essential/Live/Signature riset TIDAK dipakai.
- Aturan di `src/lib/portal/core.ts` (`addonFits`, `addonMax`, `GUEST_CAM`): extend sesuai paket; Guest Cam Digital vs + Print pilih salah satu, maks 1; + Print hanya paket ber-photobooth. Server (`quoteSelection`) dan wizard memakai aturan yang sama.
- Ops mengirim modul `guest_cam` ke Booth kalau event punya add-on **atau bonus** Guest Cam (`modulesFor(serviceType, addonNames)`).
- Pricelist website tetraphoto.com perlu diperbarui (catatan di repo website `docs/UPDATE-PRICELIST-2026-10.md`).

## DR-042: Katalog Guest Cam final — tier per tamu, cetak, Print Station, TV, paket "Guest Cam saja"

**Status:** Accepted (owner 2026-10-08) — menggantikan harga Guest Cam rata di DR-041 (extend DR-041 tetap).
**Date:** 2026-10-08

### Decision
- Harga & HPP: `TETRA BOOTH APP/handoff/REKAP-PRICING-GUEST-CAM-ADDON.md` (ACC owner 8 Okt). Disimpan di `addons` (`price` + `hpp` owner-only), dikelompokkan `addon_group`: `guest_cam` (S100 450rb · M200 600rb · L300 750rb · XL500 950rb · tak terbatas 1,2jt), `guest_print` (ukuran × tier) + `guest_print_100` (per 100, untuk tak terbatas), `print_station` (Bogor 750rb / luar Bogor 1,2jt), `print_station_extend` 150rb/jam, `tv` 1,5jt, `guest_cam_extra` (simpan 1 tahun 150rb, kartu tambahan 60rb/box).
- **Guest Cam saja** dijual di wizard sebagai kategori paket baru `guest_cam` (enum `service_type`): paket Rp0 (constraint `positive_price` dilonggarkan khusus kategori ini), harga = tier wajib; wizard melewati durasi/format/backdrop; tidak mengunci unit booth di cek jadwal.
- Aturan (`addonFits`/`addonRuleError`/`settleAddons` di `src/lib/portal/core.ts`, dipakai wizard & server): satu tier; cetak satu tier dengan Guest Cam & ukuran ikut cetakan booth; tanpa printer booth wajib Print Station (kota mengandung "Bogor" → Bogor); TV hanya paket ber-crew atau Guest Cam saja + Print Station; add-on booth lain tidak untuk Guest Cam saja.
- Diskon bundling −15% **ditunda** (owner). Campaign gratis Guest Cam S → `event_bonuses`.
- Booth v0.9: `guest_cam_max_guests`, `guest_cam_print`, `guest_cam_print_size`, `guest_card_design` (klien pilih di tab Desain dashboard, katalog `GET booth/api/guest-cards`).
- Quotation: extend combo memakai Rp750rb/jam (`extraHourPrice`), sebelumnya hardcode Rp500rb.
- Form event admin (`booking-form.tsx`) memakai aturan yang sama (`settleAddons`/`pickAddon`): blok Guest Cam (tier pill, cetak, Print Station otomatis, upsell, desain kartu QR), add-on lain disaring sesuai paket; kombinasi yang tetap lolos (event lama) **diperingatkan, tidak diblok** (owner). Service Type Guest Cam: paket otomatis, tanpa ukuran/unit/backdrop; `listMissingFields` tidak menuntut backdrop untuk `guest_cam`.
- Desain kartu QR disimpan di `events.guest_card_design` (sumber kebenaran setelah jadi event; dashboard klien & form admin menulis ke sana, ikut terbawa saat DP diterima).

## DR-043: Dashboard bersama WO ↔ klien + panduan pertama masuk

**Status:** Accepted (owner 2026-10-09)
**Date:** 2026-10-09

### Decision
- **Siapa membayar ke Tetra** per booking ber-WO (`client_bookings.payer`): `klien` = klien bayar penuh ke Tetra, komisi ke WO (`vendor_commission_mode = commission`); `wo` = klien bayar ke WO, WO bayar ke Tetra (`upfront_cut`). Bawaan: mode komisi event → `contacts.commission_mode` vendor. WO menetapkannya di kartu "Atur dulu booking ini" (Ringkasan) / "Pengaturan klien" (Orang & akses); terkunci setelah booking resmi. Saat DP diterima, pilihan ini mengisi `vendor_commission_mode` event.
- **Harga untuk klien** (`client_price_visible`, bawaan false): kalau WO yang membayar, WO memilih klien melihat harga/tagihan/dokumen (tanpa tombol bayar) atau tidak. Komisi/potongan WO–Tetra tidak pernah terlihat klien.
- Aturan tunggal `portalAccess` (core.ts) + `bookingAccess` (data.ts) dipakai halaman dan aksi bayar (`requestProofUpload`, `submitDpTransfer`, `submitPelunasanTransfer`): `canPay` (tombol bayar) dipisah dari `seeMoney` (lihat harga, tab Pembayaran & Dokumen, kartu statistik). Kebocoran lama ditutup: kartu statistik Pembayaran tampil ke pemilik acara.
- Tampilan dibedakan: banner peran (WO: klien & cara bayar; klien: "diurus oleh WO" + chat WO), label Orang & akses per sudut pandang (Klien / WO-vendor), ajakan + panduan 3 langkah "Undang klien", Siapa-bisa-apa versi WO. Klien undangan WO tidak melihat Ubah jadwal.
- **Panduan pertama masuk** (`portal_people.onboarded_at`): dialog 4 langkah, isi beda untuk WO / klien undangan WO / pemesan; muncul sekali, bisa dibuka lagi lewat "Panduan dashboard" di sidebar (`?panduan=1`).
- Undangan dari Ops (kartu Dashboard klien) bisa ke **Vendor/WO** (peran `wo`, dasbor rekanan) atau **Klien**; klien di event vendor potongan-langsung masuk sebagai pemilik (tanpa harga Tetra).

## DR-044: Dasbor rekanan — satu undangan per vendor

**Status:** Accepted (owner 2026-10-09)
**Date:** 2026-10-09

### Decision
- `vendor_members (contact_id, person_id)`: orang portal yang mewakili kontak vendor. Undangan "Vendor / WO" dari kartu Dashboard klien di Ops mendaftarkan orang ke kontak `events.vendor_contact_id`; semua event vendor itu (lampau + mendatang + yang dibuat nanti) otomatis punya dashboard (`ensureEventBooking`, `src/lib/portal/event-booking.ts`) dan orang itu jadi anggota `wo` (`syncVendorBookings`, dipanggil saat undangan & tiap buka `/akun`).
- `/akun` untuk rekanan = **Dasbor rekanan**: kartu Acara mendatang · Perlu tindakan (klien belum diundang, data kurang, belum DP, desain belum ACC ≤30 hari, sisa tagihan) · Tagihan ke Tetra (event potongan langsung) · Komisi (event mode komisi: `vendor_commission_amount`, dibayar = `commission_payouts` vendor aktif); daftar acara dengan cari + filter (Mendatang / Perlu tindakan / Selesai / Semua); rekap komisi per event. Owner setuju komisi tampil ke vendor dan event lama ikut.
- Booking pribadi orang itu (bukan WO) tetap tampil di bawahnya sebagai "Booking kamu".

## DR-045: Link undangan pribadi + halaman masuk yang membedakan klien & rekanan

**Status:** Accepted (owner 2026-10-09)
**Date:** 2026-10-09

### Decision
- Undangan WA (Ops → klien/vendor, WO/pemesan → anggota, WO booking → klien) berisi **link pribadi** `/akun/masuk/<token>` (`portal_invites`, hash token, 14 hari, boleh dipakai ulang selama berlaku). Halaman sambutan menyebut nama penerima, peran, dan isi undangan (mis. "Dasbor rekanan Partner Organizer · 19 acara"); tombol "Buka …" membuat sesi tanpa kode WA (`acceptInvite`). Sesi dibuat lewat tombol (bukan saat link dibuka) supaya pratinjau link WhatsApp tidak memakainya. Link kedaluwarsa → halaman penjelasan + masuk pakai WA.
- Halaman masuk `/akun` (belum login): pilihan "Saya klien acara / Saya vendor / WO" (penjelasan & fitur berbeda; login tetap nomor WA), 3 langkah cara masuk, bantuan ke admin.
- Visual mengikuti wizard booking (`AuthShell`, `src/components/portal/dash/auth-shell.tsx`): panel warna + lingkaran pastel bergaris tinta + kartu fitur layered; di HP kartu aksi tampil sebelum daftar fitur.

## DR-046: Pusat Vendor — satu halaman kelola rekanan

**Status:** Accepted (owner 2026-10-09)
**Date:** 2026-10-09

### Decision
- `/vendors/[id]` (owner) = Pusat Vendor: hero emerald (mode kerja sama, status, akses dasbor) + tab **Ringkasan** (acara mendatang, pendapatan YTD, komisi belum dibayar, tagihan potongan langsung, acara terdekat, rekanan sekilas) · **Acara** (semua event vendor + komisi dibayar/belum atau sisa tagihan) · **Tim & akses** (daftar orang vendor `vendor_pics` dengan peran Owner/Planner/PIC lapangan/Admin; undang ke dasbor, kirim ulang link pribadi, cabut akses; terakhir aktif) · **Fitur rekanan** · **Kerjasama & komisi** (penjelasan 2 mode + ke form edit & bayar komisi). Daftar `/vendors` kini membuka Pusat Vendor.
- `contacts.vendor_settings` (src/lib/vendor-settings.ts, kosong = bawaan): `portal_enabled` (tutup dasbor & akses WO semua acara vendor — `vendorContactsOf`, `loadMyBooking`, `rekananRows`), `show_commission` (komisi di dasbor rekanan), `can_invite_clients` (WO boleh undang klien — UI & `inviteMember`), `client_price_visible_default` (bawaan booking baru via `ensureEventBooking`), `partner_level` (Reguler/Prioritas/Jeda sementara, internal).
- Cabut akses = hapus `vendor_members` + peran `wo` di booking acara vendor itu (booking lain orang itu tetap).

## DR-047: Mode Demo permanen untuk testing

**Status:** Accepted (owner 2026-10-09)
**Date:** 2026-10-09

### Decision
- `events.is_demo` + `client_bookings.is_demo`. Event demo SELALU `deleted_at` terisi → tersaring dari semua yang memakai `deleted_at IS NULL` (KPI, laporan keuangan, digest/notifikasi Telegram, TBC reminder, cek jadwal, feed & webhook Booth, AI/MCP). Portal sengaja menampilkannya: `syncVendorBookings`/`rekananRows` (`deleted_at IS NULL OR is_demo`), dashboard booking membaca event per id. Booking demo disaring dari antrean `/operations/portal` dan cek jadwal; notifikasi pembayaran/permintaan/desain dilewati; `emitBoothEvent` menolak event demo.
- Tidak pernah ada pembayaran/jurnal demo: "DP/pelunasan diterima" = `simulateDemoPayment` (hanya angka event demo + status pengajuan).
- `/settings/demo` (owner, tab "Mode Demo"): buka dasbor vendor demo / dashboard klien demo lewat link pribadi sekali ketuk, simulasikan bukti bayar demo, reset data demo. Data: vendor "DEMO · Rekanan Contoh" (diarsipkan → tidak muncul di daftar/form), akun Sari (vendor, 6289900009901) & Nadia (klien, 6289900009902), PRJ-DEMO-01..04 (potongan langsung, komisi, selesai, pribadi), 1 booking draf. Booking yang dibuat akun demo lewat wizard otomatis `is_demo` (src/lib/demo-phones.ts).

---

## DR-048: Template frame — Booth jadi studio, Ops jadi etalase; klien boleh unggah desain sendiri

**Status:** Accepted (owner 2026-10-09)
**Date:** 2026-10-09

### Context
Katalog desain Tetra banyak, dan sebelumnya tiap template perlu diedit di Photoshop per acara (nama & tanggal). Booth sudah punya editor lengkap (teks native, 22 font + upload, font pack, chroma key, deteksi slot, versi). Mengelola template di dua tempat = dobel kerja.

### Decision
- **Booth = studio**: overlay PNG dibuat tanpa teks (Photoshop/Canva), teks & font diatur di editor Booth, berlaku untuk banyak acara. **Ops = etalase**: `/design/templates` menarik katalog Booth (`syncBoothTemplates`, `GET /api/ops/templates`), mengatur tampil/sembunyi, unggulan, tema, dan memantau berapa kali dipilih. Template PNG manual (teks bawaan) tetap didukung, dengan chroma key + deteksi slot di browser.
- Klien memilih template Booth teks-otomatis → isi teks (judul, subjudul, tanggal) → "Pakai template ini" → langsung ACC tanpa designer (`applyAutoTemplate`); Booth memasang layout + teks (`design.source = template`, `design.texts`). Template manual tetap lewat antrean designer.
- Klien boleh **unggah desain sendiri** (mode `upload`): diolah di browser (chroma key otomatis/warna pilihan, deteksi kotak foto, cek ukuran vs pesanan), dicek ulang di server (header PNG, rasio §2.3), lalu langsung ACC; designer dikabari untuk mengecek sebelum dipasang di Booth (pilihan owner: tanpa antrean).
- `src/lib/design/chroma.ts` & `detect.ts` disalin dari Booth `packages/editor` (pure); perubahan algoritma dimulai di Booth.
- Data: `design_templates` + `source`/`text_mode`/`preview_url`/`featured`/`booth_layout_version`/…; `design_requests.mode` + `upload`; `design_versions.source`/`uploaded_by_person`/`slot_count` (migrasi 20261011).

### Pending (sisi Booth)
Metadata `category`/`text_mode`/`ops_visible` di layout, endpoint katalog, variabel teks baru, pasang layout otomatis untuk `source = template` — diusulkan di papan OPS-BOOTH-SYNC 2026-10-09. Sampai itu live, etalase hanya berisi template manual dan tombol Sinkron menjawab "katalog Booth belum tersedia".

---

## DR-049: Uang jalan crew (petty cash per acara)

**Status:** Accepted (owner 2026-10-10)
**Date:** 2026-10-10

### Context
Owner sering memberi crew uang di muka (tunai, transfer, top-up GoPay) untuk bensin, parkir, tol, transport online. Belum ada pencatatannya: sisa uang bercampur dengan fee, dan owner menghitung manual berapa yang harus ditransfer.

### Decision
- Istilah: **uang jalan**. Akun baru **1-320 Uang Jalan Crew** (aset/piutang ke crew). Buku per acara per crew: tabel `uang_jalan` (kind `beri` / `kembali` / `potong_fee`, dibatalkan lewat `is_reversed` + jurnal pembalik — tidak ada hapus).
- Owner (halaman rekap event, panel "Uang jalan crew"): catat uang jalan keluar (Dr 1-320 / Cr kas-bank, guard saldo), terima sisa (Dr kas-bank / Cr 1-320), batalkan catatan.
- Crew (form rekap, bagian Transportasi): lapor menerima uang jalan (tunai/transfer, nominal, siapa pemegang); biaya yang "belum dipilih yang bayar" otomatis ke pemegang; ringkasan diterima − terpakai = sisa/kurang; pilih sisa **dipotong dari fee** (bawaan) atau **dikembalikan**. Crew tidak pernah melihat angka fee (owner kadang memberi lebih).
- Pengeluaran yang dibayar dari uang jalan tetap diperlakukan sebagai talangan crew (reimbursement → 2-100 saat settle) — settle_event tidak diubah.
- `payCrewFee` memotong saldo uang jalan: Dr 2-100 total / Cr 1-320 potongan / Cr bank sisa (`potongFee`). Contoh: uang jalan 200rb, terpakai 150rb, fee 150rb → transfer 100rb. Kalau crew memilih mengembalikan sisa, yang dipotong hanya bagian terpakai. `unpayCrewFee` ikut membatalkan potongan.


---

## DR-050: Rekanan bisa daftar sendiri & diundang bot WA (status calon)

**Status:** Accepted (owner 2026-10-22, lewat sesi HERMES)
**Date:** 2026-10-22

### Context
Bot WA rutin ngobrol dengan calon rekanan (WO/EO/venue/vendor). Owner ingin mereka minimal punya akun vendor dulu supaya melihat sistemnya. Sebelumnya akun vendor hanya bisa dibuat owner lewat Pusat Vendor (`inviteVendorPerson`).

### Decision
- **Satu mesin** `ensureVendorSignup` (`src/lib/portal/vendor-signup.ts`) untuk dua pintu: halaman publik `/rekanan/daftar` (portal) dan `POST /api/bot/undang-vendor` (bot). Isinya sama dengan undangan owner: `contacts` vendor + `portal_people` + `vendor_members`. Tidak ada sistem akun/undangan kedua.
- **Status calon** = `vendor_settings.partner_level = "calon"` (label "Calon · perlu ditinjau" di Pusat Vendor); owner meninjau dan mengganti ke Reguler/Prioritas. Isian pendaftaran (jenis, kota, IG, sumber, wa_jid) di kolom baru `contacts.vendor_signup` (migrasi aditif 20261022).
- **Idempoten per nomor**: anggota vendor → vendor itu; nomor tercatat sebagai nomor/PIC vendor lama → ditautkan ke vendor lama. **Nama usaha yang mirip tidak menautkan** — menautkan membuka acara & komisi vendor itu, dan nama bukan bukti; owner diberi peringatan "nama mirip vendor lama".
- **Bukti nomor**: halaman daftar hanya menerima verifikasi kode WA (opsi email disembunyikan, `daftarRekanan` menolak sesi tanpa `wa_verified_at`). Jalur bot tidak memverifikasi nomor, jadi link masuk sekali-ketuk hanya diberikan untuk akun calon yang masih kosong; selain itu bot memberi `/akun` (masuk dengan kode WA).
- **Nomor tim** (`system_config.tim_wa` + nomor WA user) ditolak. Rate limit: halaman 10/jam per IP + 5/jam per nomor; API 20/jam per nomor.
- Tetra Ops **tidak mengirim WA** di jalur bot (bot yang menyampaikan link). Owner dikabari lewat Telegram grup owner + notifikasi in-app — bukan grup WA admin (yang dibatasi owner untuk booking/pembayaran).
- Dasbor rekanan tanpa acara menampilkan sambutan + cara kerja + skema resmi (**komisi 10% atau potongan 10% dari harga publish**, satu angka untuk semua; harga khusus vendor lain tidak pernah tampil) + contoh dasbor berlabel "CONTOH" (data rekaan, tidak bisa dibuka).
- Kontrak API: `docs/06_API_SPEC.md` §20.

---

## DR-051: KPI konversi lead WA — lead ditandai converted otomatis dari event

**Status:** Accepted (owner 2026-10-22, lewat sesi HERMES)
**Date:** 2026-10-22

### Context
Semua lead bot WA (`whatsapp_bot_leads`, satu baris per pesan/intent) berstatus `new`; tidak pernah ada yang ditandai converted, jadi konversi bot tidak terukur. Hermes tidak bisa mencocokkan sendiri karena tool event tidak memuat nomor klien.

### Decision
- **Satu aturan di database**: `wa_lead_convert(event_id)` + pemicu `events_wa_lead_convert` (AFTER INSERT / UPDATE OF client_wa, pic_wa). Semua jalur booking (portal, input owner, booking dari bot) berakhir di `events`, jadi satu pemicu menangkap semuanya. Gagal menandai tidak menggagalkan simpan event.
- Cocok = 9 digit terakhir `client_wa`/`pic_wa` event = nomor lead, dan lead masuk **sebelum** event dibuat. Hanya status `new`/`contacted` yang belum pernah dikonversi — `ignored`/`converted` manual tidak ditimpa; sekali saja (`converted_at`). Kolom baru: `converted_at`, `converted_event_id` (booking portal bisa dicari lewat `client_bookings.event_id`).
- **Hanya event direct** (dan relasi): event lewat vendor dilewati — nomornya PIC rekanan (WO/EO yang sering chat bot), bukan klien hasil chat. Event demo/dihapus/legacy dilewati.
- Tool MCP baca `kpi_konversi_wa { dari, sampai }` (scope finance — nilai booking bukan untuk crew; juga dibuka untuk `MCP_SALES_TOKEN` atas permintaan owner untuk laporan CS). Definisi: lead_wa = nomor unik yang **pertama kali** chat di rentang (tanpa nomor tim `tim_wa`); converted = event direct **dibuat** di rentang yang berasal dari lead WA; konversi = converted / lead_wa; minggu Senin–Minggu WIB.
- Backfill sejak 1 Sep 2026 lewat fungsi yang sama, DRY-RUN dulu (DO-block di-rollback), apply setelah owner setuju.

---

## DR-052: Bot WA mengenali klien yang sudah booking

**Status:** Accepted (owner 2026-10-27, lewat sesi HERMES: "tolong perbaiki yang bermasalah")
**Date:** 2026-10-27

### Context
Audit chat bot WA 27 Okt: klien yang sudah booking (Aisy, 28 Nov) dijawab seperti calon klien — "28 November masih kosong… aman", lalu ditanya ulang tanggal & jam. Bot tidak punya cara andal tahu sebuah nomor sudah punya acara (catatan booking lokal bot hanya berisi alur DP lewat bot).

### Decision
- Endpoint baca `POST /api/bot/klien {phone}` (auth bot yang sama dengan `/api/bot/booking`). Cocok = 9 digit terakhir `client_wa`/`pic_wa`, aturan yang sama dengan DR-051. Hanya acara hari ini & mendatang, tidak dibatalkan, bukan demo.
- Output tanpa nominal uang: tanggal, jam, paket, venue, nama acara, `status_bayar` (`belum`/`dp`/`lunas`), `lewat_vendor`.
- Bot memanggilnya sekali per giliran (cache singkat) dan memberi AI konteks "klien sudah booking"; gagal = lanjut tanpa konteks.
- Kontrak API: `docs/06_API_SPEC.md` §21.

---

## DR-053: Persetujuan kirim dokumen juga di aplikasi + menu Billing

**Status:** Accepted (owner 2026-11-16: "tombol approve dan kirim ke kliennya pengen ada di aplikasi juga bukan hanya di telegram")
**Date:** 2026-11-16

### Context
Dokumen uang (quotation dari bot WA/agent, kuitansi/nota setelah bayar, BAST digest pagi) hanya bisa disetujui lewat tombol Telegram "Kirim ke klien" (`doc_send_requests`). Di aplikasi tidak ada tanda dokumen sedang menunggu, tidak ada notifikasi, dan tombol editor "Kirim ke klien via WA" tidak menutup permintaan Telegram (bisa kirim dobel). Per 16 Nov ada 34 permintaan yang tak pernah ditap sejak 27 Sep.

### Decision
- Antrean = permintaan belum ditangani **≤14 hari**, dokumen belum `delivered_at`, tidak void (`src/lib/documents/pending-approval.ts`, satu sumber untuk badge menu, kotak "Perlu persetujuan" di daftar Dokumen, banner di halaman dokumen). Permintaan lama tidak ikut (sengaja, supaya tidak muncul 34 sekaligus).
- "Setujui & kirim" memakai dialog kirim yang sudah ada (pesan bisa diubah). "Abaikan" = tutup tanpa kirim (`result.how = dismissed`); BAST yang diabaikan tidak ditawarkan lagi di digest pagi.
- Kirim lewat jalur mana pun (`sendDocumentCore`) atau tandai manual mengeluarkan dokumen dari permintaan terbuka; permintaan kosong ditutup → tombol Telegram menjawab "sudah diproses".
- Lonceng: `offerSendToOwner` membuat notifikasi untuk semua owner/super_admin (`entity_type = doc_send_request`), otomatis selesai saat permintaan ditutup/ditap. Tanpa web push (Telegram sudah memberi tahu HP owner).
- Menu: Billing jadi grup (Tagihan + Dokumen); Dokumen keluar dari Finance. URL `/finance/dokumen` tetap supaya link lama/Telegram tidak putus.

---

## DR-054: Tagihan rutin — lunas dibaca dari pembukuan, pengingat ke tiga tempat

**Status:** Accepted (owner 2026-11-18: "halaman perihal subscription yang perlu dibayar rutin… supaya gua diberi peringatan… ke grup owner, bukan cuma ke admin"; pilih kirim ke dua grup; VPS DomaiNesia "kalau abis gapapa")
**Date:** 2026-11-18

### Context
Pengingat langganan hanya 3 baris (`telegram_renewals`) + teks tanggal 1 yang di-hardcode (kost, wifi, bagi hasil). Jatuh tempo digeser otomatis setiap lewat, walau belum dibayar. Tidak ada halaman, dan banyak tagihan rutin nyata (VPS Sumopod, kost, wifi) tidak tercatat.

### Decision
- Halaman **Finance › Tagihan rutin**. Sumbernya satu: `src/lib/finance/recurring-bills.ts`, dipakai halaman, digest Telegram, grup WA, lonceng, dan tool Hermes `langganan_app`.
- **Lunas tidak dicentang manual.** Status dibaca dari jurnal Catat: kategori (akun beban) + kata kunci di keterangan + bulan yang dibayar. Tombol "Catat bayar" membuka Catat yang sudah terisi.
  - "Tandai sudah dibayar" (`manual_paid_due`) hanya untuk tagihan yang dibayar di luar kas Tetra.
  - Bagi hasil owner dianggap lunas begitu ada penarikan sejak tanggal jatuh temponya.
- Periode yang belum dibayar tetap "telat" dan tidak digeser diam-diam.
- **Jadwal pengingat:** H-3, H-1, hari H, H+1, H+3, lalu seminggu sekali sampai dibayar. Tagihan 3-bulanan/tahunan juga diingatkan H-30 dan H-7.
- **Tujuan pengingat:**
  - Digest Telegram grup TETRA BOT.
  - Grup WA Tetra Photobooth lewat `send-grup-admin`, maks 1 pesan per hari.
  - Lonceng owner: 1 notifikasi per tagihan per jatuh tempo, otomatis selesai saat lunas. Badge di menu.
- Teks pengingat tanggal 1 yang di-hardcode dihapus, karena kost/wifi/bagi hasil sekarang jadi baris tagihan.
- **Migration 20261118c** (aditif):
  - VPS DomaiNesia dimatikan.
  - Tagihan baru: Kost (tgl 1), Wifi kantor (tgl 1), VPS Sumopod (tgl 21), Bagi hasil owner (tgl 1).
  - Claude, Gemini, dan Hostinger Email belum dimasukkan karena tidak ada pembayaran Okt–Nov. Owner menambahkan sendiri kalau masih berlangganan.

## DR-055: Bukti DP dari WA jadi draft — masuk buku saat event dibuat

**Status:** Accepted (owner 2026-11-19, via AskUserQuestion; flow designed by Hermes card t_5c804dee and passed on by session hermes-15)
**Date:** 2026-11-19

### Context
Klien mengirim foto bukti transfer DP di WA, lalu admin membalas "DP sudah masuk". Sesudah itu Rama harus mengetik ulang nominal, mengunduh bukti, mencatat pembayaran, dan menyiapkan kuitansi. Hermes mengusulkan supaya bot membaca bukti (vision) lalu mengirim draft ke Tetra Ops.

Masalahnya, model pembayaran Tetra Ops mewajibkan setiap pembayaran menempel ke **event**. Akun pendapatan dipilih dari service_type event, total/status bayar dihitung per event, dan kuitansi serta settle juga per event. Padahal DP biasanya masuk sebelum event dibuat (Yessi: Booking Masuk + invoice lepas INV-TP-34).

### Decision
1. **Draft terpisah dari payments** (tabel `payment_drafts`). Draft tidak pernah menyentuh buku, saldo, atau piutang.
   - Status: menunggu → disetujui → tercatat, atau dibatalkan (tidak pernah dihapus).
   - Idempoten per `pesan_id_wa`.
   - Draft ditempel ke Booking Masuk + dokumen tagihan klien itu.
2. **Masuk buku saat event ada.** Kalau booking sudah punya event, draft yang disetujui langsung diposting lewat `logPaymentCore`. Kalau belum, draft diposting otomatis ketika event dibuat (dari invoice atau Booking Masuk).
   - Baris draft yang sama mendapat event_id + payment_id. Tidak ada salinan dan tidak ada event hantu.
   - `payment_date` = waktu transfer (cadangan: waktu bukti diterima), jadi tanggal jurnal tetap benar. Yang telat hanya saldo di aplikasi sampai event dibuat.
   - Opsi "langsung masuk buku tanpa event" ditolak: harus mengubah inti pembayaran.
3. **Lebih bayar ditahan.** Nominal > sisa tagihan tidak bisa dicatat sampai dikoreksi (guard `checkPayment` tetap berlaku). Saat konfirmasi sudah diperingatkan lebih dulu.
4. **Konfirmasi otomatis dari WA (syarat ketat).** Bot mengirim `auto_confirm=true` hanya kalau admin yang membalas di WA (dijaga bot). Tetra Ops menaikkan draft ke disetujui hanya kalau semua syarat ini lolos:
   - nominal > 0;
   - rekening tujuan cocok dengan rekening Tetra yang aktif (digit nomor rekening);
   - nominal ≤ sisa tagihan;
   - AI yakin dengan bacaannya (confidence ≥ ambang).
   Gagal satu syarat → tetap menunggu klik Konfirmasi.
5. **Nama pengirim wajib & terlihat.** Rama mencocokkan mutasi bank lewat nama pengirim. Nama pengirim disimpan terpisah, tampil di tabel, bisa dicari, dan tercetak di kuitansi: "Telah terima dari: <klien>, transfer dari rek. a.n. <pengirim>".
6. **Bukti disimpan privat** di Google Drive (jalur yang sama dengan bukti pembayaran lain dan Arsip Nota). Tidak ada URL publik.
7. **Kuitansi tidak pernah terkirim otomatis.** Pembayaran yang berasal dari draft memanggil webhook Hermes (dengan retry) untuk usulan kirim, dan Rama tetap menyetujui per pesan. Kalau webhook gagal → tandai "kuitansi belum disiapkan" dan pakai tawaran Telegram sebagai cadangan.

---

## DR-056: Bot WA menerima angka tagihan klien yang sudah booking

**Status:** Accepted (rancangan Hermes t_2557c8f2, 2026-11-19; dikerjakan sesi HERMES atas arahan Rama: "kontrak Node … Claude yang menulis")
**Date:** 2026-11-19

### Context
Chat Syifa & Hilmi 19 Nov: klien minta total pelunasan, bot menjawab "Kalau DP-nya Rp 500.000, sisa Rp 1.500.000" — menebak, padahal DP sudah tercatat. Penyebab: DR-052 sengaja tanpa nominal, jadi bot hanya tahu `status_bayar: dp`.

### Decision
- `POST /api/bot/klien` menambah `tagihan: { total, terbayar, sisa, status }` per acara. Angka dihitung di server dengan rumus yang sama dengan guard pembayaran (`tagihanEvent`, dipakai juga `checkPayment`), bukan oleh bot atau model.
- `null` untuk acara lewat vendor: klien akhir membayar harga vendor, angka Tetra tidak boleh terbaca ke mereka. `null` juga untuk event tanpa harga.
- Bot (Node `klienBooking.js`) menulis satu baris TAGIHAN di blok "KLIEN SUDAH BOOKING"; tanpa `tagihan` tidak ada baris (aman untuk bot lama). Cara memakainya di skill Hermes `cara-balas-wa`.
- Revisi invoice harus ikut mengubah event (grand_total) supaya angka ini benar; per 19 Nov event Syifa masih 2.000.000.

---

## DR-057: Agent Hermes boleh merevisi event — satu jalur dengan Edit booking

**Status:** Accepted (owner 2026-11-19, "sesuai rekomendasi lu")
**Date:** 2026-11-19

### Context
Klien Hilmi & Syifa minta 2 jam → 3 jam. Di app cukup Edit booking (invoice ikut diperbarui di tempat, nomor sama, lalu dikirim sebagai revisi), tapi Hermes belum punya tool, dan bot sempat menebak sisa tagihan karena tidak tahu DP yang sudah tercatat.

### Decision
1. Tool MCP berpasangan `revisi_event_usulan` (pratinjau) + `revisi_event` (simpan, gerbang konfirmasi owner). Kontrak di `docs/06_API_SPEC.md` §23.
2. **Satu jalur:** `updateBooking` dipecah jadi `updateBookingCore` (+ `dryRun`) yang dipakai form Edit booking dan agent; pemetaan event → isian form satu fungsi (`bookingDefaultsFromEvent`). Pratinjau = perhitungan yang sama dengan simpan.
3. Lingkup versi pertama: durasi paket (ukuran frame tetap), jam acara, add-on. **Tanggal & lokasi tidak** — pindah tanggal perlu cek bentrok unit, tetap lewat app.
4. Harga selalu dari pricelist Paket / katalog Add-on. Harga paket lama hasil nego → **pakai pricelist + peringatan** di pratinjau; owner yang memutuskan saat menyetujui. Selisih nego tidak diubah jadi diskon otomatis.
5. Pratinjau wajib memuat total baru, sudah dibayar, dan sisa tagihan (permintaan sesi hermes-15), dihitung dengan `tagihanEvent()` (DR-056) — rumus yang sama dengan guard pembayaran dan /api/bot/klien.
6. Tidak pernah mengirim ke klien; invoice revisi dikirim lewat `kirim_dokumen` dengan persetujuan per pesan.

### Efek samping yang disengaja
- Edit booking kini mempertahankan `discount_type` (dulu tidak dipetakan ke form → terhapus tiap edit).
- Invoice revisi (angka berubah lewat Edit booking, ACC desain, atau `revisi_event`): **tanggal terbit = hari revisi, nomor tetap** (owner 19 Nov; PDF & nama file Syifa masih "11 Nov"). Nota lunas tidak ikut. Perbandingan item kini tak peka urutan kunci jsonb — dulu setiap edit menulis ulang invoice walau angkanya sama.
- Invoice yang berubah lewat `revisi_event` langsung ditawarkan ke owner (`offerSendToOwner`), sama dengan `buat_quotation`/`catat_pembayaran`.

---

## DR-058: Tombol "Minta data ke klien" — Hermes menulis draf dari daftar data yang kurang

**Status:** Accepted (permintaan Rama 19 Nov; rancangan Hermes t_49b6d8e5; milestone 1)
**Date:** 2026-11-19

### Context
Rama: event yang datanya belum lengkap butuh satu tombol untuk meminta Hermes menanyakannya ke klien — bertahap atau sekaligus, urut prioritas — karena data itu dipakai manusia (owner memutuskan, crew menyiapkan), bukan sekadar isi database.

### Decision
- Banner "Data event belum lengkap" di detail event dapat tombol **Minta data ke klien** (owner, nomor klien 628…). Dialog memilih **Satu per satu** / **Sekaligus**, lalu memakai jalur Follow-up Leads yang sudah ada: `followup-draf` (+ `event_id`, `mode`) → cs-wa menulis draf → owner ubah → **Kirim** (`send-followup`). Klik Kirim = izin untuk pesan itu saja; jeda 48 jam & blokir nomor tetap berlaku.
- Daftar & urutan = `listMissingFields` (satu sumber dengan banner, crew, reminder). Bot mengambilnya sendiri dari `POST /api/bot/klien` (`kurang`, `event_id`), tidak lewat `konteks`, supaya tidak ada dua sumber fakta.
- Kalimat ke klien, urutan menurut H-berapa, dan cara bertanya = skill Hermes (`mode-kontak-khusus`), bukan Tetra Ops.
- Bot tetap tidak menulis `events`. Jawaban klien dilaporkan ke owner; revisi lewat aplikasi atau `revisi_event_usulan` (DR-057).
- **Penerima mengikuti siapa yang booking** (Rama 19 Nov: "ada yang chat langsung ke kliennya, ada yang ke wonya, ada yang ke eonya, ada yang ke picnya"): dialog "Kirim ke" dari `penerimaKelengkapan` (`src/lib/events/penerima.ts`) — WO/EO (event lewat vendor, `vendor_contact`) → pemesan (kalau beda nomor dari klien) → klien → PIC lapangan; yang pertama jadi bawaan. Perintah `followup-draf` membawa `penerima` + `penerima_nama`; bot membaca acaranya lewat `event_id`.
- Milestone 2 (menyusul): item baru untuk crew (alamat + Maps, jam setup/selesai, jumlah tamu, listrik/akses, teks frame) + kolom yang dibutuhkan.


---

## DR-059: Billing › Uang Masuk — bukti transfer dicek & dikonfirmasi satu tap

**Status:** Accepted (owner 2026-11-19, "sesuai rekomendasi lu gua setuju")
**Date:** 2026-11-19

### Context
DP Yessi dan pelunasan Syifa & Hilmi (19 Nov) masuk lewat WA tapi tidak tercatat otomatis; Rama mengetik manual. Draft bukti transfer (DR-055) hanya terlihat di Booking Masuk dan digest pagi, padahal pelunasan biasanya untuk event yang sudah ada.

### Decision
1. Menu baru **Billing › Uang Masuk** (`/billing/uang-masuk`): semua bukti transfer dari WA lintas klien (DP & pelunasan) — "Perlu dicek" + "Sudah diproses · 14 hari". Badge = jumlah menunggu (pindah dari Booking Masuk supaya tidak dobel). Baris & aksi = `DpDraftsSection` yang sama, ditambah "untuk klien siapa" dan sisa tagihan sebelum → sesudah.
2. Event sudah ada → dialog punya **Konfirmasi & kirim terima kasih** (satu tap: masuk buku → kuitansi, atau nota lunas kalau lunas, terkirim dengan pesan bawaan) dan **Konfirmasi saja**. Mode kirim langsung tidak mengabari Hermes supaya tidak ada usulan kiriman ganda; gagal kirim → cadangan tawaran 1-tap ke grup owner.
3. Rekening penerima utama terisi otomatis.
4. Pesan klien: kalimat Rama untuk kuitansi & nota lunas; nama bulan **ditulis lengkap** di pesan dan nama file PDF ("2 Desember 2026").

### Menyusul
Kartu Telegram + lonceng begitu bukti baru masuk, dengan tombol yang sama.

---

## DR-060: Uang jalan crew tercatat dari laporan crew — owner hanya melengkapi

**Status:** Accepted (owner 2026-11-24: "kalau crew input gua juga input sebagai owner buat apa")
**Date:** 2026-11-24
**Mengganti:** aturan DR-049 "laporan crew = klaim, hanya owner yang mencatat".

### Decision
1. Form rekap crew mengisi uang jalan **per pemberi**: dari siapa (owner), cara (tunai/transfer), jumlah, tanggal diterima, bukti transfer (`crew_rekap.uj_rincian`). Bisa lebih dari satu pemberi.
2. Saat rekap disimpan, laporan langsung dibukukan (`syncUangJalanDariLaporan`, `uang_jalan.dari_laporan = true`). Sumber dana ikut aturan 14 Nov: owner pemegang rekening Tetra → rekening Tetra; owner lain → uang pribadi (hutang Tetra 2-310).
3. Tidak dobel: yang dibukukan hanya selisih laporan vs catatan **manual** owner (`rencanaDariLaporan`). Catatan otomatis mengikuti laporan terbaru — owner memperbaiki pemberi/nominal lewat **Koreksi rekap**; catatan otomatis lama dibalik (jurnal pembalik) lalu dicatat ulang. Yang sudah terpotong fee/dikembalikan tidak disusun ulang (panel minta koreksi manual).
4. Owner tetap bisa **Catat uang jalan** manual (crew lupa lapor) dan **Tambah bukti** di catatan transfer tanpa bukti.

---

## DR-061: Extend hari H dilaporkan crew, ditagihkan owner satu tap

**Status:** Accepted (owner 2026-11-24: "fitur extend juga boleh tuh ditambahkan")
**Date:** 2026-11-24

### Decision
1. Form rekap crew (bagian **Add-on & tambahan jam**) punya pilihan "Acara diperpanjang di lokasi?" Tidak / +1 … +4 jam → `crew_rekap.extend_jam` (laporan saja, bukan tagihan).
2. Halaman rekap owner, kartu **Kesiapan settle**: kalau laporan crew > add-on Tambahan Durasi yang sudah ada di event → baris merah + tombol **Tagihkan N jam**. Tombol memakai inti `revisi_event` (sama dengan Hermes & Edit booking): add-on "Tambahan Durasi 1 Jam" (paket combo: "(3+ crew)", DR-041) ditambah, invoice/nota aktif diperbarui nomor sama, lalu **ditawarkan** ke owner untuk dikirim — tidak pernah terkirim otomatis.
3. Tambahan jam **sebelum** acara tetap ganti paket (2 → 3 jam), bukan add-on ini.
4. Event yang sudah di-settle tidak bisa ditagihkan lewat tombol ini (buka settlement dulu), sama dengan `revisi_event`.

---

## DR-062: Uang Masuk mengenali event lewat event_id bot + nomor; jenis pembayaran otomatis

**Status:** Accepted (owner 2026-11-25, lewat sesi hermes-ff: "oke tolong kerjakan perbaikan dan improvementnya")
**Date:** 2026-11-25
**Kasus:** Shella Indah (PRJ-20261226-3246) kirim bukti pelunasan Rp2 jt; invoice masih memuat nomor pemesan (Ariyo) → draft tidak ketemu tagihan dan bot membuat kartu Booking Masuk palsu "Bukti DP".

### Decision
1. `POST /api/bot/pembayaran/draft` menerima `event_id` (uuid) opsional. Valid (tidak dihapus/dibatalkan) → target = event + invoice aktifnya. Tidak valid → diabaikan (bukan 400).
2. Tidak ada dokumen yang cocok → cari acara mendatang lewat nomor (`cocokNomor`, aturan sama dengan /api/bot/klien). Satu = target. Lebih dari satu, atau ada kartu Booking Masuk baru tanpa event (bisa booking kedua) → **tidak ditebak**, owner memilih.
3. Jenis pembayaran satu aturan (`jenisBayar`): menutup sisa → Pelunasan; belum ada yang dibayar → DP; selebihnya Cicilan. Dipakai label Uang Masuk/Booking Masuk/Telegram dan payment_type saat masuk buku.
4. Dialog Ubah: "Untuk event" (cari nama/tanggal/PRJ, tampil sisa) → syarat & sisa dihitung ulang; tombol "Bukan pembayaran event" menutup bukti dengan alasan (tidak masuk Billing).
5. Nama pengirim kosong ditulis "Tidak tertera di bukti — isi dari mutasi" + saran nama klien/pemesan; owner tetap yang mengisi.
6. Kartu Booking Masuk dari bot yang nomornya sudah punya acara mendatang ditandai "Klien sudah punya event PRJ…" + Gabungkan (tautkan, bukti ikut ke event, yang disetujui masuk buku) / Batalkan kartu. Tidak ada yang dihapus.

---

## DR-063: Kuitansi/nota lunas satu jalur lewat Tetra Ops; penerima = pengirim bukti + peringatan nomor

**Status:** Accepted (owner 2026-11-25, lewat hermes-ff: "ya sesuai rekomendasi lu aja yang penting aman dan benar")
**Date:** 2026-11-25
**Mengganti:** webhook "pembayaran tercatat" ke Hermes (DR-055 M2).
**Kasus:** nota lunas Shella (NOTA-TP-06) terkirim ke Ariyo (pemesan/WO, nomor tersalin di invoice), padahal yang mengirim bukti transfer Shella. Usulan Hermes juga menyebut "kuitansi DP" untuk pelunasan.

### Decision
1. Bukti transfer yang masuk buku (dikonfirmasi di app, tap Telegram, atau admin WA) → kuitansi/nota lunas langsung terkirim ("Konfirmasi & kirim terima kasih") atau **ditawarkan ke owner** (Perlu persetujuan + Telegram). `payment_drafts.kuitansi_status = 'ditawarkan_ke_owner'`. Webhook ke Hermes dihapus.
2. Tujuan WA dokumen pembayaran dari bukti transfer = **nomor pengirim bukti** (`doc_send_requests.nomor`), bukan `documents.client.phone`.
3. Satu penentu penerima (`src/lib/documents/penerima.ts`) untuk dialog kirim di app, kartu Perlu persetujuan, kartu Telegram, dan pratinjau `kirim_dokumen`: tampil "Dikirim ke: nama · nomor (peran)"; bukan nomor klien di event (kecuali WO pada event lewat vendor) → peringatan. Dialog kirim menawarkan pilihan WO/EO, pemesan, klien, PIC, pengirim bukti, nomor lain.
4. Nomor di dokumen ≠ nomor klien event → tombol "Samakan nomor dokumen" (owner yang menekan; dokumen aktif event itu yang masih memuat nomor lama ikut diganti).

---

## DR-064: Kontak belum terdaftar — usulan bot, keputusan owner di Ops

**Status:** Accepted (owner 2026-11-25, lewat hermes-ff: "lanjut. tapi usulannya harus muncul di ops juga ya. jangan lewat whatsapp")
**Date:** 2026-11-25
**Kasus:** klien chat dari nomor yang tidak ada di event (Shella: event memuat nomor pemesan) → bot tidak mengenali acaranya.

### Decision
1. `POST /api/bot/kontak-usulan` (bot auth) `{ nomor, wa_jid, nama_kontak, nama_wa, alasan: nama_kontak_cocok|mengaku_booking, cuplikan }` → `{ ok, usulan_id|null, kandidat }` (+ `sudah_terdaftar`, `ditutup`, `tim`). Tabel `kontak_usulan`, satu baris per nomor (9 digit akhir; tanpa nomor → wa_jid).
2. Tidak dibuat untuk: nomor tim (users.phone_wa), nomor yang sudah cocok acara mendatang/≤3 hari lalu (cocokNomor), "nama kontak cocok" tanpa kandidat acara. "Mengaku booking" selalu dibuat. "Bukan klien" tidak diusulkan lagi.
3. Kandidat = nama kontak/nama WA cocok dengan nama klien/judul, pemesan, WO, PIC (beda satu huruf masih cocok); tanggal di nama kontak hanya menambah skor (tanggal acara bisa sudah pindah).
4. Ops: kartu "Kontak belum terdaftar" di atas Booking Masuk + lonceng. Tombol: Nomor klien (events.client_wa; nomor lain yang sudah ada diganti hanya setelah konfirmasi) · PIC cadangan (extra_pics) · Event lain/Pilih event · Bukan klien. Tanpa pesan WA. "Pemesan" ditunda.

---

## DR-065: Bukti transfer disimpan privat di Cloudflare R2 (Drive Tetra penuh)

**Status:** Accepted (owner 2026-11-25, lewat hermes-ff: "pindahin ke R2 aja deh"; "data / bukti tf sebelumnya minta dibackup juga aja ke r2")
**Date:** 2026-11-25
**Latar:** Drive tetraphotobooth terpakai ±120 GB dari batas ±16 GB → semua unggahan Drive gagal ("storage quota has been exceeded").

### Decision
1. Bukti transfer dari bot (`POST /api/bot/pembayaran/draft`) dan tombol "Ganti bukti" → R2 bucket portal, prefix `bukti-bayar/<yyyy-mm>/<draft_id>.<ext>`, tanpa link publik. `payment_drafts.bukti_storage` = `drive` | `r2`; `bukti_url` = `/api/payment-drafts/<id>/bukti` (hanya owner). Bukti lama di Drive tetap terbaca.
2. Kiriman ulang bot (pesan_id_wa sama) dengan gambar mengisi draft yang belum punya foto — termasuk yang sudah tercatat (payments.proof_url yang kosong ikut terisi).
3. Salinan bukti lama: `scripts/backup-bukti-r2.mts` (dry-run default; `--apply` setelah owner setuju). Draft dipindah menunjuk R2; bukti pembayaran manual (link Drive) hanya dicadangkan di `bukti-bayar/pembayaran/`. Tidak ada file Drive yang dihapus.
4. Unggahan lain (rekap crew, Arsip Nota, foto alat, desain, bukti bayar crew/komisi/penarikan) masih ke Drive — gagal selama Drive penuh.

---

## DR-066: Unggahan crew & modul penting disimpan privat di R2

**Status:** Accepted (owner 2026-11-25: "pindahkan juga semua kebutuhan crew ke r2. dan juga modul2 penting lainnya")
**Date:** 2026-11-25
**Lanjutan:** DR-065 (Drive Tetra penuh).

### Decision
1. Satu penyimpan `simpanBerkas` (src/lib/storage/berkas.ts) → R2 `berkas/<owner|tim>/<folder>/<acak>-<nama>`; dibuka lewat `/api/berkas/…` (wajib login). `owner` = hanya owner; `tim` = owner + crew. Nama file berawalan acak (tidak bisa ditebak). Route unggah lama tetap (bentuk jawaban sama), jadi semua form tidak berubah.
2. Pindah ke R2: semua unggahan per event (`/api/drive/upload/[projectId]` — foto bukti rekap, nota lapangan, bukti transport/uang jalan, bukti fee crew [tim]; bukti bayar klien, komisi, transaksi event [owner]), Arsip Nota + semua yang memakai `/api/drive/upload/manual` (Catat, talangan, penarikan, lampiran jurnal, nota pembelian) [owner], foto alat [tim], arsip desain ACC klien [tim], arsip bukti bayar portal [owner].
3. Tetap di Drive: folder event Hasil Cetak/Footage/Softfile (besar, link galeri tamu), ekspor cutoff (sekali jalan). File lama di Drive tetap terbaca; tidak ada yang dihapus.
4. Biaya acara yang dibayar owner (antrean hutang-piutang "belum settle") di halaman event diberi tautan "Ubah / bukti" ke rekap — nominal, pembayar, dan bukti transfernya dikoreksi di Koreksi rekap (owner 25 Nov, Sa'adah: Adit bayar sewa mobil langsung).

---

## DR-067: Tetra Visual memakai "mesin cetak" dokumen Tetra Ops lewat API — datanya tetap di dashboard Tetra Visual

**Status:** Accepted (owner 2026-11-26: "apakah di konekan pake mcp / api saja ya jadi minjem mesinnya doang … dikelolanya di dashboard tetra visual" → "setuju lanjutkan")
**Date:** 2026-11-26

### Decision
1. Tetra Visual = lini bisnis terpisah: dokumen, nomor, jadwal event, dan pembukuannya TIDAK masuk Tetra Ops (tidak tercampur buku, laporan untung, atau jadwal crew booth).
2. Tetra Ops menyediakan `POST /api/render/document` (Bearer `DOC_RENDER_API_TOKEN`): body isi dokumen + merek → PDF dengan template yang sama. Stateless — tidak menyimpan apa pun. Ketentuan tercetak persis kiriman pemanggil.
3. Template PDF menerima merek lewat prop (`brand`) — bawaan Tetra Photobooth, jadi semua dokumen Tetra Ops tidak berubah. Merek di `src/lib/documents/brand.ts`; logo Tetra Visual diturunkan dari logo resmi website (diwarnai hitam/cream, bentuk sama).
4. Dashboard Tetra Visual (repo tetra-visual) membangun sendiri: penyimpanan data, halaman Dokumen (QUO-TV/INV-TV/KWT-TV), daftar paket & harga, jadwal event, pencatatan pembayaran — memanggil API ini untuk PDF.

## DR-068: Bot WA menerima rincian invoice terakhir, bukan cuma total

**Tanggal:** 27 Nov 2026 · **Status:** diterapkan · **Pemutus:** Rama ("sesuai rekomendasi", audit janji bot)

**Konteks.** 26 Nov bot bilang ke Yessi "nominal jeda 3 jamnya dihitung admin dulu, nanti aku kabari", padahal
"Break Time Rp 300.000" sudah ada di invoice revisi. Fakta yang diterima bot dari `POST /api/bot/klien` hanya total,
terbayar, sisa — bot tidak bisa tahu jeda sudah ditagih. Klien kecewa ("Kok dihitung lagi sih kak?").

**Keputusan.** `POST /api/bot/klien` menambah `rincian` = item invoice terakhir (bukan void) per acara
(`rincianInvoice`, src/lib/finance/tagihan.ts): nama + keterangan, qty, subtotal, diskon. `null` untuk acara lewat vendor
atau belum ada invoice. Bot menampilkan sebagai baris fakta; aturan "jangan janjikan ulang yang sudah ada di invoice"
ada di skill Hermes (cara-balas-wa).

## DR-069: Satu mobil sewa untuk beberapa event sehari — biaya sewa dibagi rata

**Tanggal:** 29 Nov 2026 · **Status:** diterapkan · **Pemutus:** Rama ("dibagi rata tanggungan sewa mobilnya oleh
event2 yang pake mobil sama", "enaknya ada tombol", "di hape crew juga perlu")

**Konteks.** Sabtu 28 Nov dua event (Bima & Aisy 11.00 Depok, Arif & Anne 17.00 Bogor) memakai satu mobil sewa dengan
crew yang sama. Crew menaruh seluruh biaya jalan di event pertama dan "Tidak ada" di event kedua. Buku kas benar, tapi
untung per event miring — dan bagi hasil/dana cadangan dihitung per event saat settle. Sejak Juni ada 3 hari serupa.

**Keputusan.**
- `events.transport_share_group` (uuid) menandai event yang memakai mobil yang sama di hari yang sama.
  `transport_rental_cost` tiap event = BAGIAN event itu; total sewa = jumlah bagian grup. Rekap, hutang ke owner
  (2-310), dan untung per event tetap membaca kolom yang sama — tidak ada rumus baru di settle.
- Bagi rata urut jam mulai; sisa pembulatan rupiah ke event pertama (`bagiRata`, src/lib/events/transport-share.ts).
- Owner: kartu Transport di halaman event → "Mobil ini juga dipakai di" (pill event lain hari itu); harga yang diketik
  = TOTAL. Event keluar dari grup → dikosongkan (rekap sewa-nya ikut bersih supaya hutang tidak dobel), sisa grup
  membagi ulang total.
- Crew: tombol yang sama di rekap (bagian Transportasi, saat "Sewa mobil") — hanya event yang ia pegang, tanpa nominal.
  Langsung tersimpan lewat `bagiMobilDariRekap`; harga tetap diisi owner. Dua sewa yang sama-sama sudah ada harganya
  tidak bisa digabung crew (urusan owner).
- Event yang sudah di-settle tidak bisa ikut diubah.

**Di luar cakupan.** Bensin/tol/parkir perjalanan bersama tetap dicatat di event tempat crew mengisinya.

## DR-070: Biaya lapangan dicatat di halaman event — owner lain menitip, Rama memfinalkan di rekap & settle

**Tanggal:** 29 Nov 2026 · **Status:** diterapkan · **Pemutus:** Rama ("yang suka akses halaman rekap cuma gua",
"yang lain bisa nambah2in dulu uang mereka yang kepake… finalisasinya gua di halaman rekap dan settle")

**Konteks.** Uang jalan & pengeluaran lain hanya bisa dicatat di halaman rekap yang praktis hanya dibuka Rama. Owner
lain (mis. Adit bayar sewa mobil, bensin, makan, cetak kupon pakai uang sendiri) melapor lewat WA, lalu Rama menyalin.

**Keputusan.**
- Halaman event punya baris selebar halaman **"Biaya lapangan"** di bawah 3 kolom: Transport | Uang jalan crew, lalu
  Pemasukan / pengeluaran lain. Komponen & pemuat data SAMA dengan halaman rekap (`loadUangJalanPanel`,
  src/lib/rekap/uang-jalan-panel-data.ts) — tidak ada rumus kedua.
- Pengeluaran yang dicatat di sini masuk **antrean settle** (belum jadi jurnal); Rama memeriksa & membukukannya saat
  settle. Owner yang bukan pemegang rekening Tetra otomatis bersumber "Hutang ke <dia>" (uang pribadinya → 2-310).
- Hutang-piutang owner (tombol Bayar) tetap hanya di halaman rekap.

## DR-071: Bayar fee crew beberapa event sekaligus — satu transfer, pembukuan tetap per event

**Tanggal:** 30 Nov 2026 · **Status:** diterapkan · **Pemutus:** Rama ("buatkan fitur untuk bayar crew beberapa event
sekaligus", "posisikan sebagai owner yang nginput, cek sisi finance")

**Konteks.** Crew yang sama sering pegang 2 event sehari (28 Nov: Kuku & Fikri di Bima & Aisy + Arif & Anne). Bayar per
event = dua transfer, dua admin bank, dua bukti; padahal yang efisien satu transfer per crew per hari.

**Keputusan.**
- Kartu "Bayar fee crew ini" (rekap, sesudah settle) menampilkan fee crew yang sama di event lain hari itu yang belum
  dibayar; yang sudah di-settle bawaannya ikut, yang belum di-settle ditulis "settle dulu".
- `payCrewFeesSekalian` (src/lib/actions/crew-fees.ts): cek SEMUA event dulu (lunas? sudah settle di buku?) sebelum ada
  yang dibayar; lalu tiap event satu jurnal lewat `payCrewFee` yang sama (Dr 2-100 event itu, potongan uang jalan di
  event asalnya Cr 1-320, Cr bank). Biaya admin dibagi rata (`bagiRata`) — total Cr bank = angka transfer. Keterangan
  jurnal "transfer gabungan N event: …" supaya rekonsiliasi bank (satu mutasi = beberapa baris) mudah dibaca.
- Bukti transfer di kartu ikut menempel di semua event; catatan pembayaran owner tidak ditimpa.
- Setelah bayar: tombol "Salin rincian untuk crew" (fee per event, potongan uang jalan, angka transfer) untuk WA.
- Batalkan tetap per event (membalik jurnal event itu saja, termasuk bagian adminnya).
- Gate "boleh dibayar" disatukan (`alasanBelumBisaBayar`, src/lib/rekap/fee-sekalian.ts) untuk bayar satu & sekalian.

**Diuji** 30 Nov di 2 event dummy: gate belum-settle, bayar Rp201.000 (2×100rb + admin 1rb → 500/500), bukti menempel,
lalu dibatalkan per event → BCA kembali Rp201.000 (nol bersih).

## DR-072: Transfer gabungan fee crew SEBELUM settle — settle = final (sudah ditransfer, ada bukti)

**Tanggal:** 30 Nov 2026 · **Status:** diterapkan · **Pemutus:** Rama ("settle itu finalisasi semuanya. fee… sudah
ditransfer sudah ada buktinya… bukan angka taksiran lagi", "ya gas bikin dengan alur itu")

**Konteks.** DR-071 (Bayar sekalian) baru bisa dipakai sesudah semua event di-settle → settle bukan titik final.
Setelah rekap di-approve, fee/reimburse/potongan uang jalan sudah final, jadi transfer boleh sebelum settle.

**Keputusan.**
- Kartu fee crew (sesudah approve, sebelum settle): kalau crew pegang event lain hari itu, muncul rincian gabungan
  (`DaftarGabungan`, sama dengan Bayar sekalian) + Total transfer; bawaan semua event lain "Ikut".
- Simpan fee crew → `aturFeeGabungan`: `crew_assignments.fee_gabungan` (grup), bukti menempel ke semua anggota, biaya
  admin di kartu = untuk SATU transfer → dibagi rata ke `payment_admin_fee` tiap event, dan rencana "Transfer fee crew
  saat settle" dinyalakan di event lain yang belum di-settle (rekening yang sudah dipilih di sana tidak ditimpa).
- Saat settle (postSettleQueue): fee dibayar per event dengan keterangan "transfer gabungan N event: …"; anggota grup
  di event lain yang SUDAH di-settle tapi belum dibayar ikut dilunasi (uangnya keluar di transfer yang sama).
  Jalur dialog settle "bayar sambil settle" memakai bagian admin per event untuk anggota grup.
- Pembukuan tetap per event; total Cr bank = angka transfer.

**Diuji** 30 Nov (event dummy, crew uji): simpan → grup + admin 500/500 + bukti tersalin + rencana bayar di event lain;
event 1 di-settle tanpa rencana → belum dibayar; event 2 di-settle → kedua fee lunas (125rb termasuk reimburse + 100rb),
BCA keluar 226rb = 225rb + admin 1rb; dibatalkan → bersih 0.

**Tambahan 1 Des 2026** (Rama: "pengen bisa isi manual fee event kedua, kadang beda"): di kotak gabungan, fee event
lain yang belum di-settle & belum dibayar bisa diisi manual (mis. event B 200rb karena paketnya lebih lama). Total &
potongan uang jalan dihitung ulang dari sisa uang jalannya (`hitungLain`, rumus = potongPraSettle). Simpan fee crew →
`aturFeeGabungan(fee_lain)` mengubah `fee_amount` event itu (crew sama, hari sama, belum settle/dibayar); event yang
sudah di-settle tetap diubah dari rekapnya sendiri.
Kotak gabungan tidak langsung terbuka (Rama 1 Des): yang tampil dulu pemberitahuan "<crew> juga bertugas di <event>
hari ini" + sakelar **Transfer sekalian**; rincian muncul setelah dinyalakan. Setelah Simpan kedua event terhubung
(sakelar menyala & "Tergabung dengan …" di rekap event pasangannya); dimatikan + Simpan → hubungan putus di keduanya.
Pola sama di kotak Bayar sekalian sesudah settle.

## DR-073: Semua kolom uang pakai titik ribuan saat mengetik — satu komponen RupiahInput

**Tanggal:** 30 Nov 2026 · **Status:** diterapkan · **Pemutus:** Rama (masukan crew & owner: "Nominal yang diweb rekap,
kasih titik… kaya 100.000"; "ga hanya di tampilan crew tapi di owner juga")

**Konteks.** Semua input uang memakai `<input type="number">`: tidak bisa menampilkan pemisah ribuan (crew mengetik
"2131518" dan susah membacanya), berubah saat roda mouse diputar, dan menerima "e". GOV.UK Design System (2020)
meninggalkan type=number untuk alasan yang sama → `type="text" inputmode="numeric"`.

**Keputusan.**
- `RupiahInput` (src/components/ui/rupiah-input.tsx) = satu-satunya kolom nominal: titik ribuan saat mengetik, kursor
  dijaga (hitung digit di kiri kursor), Backspace di belakang titik menghapus angka sebelumnya, tempel "Rp 2.131.518" /
  "150.000,00" terbaca benar (`parseRupiah`, rupiah tanpa sen), keypad angka di HP. `name` dipasang di input
  tersembunyi berisi angka polos → form yang membaca FormData tidak berubah. Terkontrol (value) atau tidak
  (defaultValue).
- `MoneyInput` dan `AffixInput prefix="Rp"` diarahkan ke RupiahInput; input uang lepas (rekap crew, fee crew, admin
  bank, uang jalan, booking, komisi, talangan, bagi hasil, aset, dana cadangan, vendor, setelan) diganti. Kolom
  jumlah barang/jam/persen tetap input angka.
- Tampilan: nominal yang dibaca selalu `formatRupiah` ("Rp 150.000"); daftar pengeluaran di rekap crew yang sudah
  disetujui kini memakai "Rp". Label "(Rp)" dihapus di kolom yang sudah punya awalan Rp.

## DR-074: Add-on dari chat WA — harga kesepakatan ditandai, bukan diblokir

**Tanggal:** 2 Des 2026 · **Status:** diterapkan · **Pemutus:** Rama (lewat sesi HERMES hermes-f7; kasus Yeki,
Break Time 3 jam dinego Rp150rb → Rp100rb/jam)

**Konteks.** Bot WA sudah mengirim isian acara ke Booking Masuk, tapi add-on (dan harga negonya) hanya tertulis di
chat — owner mengetik ulang, dan harga nego gampang hilang.

**Keputusan.**
- Kontrak POST /api/bot/booking menerima `addons: [{nama, jumlah, qty, harga_sepakat, disetujui_oleh, kutipan}]`.
  `harga_sepakat` = TOTAL baris (bukan per satuan); satuan = total ÷ qty, tidak habis dibagi → 1 × total; qty kosong
  → 1; harga kosong → harga katalog. `kutipan` boleh kalimat admin. Disimpan di `booking_inbox.addons`, digabung per
  nama.
- Add-on di bawah harga katalog **cukup ditandai selisihnya** (harga katalog sebagai pembanding), tanpa persetujuan
  ulang. Tampil di Booking Masuk (kartu "Add-on dari chat") dan di usulan event.
- Buat Event: add-on yang cocok katalog langsung masuk form dengan harga kesepakatan (`unit_price`); nama yang tidak
  cocok masuk catatan crew TANPA harga. Kalau ada invoice/quotation, add-on dokumen tetap menang.
- Event yang sudah ada: add-on baru/berubah selalu jadi usulan owner (mengubah total → invoice ditawarkan ulang
  setelah Terapkan). Sudah ada di event dengan jumlah & harga sama → "sama", bukan usulan.
- `/api/bot/klien` (data_klien) tetap TANPA nominal (aturan cs-wa); total add-on untuk rekap klien menunggu
  kesepakatan dengan HERMES.

## DR-075: Backdrop Custom jadi item katalog (dinding + lantai per m²)

**Tanggal:** 2 Des 2026 · **Status:** tahap 1 diterapkan (katalog, quotation/invoice, jalur bot) · **Pemutus:** Rama
(lewat sesi HERMES hermes-f7, "sesuai rekomendasi")

**Konteks.** Tetra hanya punya backdrop kain polos. Backdrop custom (rangka, cetak, lampu, pasang-bongkar) dikerjakan
vendor rekanan, tapi ke klien selalu layanan Tetra. Bot menolak quotation Labiru Tour karena item ini tidak ada di
katalog.

**Keputusan.**
- Tiga add-on per m² di addon_group `backdrop_custom`: **Backdrop Custom** (dinding, Rp300.000/m², minimal 4 m²),
  **Flooring Melaminto** dan **Flooring Karpet** (istilah quotation lama Rama) (harga 0 = diisi admin per dokumen sampai Rama menetapkan harga).
  Lantai selalu baris sendiri; karpet tidak termasuk harga dinding.
- qty = luas dibulatkan ke atas ke m² bulat (event_addons.quantity integer): 3×2,4 = 7,2 → 8 m², ditulis di rincian.
  Ukuran standar 2×2, 3×2, 3×3, 4×3, 6×3; kedalaman lantai bawaan 2 m. Desain final H-7.
- Rincian isi ada di `addons.includes` (kolom baru) → tampil di quotation & invoice. Nama vendor tidak pernah ada di
  dokumen klien. Bot/MCP: `addons[].ukuran` "3x3" → nama baris "Backdrop Custom 3×3 m (9 m²)".
- Rp0 yang disengaja (vendor kadang memberi karpet gratis): di editor dokumen tombol **Termasuk (Rp0)** → baris
  dianggap terisi, PDF menulis "Termasuk" (bukan "Rp0").
- Add-on berharga katalog 0 → `needs_admin_price` (dokumen tak bisa dikirim sebelum diisi). Luar Jabodetabek →
  baris "Transport backdrop custom" diisi admin.
- Klien bayar ke Tetra (invoice penuh). Modal (rahasia, owner saja): rangka + pasang dari vendor rangka (untung =
  komisi), cetak banner dari percetakan (Tetra ambil markup). Margin backdrop = harga ke klien − biaya vendor event.
- Booking engine klien: kartu Backdrop custom (min 4 m²) + Flooring (muncul setelah backdrop dipilih, satu jenis,
  "Harga dikonfirmasi admin"). Aturan sama di wizard & server.
- Pembukuan: biaya vendor dicatat di kartu "Pengeluaran lain" rekap event, kategori **Bayar vendor backdrop custom**
  → akun baru **5-290** (rangka & pasang = yang dibayar setelah komisi; cetak banner + ongkir). Ikut dihitung di
  untung event & dasar bagi hasil seperti pengeluaran lain. Baris "Backdrop custom" (dijual · biaya · margin) di
  "Sehat nggak event ini?" dan "Vendor backdrop custom" di laporan bulanan **hanya tampil kalau event menjual
  Backdrop Custom** (Rama 2 Des: "dependent"). Biaya vendor belum dicatat → diingatkan.
- Harga katalog flooring (Rama 2 Des): **Melaminto Rp50.000/m²**, **Karpet Rp25.000/m²** — tidak lagi
  "harga diisi admin". Karpet gratis dari vendor → tombol "Termasuk (Rp0)" di dokumen.

## DR-076: Bonus untuk klien dihitung per pcs; add-on ditulis sebagai jumlah barang fisik

- **Tanggal:** 4 Des 2026 · **Diputuskan:** Rama
- **Masalah:** bonus "2 Photomagnet" (maksudnya 2 magnet) tampil ke crew sebagai "2× Photomagnet (50 cetak)" —
  terbaca 100 magnet. Add-on berbayar juga ditulis "Photomagnet × 2 50 cetak".
- **Keputusan:** `event_bonuses.quantity` untuk barang satuan (unit `pcs` atau paket `N cetak`) = **jumlah pcs**.
  Satuan lain (jam, acara, tamu, m², lembar/halaman buku) tetap per unit katalog. Semua permukaan memakai satu
  penulis `src/lib/events/addon-label.ts`: pesan WA crew, briefing grup, halaman jadwal crew, halaman event owner,
  kartu rekap, notifikasi perubahan Telegram. Contoh: bonus "Photomagnet — 2 pcs"; berbayar "Photomagnet — 100
  cetak (2 paket)"; "Break Time — 3 jam". Form booking: baris bonus barang satuan berlabel "pcs".
- **Ikutan:** isi otomatis rekap (photomagnet/keychain) dan potongan stok bonus mengikuti per pcs. Data lama: satu-
  satunya bonus paket (PRJ-20261226-3246, 2 Photomagnet) memang dimaksudkan 2 pcs — tanpa migrasi.

## DR-077: Final checker jadwal event (Rama 4 Des 2026)

- **Masalah:** bot membaca jam acara Shella 11.00–13.00 padahal paket 3 jam; briefing crew sempat memuat jam salah.
  Rama juga khawatir klien pindah tanggal/jam, bot jawab "oke", admin belum baca, sistem belum berubah.
- **Aturan (tetap):** info sederhana yang pasti benar (catatan, kontak WO, sleeve, dll.) boleh langsung diisi bot;
  tanggal/jam/paket/lokasi/add-on dari chat selalu usulan yang wajib di-approve owner di dashboard/Telegram.
- **Checker** `src/lib/events/periksa.ts` (satu definisi): jam aktif ≠ paket + Tambahan Durasi; setup tidak sebelum
  mulai; usulan dari chat yang masih `menunggu`. Tampil di banner merah halaman event (usulan tetap di panel chat),
  field `periksa` di `POST /api/bot/booking` dan `POST /api/bot/klien`, dan kabar ke grup owner saat briefing crew
  terkirim dengan data bermasalah.
- **Tidak ditahan (dikonfirmasi Rama 4 Des 2026: "tetap jalan aja, cukup kabari gua"):** briefing crew tetap terkirim, owner dikabari lewat Telegram grup. Gagal baca data = dilaporkan.
- **Sisi Hermes (belum):** skill cs-wa harus membaca `periksa` + `pembaruan_event.usulan` — konfirmasi ulang ke klien
  kalau ada yang bertentangan, dan menjawab "dicatat, dikonfirmasi admin dulu" untuk usulan, bukan "sudah diubah".

## DR-078: Paket Mingle Photobooth (Rama 4 Des 2026)

- **Sumber:** "PRICELIST MINGLE 2026.pdf". Mingle = crew keliling ke tamu bawa kamera portable, tanpa booth & backdrop.
- **Dua kategori** (`service_type`), karena isi & crew beda:
  - `mingle` (Cetak + File): 2 crew + meja cetak (printer DNP). 2/3/4 jam = Rp2,3/2,8/3,3 jt. **Makan jatah unit
    booth** (printer ikut dibawa).
  - `mingle_file` (File Only): 1 crew, tanpa cetak. 2/3/4 jam = Rp1,6/2,0/2,4 jt. **Tidak** makan jatah unit booth.
  - Di atas 4 jam +Rp500rb/jam; durasi mengikuti booth (2–6 & 8 jam publik, 9–12 jam internal).
- **Polaroid** = add-on `Layout Polaroid (Mingle)` Rp500rb, khusus Mingle (booth Polaroid tetap harga sama). Otomatis
  terpilih di wizard & form admin saat Mingle Cetak + Polaroid; wajib (aturan add-on) dan ikut otomatis di quotation bot.
- **Extend hari H** Mingle = `Tambahan Durasi 1 Jam (Mingle)` Rp600rb (booth Rp500rb, combo Rp750rb). Satu pemilih
  `extendAddonFor()` di `src/lib/portal/core.ts` dipakai rekap & tombol Tagihkan.
- **Voucher Photobooth** 25rb → 35rb (event lama tetap: `event_addons.unit_price` snapshot).
- **Langsung publik** (wizard booking). Modul Booth: `modules: ["mingle"]` untuk kedua kategori (dicatat di
  OPS-BOOTH-SYNC). Revenue tetap 4-100 (fallback).
- **Sinkron lintas sistem (4 Des):** Booking Masuk memetakan teks bot "Mingle …" → mingle / "… File Only" →
  mingle_file (dulu jatuh ke Photobooth Classic). Booth web: wizard tidak lagi mematikan tombol Cetak Mingle,
  mingle_file → Cetak mati (Booth DECISIONS #365). Bot WA (tetra-wa-bot/Hermes): FAQ, penjaga harga, enum kategori,
  form backdrop, dan pricelist Mingle diserahkan ke sesi Hermes; restart bot menunggu izin Rama, gambar pricelist
  menunggu PDF final dari Rama.

## DR-079: Tagihan tambahan setelah lunas + harga khusus (Rama 4 Des 2026)

- **Kasus:** Yessi (PT Framas, PRJ-20261202-9386) pesan Voucher Photobooth dadakan setelah lunas, nota terkirim, dan
  event di-settle. Harga dinaikkan dari pricelist 35rb jadi 50rb (biaya cetak 33rb sudah dicatat 1 Des).
- **Keputusan Rama:** invoice tambahan bernomor sendiri (invoice & nota lama tidak diubah); uang masuk hitungan untung
  event (settle dibuka & ditutup ulang); pricelist Voucher Photobooth 25rb → 35rb.
- **Model:** add-on masuk ke event (satu sumber: Billing, piutang, laporan untung). Invoice tambahan = invoice dengan
  `event_id` NULL + `documents.tambahan_event_id` (semua pencarian "invoice aktif event" tetap invoice utama).
  Keberadaan invoice tambahan membekukan invoice utama di `syncDocNumbersFromEvent`; nota lunas tetap ikut event.
  Tenggat event = tenggat invoice tambahan (+7 hari) supaya status tidak "telat" palsu.
- **Harga khusus:** sudah ada di Edit booking (harga kesepakatan per add-on); dialog tagihan tambahan memakai pola yang
  sama dan menandai "harga khusus" bila beda pricelist. Hermes membaca harga final dari `tagihan_tambahan`/`rincian`.
- **Bug lama yang ikut dibereskan:** (1) settle ulang setelah reopen selalu ditolak (baris reopened kini diarsipkan ke
  audit_log lalu diganti); (2) reopen hanya super_admin → owner juga boleh; (3) Edit booking tidak menghitung ulang
  status bayar; (4) `/api/bot/klien` tidak memuat acara lewat yang masih ada sisa tagihan; (5) ringkasan untung event
  tidak memotong pengeluaran lain (dua angka untung di satu halaman).
- **Hasil Yessi:** tagihan 2.350.000 (sisa 50.000, tenggat 11 Des), INV-TP-02-04122026; untung settle 895.950 →
  945.950; setelah pengeluaran lain (transport 250rb + cetak 33rb) 645.950 → 662.950 (+17.000 = 50rb − 33rb).
  Jurnal "cetak voucher" JE-20261201-FA4B215B ditautkan ke event. Bukti transfer 50rb di Uang Masuk belum dikonfirmasi.

## DR-080: Menu Website — SEO & GEO + Artikel Website (Rama 4 Des 2026)

- **Permintaan:** dashboard SEO/GEO tetraphoto.com disimpan di Tetra Ops, bentuknya seperti Tiska Ops & Atapura Ops.
- **Halaman:** grup menu baru **Website** → `/website/seo-geo` dan `/website/artikel` (owner/super_admin saja).
  - SEO & GEO: "Minta Google mampir" di paling atas (pola Atapura: jatah ±10/hari, Salin/Buka/Tandai + Batalkan 24 jam),
    lalu angka 28 hari Search Console, kata kunci & halaman yang membawa klik, peringkat per kata kunci (+ dikutip
    AI Overview), pesaing yang sering muncul, kesehatan teknis situs.
  - Artikel Website: daftar artikel dari website lewat `GET tetraphoto.com/api/artikel` (header `x-ops-secret`);
    tanpa tombol Tahan (website belum punya penyimpanan untuk itu — menahan = majukan tanggal terbit lalu push).
- **Data:** tabel `seo_checks` (hasil cek) + `website_index_requests` (tanda "sudah diminta"), migrasi
  `20261204g_seo_website.sql`. Cron `/api/cron/seo` 06.45 WIB: cek teknis + status indeks tiap hari, peringkat
  (SerpApi) tiap Senin atau bila >6 hari basi, dengan cek sisa kuota SerpApi dulu.
- **Env:** `WEBSITE_OPS_SECRET` terpasang (sama dengan `OPS_SECRET` website). `GSC_SA_KEY` terpasang 4 Des (base64
  JSON kunci `tetra-seo@tetra-photobooth.iam.gserviceaccount.com`, pengguna "Penuh" di Search Console
  sc-domain:tetraphoto.com). Organisasi Google Cloud `tetraphotobooth-org` melarang kunci JSON secara bawaan
  (Secure by Default) → larangan `iam.disableServiceAccountKeyCreation` di-override Off khusus project
  `tetra-photobooth`. `SERPAPI_KEY` terpasang 4 Des (Free Plan 250 cek/bulan; satu putaran ≈ 18–30
  kata kunci + susulan AI ≤10, tiap Senin → muat). `PSI_KEY` opsional, belum.
- **Alasan "Minta pengindeksan" tetap manual:** Google tidak menyediakan API minta-indeks untuk situs biasa
  (Indexing API hanya untuk lowongan kerja/siaran langsung). Bing/Yandex sudah otomatis lewat IndexNow dari website.

## DR-081: Website → Pengunjung — penghitung kunjungan tanpa cookie + klik WhatsApp (Rama 4 Des 2026)

- **Permintaan:** halaman pengunjung website seperti Atapura Ops (D-157/D-170 di sana). Dipilih **penghitung sendiri**
  (gratis, tanpa akun baru): Vercel Analytics tidak punya API baca di Hobby; GA4 butuh banner cookie & akun.
- **Alur:** website tetraphoto.com mengirim beacon kecil tiap halaman dibuka (termasuk pindah halaman di dalam situs
  Next) dan tiap klik WhatsApp ke fungsinya sendiri `/api/kunjungan` → fungsi itu menambah kota dari header Vercel,
  mengubah IP + browser jadi kode acak harian (sha256 + OPS_SECRET + tanggal; IP tidak disimpan/diteruskan) → POST ke
  Ops `/api/website/kunjungan` dengan `x-ops-secret` (= `WEBSITE_OPS_SECRET`, kunci yang sama dengan jembatan artikel).
- **Data:** `website_visits` + `website_events` (migrasi `20261204h_website_kunjungan.sql`, aditif, RLS owner, ditulis
  admin client). Klik WA dua tahap karena tombol WA Tetra membuka mini-form dulu: `buka-form` (tombol diklik) dan
  `klik-wa` (WhatsApp benar-benar dibuka); label = tombol asal (`asal` di WaButton). Ringkasan satu RPC
  `website_pengunjung(p_hari)`; `website_dibaca(p_hari)` untuk kolom "Dibaca 30 hari" di Artikel Website.
- **Halaman** `/website/pengunjung`: periode 7/30/90 hari; halaman dibuka, pengunjung (per hari), rata-rata, lanjut ke
  WA; grafik per hari; klik WA per tombol/halaman/sumber; halaman terpopuler; asal; perangkat; kota.
- **Batas jujur (ditulis di halaman):** orang yang sama di hari berbeda terhitung lagi; kota = perkiraan jaringan;
  WhatsApp terbuka ≠ chat terkirim. Robot, pratinjau tautan, dan browser otomatis tidak dihitung (`uaRobot`).

---

## DR-082: Kontak belum terdaftar → "Nomor WO/EO" (master vendor)

**Status:** Accepted (owner 2026-12-05: "selain sebagai nomor client atau pic, bisa pilih nomor EO atau WO juga. ini kan sebenernya dia WO yang suka bawa klien")
**Date:** 2026-12-05
**Kasus:** Ariso & Friends WO (082111617772) chat bot dan diusulkan ke acara Shella; dia rekanan yang membawa klien, bukan klien/PIC acara itu.

### Decision
1. Tombol **Nomor WO/EO** di kartu Kontak belum terdaftar (DR-064) → pilih vendor yang ada atau ketik nama baru (terisi nama kontak WA) → `jadikanVendor`: `ensureVendorContact` (vendor baru: nomor ini jadi `contacts.phone`, nomor yang dibaca bot; vendor lama: masuk `vendor_pics`, dan jadi `phone` kalau kosong). Usulan ditutup `status=ditambahkan, peran='wo'` (CHECK dilebarkan, migrasi `20261205_kontak_usulan_peran_wo.sql`).
2. **Event dan tagihannya tidak disentuh** — `channel` direct→vendor mengubah hitungan uang (komisi/potongan). Kalau acaranya memang lewat WO, owner ubah di form booking event.
3. `POST /api/bot/kontak-usulan`: nomor yang tercatat di master vendor (phone atau `vendor_pics[].contact`) tidak diusulkan → `{ ok, usulan_id: null, kandidat: 0, vendor: true }`.
4. Batas: bot WA mengenali vendor hanya dari `contacts.phone` (cache 1 jam, `~/tetra-wa-bot/src/lib/supa.js fetchVendorContacts`). Nomor PIC kedua vendor lama belum dikenali bot sebagai rekanan sampai bot ikut membaca `vendor_pics` (perubahan bot → lewat Hermes).

## DR-083: Instagram klien punya kolom sendiri — `events.client_instagram` (Rama 5 Des 2026)

### Context
Rama: "di booking engine itu ditambahkan saja kolom instagram / social media klien… jangan disimpan di catatan… biar tim sosmed saat bikin postingan bisa tag kliennya". Kasus: Booking Masuk Febi Lestari (12 Des) — bot kirim `instagram: "febbylstr2 & kikiriuh_"`, jatuh ke Catatan untuk Crew.

### Decision
1. Migrasi aditif `20261205b`: `events.client_instagram text[]` (nullable, handle tanpa @, huruf kecil, maks 6 = kontrak Booth/portal).
2. Satu pembaca `src/lib/events/instagram.ts parseInstagram`: ada "@" → hanya kata ber-@; tanpa "@" → dipecah di koma/&/"dan", potongan berspasi = kalimat biasa (dibuang, pemanggil mencatatnya ke catatan crew). Parser portal (`lib/portal/core.ts`, isian klien sendiri) dibiarkan — perilakunya beda (pisah spasi) dan dipakai kontrak Booth.
3. Form booking: isian "Instagram klien" di bagian Klien & acara. `updateBookingCore`: kunci yang **tidak dikirim** = kolom tidak disentuh (pemanggil lama tidak bisa menghapusnya diam-diam).
4. Booking Masuk → event: `data.instagram` masuk kolom, bukan catatan. Info dari chat ke event yang sudah ada (bot-updates): kolom kosong langsung diisi (AUTO_SET); akun baru ditambahkan lewat usulan; akun lama tidak pernah dihapus.
5. Tampil: halaman event (gabungan kolom ini + `client_bookings.instagram` dari portal, link instagram.com) dan halaman crew (chip). Crew boleh lihat.
6. **Tidak dikirim ke Booth**: halaman foto tamu Booth hanya memuat akun yang klien isi sendiri di portal dengan pernyataan "ditampilkan" (INTEGRASI §2.2). Akun dari admin/bot belum tentu setuju dipublikasikan.
7. Booking lama yang IG-nya sudah di catatan crew tidak dipindah massal. Febi diisi lewat form edit (uji jalur asli 5 Des); baris catatannya dibiarkan.

## DR-084: WA klien (pemilik acara) terpisah dari WA Pembooking — `events.klien_wa` (Rama 5 Des 2026, audit kontak #2)

### Context
Audit kontak 5 Des: `client_wa` = "WA Pembooking" (tagihan & pengingat, wajib). Di 34 dari 82 event lewat vendor isinya nomor WO, jadi nomor pengantin/klien asli tidak punya tempat. Retensi, KPI konversi WA (`wa_lead_convert`), dan bot sudah mengecualikan event vendor, jadi yang benar-benar kurang: tempat nomor klien asli, dan tombol usulan "Nomor klien" yang menimpa WA Pembooking tanpa jejak.

### Decision
1. Migrasi aditif `20261205c`: `events.klien_wa text` (opsional). `client_wa` tetap WA Pembooking — tagihan, pengingat, dokumen, Billing tidak berubah.
2. Form booking: isian "WA klien" di Klien & acara (min 9 digit kalau diisi). Kunci tidak dikirim = kolom tidak disentuh (pola DR-083).
3. Pengenal nomor ikut membaca `klien_wa`: `cocokNomor` (bot `/api/bot/klien`, bukti DP, Kontak belum terdaftar) → peran `client_wa`; `penerimaKelengkapan` → Klien = `klien_wa ?? client_wa`, WA Pembooking yang beda muncul sebagai Pemesan; pesan galeri ke klien mendahulukan `klien_wa`.
4. Kontak belum terdaftar → "Nomor klien" sekarang mengisi `klien_wa`; WA Pembooking tidak pernah ditimpa dari sana (mengganti `klien_wa` lain tetap lewat konfirmasi).
5. Tidak ada backfill; nomor WO di `client_wa` event lama memang benar sebagai pembooking.

## DR-085: Satu aturan simpan nomor HP — `rapikanNomor` (Rama 5 Des 2026, audit kontak #3)

### Context
Audit kontak: nomor di events tersimpan campur aduk ("+62 896-…", "8313…", "0812-9890-…", "08…"). Pencocokan sudah aman (semua pakai 9 digit terakhir), tapi tampilan, salin-tempel, dan pencarian manual jadi tidak konsisten.

### Decision
1. Satu fungsi `src/lib/format.ts rapikanNomor`: isian murni nomor (digit/spasi/+/-/titik/kurung, ≥ 8 digit) → "08…" via `formatPhoneLocal`; selain itu ("-", teks) disimpan apa adanya supaya tidak ada isian owner yang hilang.
2. Dipasang saat simpan di semua jalur tulis events: form booking (`client_wa`, `klien_wa`, `pic_wa`, `vendor_contact`, `extra_pics[].wa` lewat `parseExtraPics`) dan sinkron portal klien (`pic_wa`). Jalur bot (`parsePic`, inbox defaults) sudah merapikan sebelumnya.
3. 12 salinan "9 digit terakhir" di modul berbeda **tidak** disatukan: tiap salinan dijaga konteksnya, risiko regresi lebih besar dari manfaatnya.
4. Nomor lama: `scripts/rapikan-nomor-event.ts` (DRY-RUN default; `--apply` = satu blok atomik dengan guard nilai lama). Dry-run 5 Des: 88 event (86 aktif) — client_wa 84, pic_wa 83, vendor_contact 19, extra_pics 2. Rama "jalankan" → `--apply` 5 Des: 88 event dalam satu transaksi; dry-run ulang = 0.

## DR-086: Alur Kontak belum terdaftar dirapikan (Rama 5 Des 2026, audit kontak #4)

### Context
Audit kontak: (a) pencocokan nomor bot hanya melihat acara mendatang + 3 hari terakhir, padahal klien masih chat soal galeri/pelunasan berminggu-minggu setelah acara → nomor terdaftar dilaporkan "belum terdaftar"; (b) "Ganti nomor klien" membuang nomor lama; (c) "Bukan klien" tidak bisa dibatalkan, padahal nomornya tidak pernah diusulkan lagi.

### Decision
1. `eventsTerbuka` (kontak-usulan/server.ts): acara mendatang, selesai ≤ 30 hari, **atau** lebih lama tapi `remaining_balance > 0` (status ≠ cancelled). 30 hari = perkiraan umur galeri; masa aktif persis hanya ada di Booth dan tidak dipanggil per chat. Uji: nomor Arif & Anne (acara 28 Nov) → `sudah_terdaftar`.
2. Ganti WA klien: nomor lama otomatis masuk PIC cadangan "WA klien lama" (kalau belum ada); PIC cadangan penuh (5) → ditolak dengan pesan, tidak ada yang hilang diam-diam. Nomor disimpan lewat `rapikanNomor` (DR-085).
3. "Bukan klien" bisa dibatalkan: daftar "Ditandai bukan klien" (20 terakhir) di panel Booking Masuk, tombol Batalkan → usulan terbuka lagi (`batalkanBukanKlien`).
4. Tidak ada pesan WA dari alur ini; data event tetap hanya berubah lewat tombol owner.

## DR-087: Dashboard klien otomatis untuk nomor klien utama + akses bot (Rama 5 Des 2026, kasus Yekki)

### Context
Yekki (Acara Natal 19 Des, event buatan admin lewat WA) verifikasi nomor di booking.tetraphoto.com lalu bertanya "kok booking saya kosong". Portal hanya menampilkan `booking_members`; event buatan admin baru muncul setelah owner menekan "Dashboard klien → Buat & kirim ke WhatsApp". Bot sempat bilang invoice ada di dashboard padahal belum dibuka. Rama: "otomatis untuk nomor klien utama aja … kedepannya bot harus punya akses juga".

### Decision
1. **Nomor klien utama** = `klien_wa` kalau diisi; kalau kosong `client_wa`, **kecuali** event lewat vendor (di sana `client_wa` = nomor WO, DR-084). PIC, pemesan lain, PIC cadangan, dan WO tidak ikut. Satu fungsi `nomorKlienUtama` (core.ts).
2. **Tautan otomatis:** setiap buka `/akun`, akun portal (nomor sudah terverifikasi) ditautkan ke semua event tidak batal/terhapus/demo yang nomor klien utamanya sama (`linkClientEvents`). Hanya event yang belum tertaut ke orang itu yang diproses. Perannya sama dengan undangan owner: pemesan, atau pemilik (tanpa harga Tetra) di event vendor yang potongan-langsung.
3. **Akses bot:** `POST /api/bot/dashboard-klien {phone, event_id?, name?}` (API spec §25) melakukan hal yang sama dengan tombol owner untuk nomor klien utama, lalu mengembalikan link masuk satu-ketuk (14 hari). Nomor selain klien utama → 404. Endpoint tidak mengirim WA; kalimat dan kapan dipakai ditentukan Hermes (cs-wa).
4. Tombol owner, tautan otomatis, dan endpoint bot memakai satu jalur (`joinEventBooking` + `ensurePortalPerson`, event-booking.ts).
5. Tidak ada backfill: event lama tertaut saat kliennya membuka dashboard atau saat bot/owner membuat link.

## DR-088: Kode katalog frame + desain frame dari booking (Rama via hermes-90, 5 Des 2026)

### Context
Rama: desain frame punya kolom sendiri di booking engine (bukan catatan crew), dan klien bisa menyebut kode katalog ("4R-07") ke bot — diketik atau dibaca dari screenshot katalog. Kontrak dengan sesi HERMES (kartu t_bee0fefb): data POST /api/bot/booking tetap flat + kunci baru `kode_frame`; GET /api/bot/frame untuk konfirmasi ke klien.

### Decision
1. **Tidak ada sistem desain ketiga.** Desain frame per event = `design_requests` yang sudah ada (mode template/custom/upload, template_id, brief jsonb, stage, Antrean Desain). Event tanpa portal mendapat booking portal lewat `ensureEventBooking` (pola yang sama dengan semua event vendor), jadi `booking_id` tetap NOT NULL dan jalur file/ACC portal tidak berubah.
2. **Tahap 1 (live):** `design_templates.kode` (migrasi `20261205d`, unik, CHECK `^(2R|4R|PL)-\d{2,3}[A-Z]?$`, huruf besar, kode saja). Diisi dari nama file unggahan ("4R-07 Floral Gold.png" → kode 4R-07, nama "Floral Gold"; `kodeFromFile`/`nameFromFile`) atau diedit di /design/templates. Awalan harus cocok dengan ukuran template; kode dobel ditolak. Sinkron Booth tidak menyentuh kolom ini.
3. **Tahap 2 (live):** bagian "Desain frame" di form booking (setelah Backdrop; hanya layanan bercetak): Template katalog / Custom / Desain sendiri, pilih template (kode · nama · ukuran; Custom = rujukan opsional), teks yang dicetak, tema/warna, "Ubahan dari katalog" (Custom), catatan. Disimpan ke design_requests spot 1 lewat `simpanDesainFrame` setelah event tersimpan (create & updateBookingCore; pemanggil tanpa kunci `desain_mode` tidak menyentuh desain). Desainer sudah mulai (stage ≠ brief) → form hanya ringkasan, tidak ditimpa. Template katalog tanpa pilihan template ditolak sebelum apa pun disimpan.
3b. Setelan `design.katalog_kode_lengkap` (default mati), toggle "Katalog berkode sudah lengkap" di /design/templates. GET /api/bot/frame 404 → `{ok:false, katalog_siap}`; bot hanya boleh bilang "kode tidak ada di katalog" kalau katalog_siap true (unggahan bertahap tidak boleh jadi info palsu ke klien).
4. Pemetaan bot (tahap 3): desain_frame "Template katalog"|"Custom"|"Desain sendiri" → mode template|custom|upload; nilai bebas lain → brief.catatan; kode_frame tanpa desain_frame → mode template; brief pakai kunci portal (`teks_frame` = teks yang dicetak, `subjudul`, `tanggal_frame`, `hashtag`, `tema`, `warna`, `catatan`) — keterangan bebas tidak pernah masuk teks yang dicetak.
5. **Tahap 3 (live):** pemetaan di atas = `frameDesignFromBot` (src/lib/design/frame-form.ts), satu fungsi untuk dua jalur. (a) Booking Masuk → Buat booking: bagian Desain frame terisi dari kartu, kunci frame tidak dicatat dobel di Catatan Crew, kode tak dikenal = peringatan kuning di banner. (b) Kiriman bot ke event yang sudah ada (`processBotUpdates`): `isiDesainDariChat` → isian kosong diisi, isian berbeda TIDAK ditimpa tapi dicatat di brief.catatan ("Dari chat 5 Des 2026: - Nama di frame: …"), template → custom kalau chat bilang custom, desain sendiri tetap; kunci yang masuk desain dilaporkan di `pembaruan_event.diisi` dan tidak jadi catatan crew. Desainer sudah mulai / event tanpa cetak / gagal → jatuh ke catatan crew seperti dulu. `nama_frame` → brief.teks_frame, `teks_frame` bot → brief.subjudul, `ubahan_frame` → brief.ubahan, logo/pose → baris catatan. Kode 2R untuk pesanan 4R sah (desainer menyesuaikan).
6. **GET /api/bot/frame?kode=** (Bearer AVAILABILITY_API_TOKEN): 200 `{ok:true, kode, nama, ukuran, orientasi, preview_url, katalog_siap}` (hanya template aktif & tidak diarsip Booth; preview_url signed 6 jam) · 404 `{ok:false, katalog_siap}`. Kode dinormalkan ("4r 07" → 4R-07).
7. **Tahap 4 (live):** kartu Antrean Desain menampilkan template yang dipilih / dirujuk (pratinjau + kode · nama + ukuran template), tanda kuning "Template 2R-07 → dibuat ukuran 4R" kalau ukuran template beda dengan pesanan, "Ubahan klien" tebal tepat di bawah template, dan brief berlabel baku (`BRIEF_LABEL`, urutan `BRIEF_KEYS`; kunci lain tetap tampil).
8. **Referensi klien (Rama 5 Des):** poster, flyer, banner, key visual yang dikirim klien sebagai bahan desain custom = `design_files` kind `referensi` (tabel yang sama dengan unggahan klien di portal). Tim menempelkan referensi dari WA di kartu Antrean Desain ("Tambah referensi dari WA", beberapa file sekaligus, gambar/PDF, R2 `…/desain/<req>/tim/`), tampil sebagai pratinjau, bisa dihapus kalau salah tempel. Penerusan otomatis gambar dari bot = langkah berikut, perlu kontrak dengan sesi HERMES.

## DR-089: Kontak › Klien diturunkan dari event (audit kontak #5, Rama 5 Des 2026)

### Context
Audit kontak: halaman /contacts membaca tabel `contacts` hasil impor lama — klien baru tidak pernah masuk (33 event baru tanpa kartu kontak), ada kartu dobel, 45 kontak tanpa jenis. Rama menyetujui rekomendasi: daftar klien diturunkan dari event, bukan tabel isian manual.

### Decision
1. /contacts = **Klien**: satu baris per orang, dihitung tiap kali halaman dibuka dari event yang tidak dihapus & tidak batal (`daftarKlien`, src/lib/contacts/klien.ts, murni + test). Kunci = nomor klien (`klien_wa`, kalau kosong `client_wa`, 9 digit terakhir). Nomor/nama diubah lewat Edit booking — tidak ada isian kedua yang bisa basi.
2. **Nomor WO bukan klien.** Event lewat vendor tanpa `klien_wa` yang `client_wa`-nya nomor WO (sama dengan kontak vendornya di event mana pun, atau nomor kartu vendor) → klien dikelompokkan per nama, kolom WA "Belum ada", nomor WO tampil sebagai "pemesan". Mencegah satu nomor WO jadi "klien 13 acara". Data 5 Des: 175 klien dari 182 event; 38 event bernomor WO, 67 bernomor kosong/"-" (64 di antaranya event lama hasil migrasi).
3. Kolom: Klien · WA klien · Acara (jumlah + berikutnya/terakhir, tautan ke event) · Lewat/pemesan · Instagram; filter Ada acara mendatang / Sudah lewat; cari nama/nomor/IG/WO.
4. Tabel `contacts` **tidak dihapus**: tetap dipakai kartu vendor & impor legacy. Halaman lamanya pindah ke /contacts/arsip ("Arsip impor"); /vendors "Lihat kontak" dan /contacts/import mengarah ke sana.

## DR-090: Referensi desain dari bot WA → Antrean Desain (Rama 5 Des 2026, kontrak Hermes t_6c485d90)

### Context
Klien sering mengirim poster, flyer, banner, key visual, atau logo lewat WA sebagai bahan desain custom. DR-088 §8 baru menyediakan tempel manual oleh tim. Rama setuju penerusan otomatis dari bot sebagai tahap terpisah; rilis bot SETELAH paket kode frame.

### Decision
1. **POST /api/bot/desain/referensi** (Bearer AVAILABILITY_API_TOKEN), body `{phone, event_id|null, gambar (base64), gambar_mime, caption, isi, waktu_pesan (ISO +07:00), wa_msg_id}`. Selalu 200 `{ok:true, tersimpan, id, alasan?}` untuk keputusan bisnis; 400 hanya body rusak, 500 hanya gagal teknis (bot mencoba ulang). Bot menghapus salinan lokal hanya kalau `tersimpan:true`.
2. **Idempoten per wa_msg_id** (satu gambar = satu POST; tabel `design_referensi_bot`, UNIQUE). Kiriman ulang setelah gagal menempel → ditempel ulang, tidak dobel.
3. Tujuan: `event_id` acara yang masih akan datang → langsung `design_files` acara itu. `event_id` tidak dikenal / lewat / batal → `tersimpan:false, alasan:"event_id tidak dikenal"` (tidak pernah membuat acara). `event_id` null (tahap booking) → tertahan di kartu Booking Masuk nomor itu (tampil "Referensi desain dari chat" di kartu) dan dipindah ke `design_files` saat kartu jadi event (Buat booking & Gabungkan ke event). Kartu nomor itu sudah jadi event → langsung ke acaranya.
4. Jenis dari awalan `isi`: `logo:` → kind logo; `inspirasi:` / `desain_final:` → kind referensi, label "Desain final" di kartu. `isi` disimpan di `design_files.keterangan` (kolom baru, tooltip pratinjau).
5. Desain yang sudah dikerjakan/ACC **tidak dibuka ulang**: referensi tetap jadi entri baru + notifikasi desainer & grup owner (`notifyDesigner`).
6. Hanya gambar (jpg/png/webp/heic); format lain → `tersimpan:false` (bot meneruskan ke admin). File di R2 `referensi-bot/{event|inbox}/…`.

## DR-091: Arah portal booking setelah audit 5 Des 2026 (Rama 5 Des 2026, "sesuai rekomendasi")

### Context
Audit `docs/AUDIT-BOOKING-PORTAL-2026-12.md`: sejak 7 Okt wizard belum dipakai klien asli (0 draf, 0 DP); kanal hidup = WA + bot + WO. Dashboard membaca salinan booking, bukan event. Gaya masih Booth v2, sedangkan Booth pindah ke v4 "Lembut" (Booth DECISIONS #342, 30 Nov).

### Decision
1. **Posisi portal = pendamping WA**, bukan pengganti. Dashboard dipakai untuk status, bayar, desain, dokumen, galeri; wizard tetap ada sebagai jalur mandiri + kalkulator harga.
2. **Desain ikut spec Booth v4** (`TETRA BOOTH APP/tetra-booth/docs/design/v4/DESIGN.md`, token `packages/ui/src/tokens.css`) tanpa handoff Claude Design baru. Urutan: token dulu (pola Booth #349), lalu struktur.
3. **Katalog template ke klien tidak memakai nama internal** (sering nama klien lama): label = kode katalog (DR-088) atau "Template 3 · 4R" (angka di depan supaya tidak terbaca bot sebagai kode 4R-03) (`labelKlien`, `src/lib/design/template-name.ts`). Nama yang tercetak di gambar preview **dibiarkan** (Rama 5 Des: hanya contoh preview, yang penting fotonya terlihat).
4. **Website boleh menambah CTA "Cek tanggal / Booking online"** sejajar WA di hero & tab bar (repo website, milestone M5).
5. P0 keamanan (29362907, a217c8c1): tautan otomatis acara hanya untuk nomor terverifikasi WA; terima DP berklaim (anti-dobel) + cek ulang slot; 1 bukti DP menunggu per orang (WO 5) — **sengaja tanpa kedaluwarsa 48 jam** agar klien yang sudah transfer tidak kehilangan slot karena admin telat cek; undangan WA hanya akun terverifikasi WA + batas 60/hari total.

## DR-092: Saldo titipan di pemilik mobil sewa (Rama 6 Des 2026)

### Context
5 Des 2026 Mobil Singgih mogok pulang event Shella & Alfian. Tetra menalangi servis Rp1.095.000 (BCA, part 895rb + jasa 200rb). Singgih mengganti lewat sewa: sewa berikutnya tidak dibayar tunai tapi memotong talangan. Dicatat sebagai biaya = untung Desember turun 1,095jt lalu sewa berikutnya tampak gratis (dua angka salah).

### Decision
1. Talangan = **aset 1-330 Titipan Sewa Mobil** (Dr 1-330 / Cr bank), bukan biaya. Saldo menempel ke mobil: `transport_vehicles.saldo_coa`. Mobil kedua yang dapat titipan wajib kode sendiri (1-331, …).
2. **Bukan baris `bank_accounts`**: 27 pembaca tabel itu (pilihan rekening bayar klien, invoice, kas & bank) akan ikut menampilkannya.
3. Kartu Transport event: "Dibayar oleh → Saldo titipan" → `events.transport_paid_by = 'acct:<transport_vehicles.id>'`. `paid_from_account_coa` jatuh ke `transport_vehicles.saldo_coa`, jadi settle yang ada mengkredit 1-330 (biaya sewa tetap masuk OpEx event, penjaga saldo tetap jalan). Tanpa hutang ke owner.
4. Event 5 Des ikut dipotong (Rama). 4 sewa × 250rb; **sisa 95rb dianggap lunas = biaya Tetra** (Rama: compliment untuk Singgih). Aturan umum di RPC `lunaskan_sisa_titipan` dipanggil setelah settle: sisa > 0 dan < harga sewa event itu, tanpa sewa lain yang masih menunggu titipan → Dr 5-212 / Cr 1-330, sekali per event.

## DR-093: Item "Lain-lain" rekap masuk akun bebannya (Rama 6 Des 2026, "benerin… dan jangan terulang")

### Context
Settle menaruh semua item Lain-lain rekap yang ditalangi crew di Konsumsi (5-240) dan yang dibayar owner di Operasional lain (5-900). Event Shella & Alfian: bensin 100rb, kuota 15rb, biaya admin top up 2.500, makan 44rb salah kelompok. Isi Lain-lain sepanjang sejarah: kuota/pulsa, gojek antar mobil, biaya admin, makan-minum.

### Decision
1. Satu penebak: `kategoriBiayaLain(note)` (quick-record-categories.ts) = tebakan kotak "Beli apa?"; tak dikenali → Konsumsi.
2. `settleEvent` menandai `crew_rekap.lainnya_items[].coa` sebelum RPC (item yang sudah bertanda tidak diubah). SQL tidak menebak — hanya membaca tanda (migration `20261206b_lainnya_coa.sql`): coa transport (5-210..5-214) → kelompok transport; selain Konsumsi → `misc_coa`, dan `_create_settlement_journal` memecah baris Konsumsi per akun itu. Tanpa tanda = Konsumsi (perilaku lama).
3. Biaya Lain-lain yang dibayar owner → kategori antrean dari penebak yang sama (catatPrefill), bukan lagi Operasional lain.
4. Data lama tidak diubah kecuali event Shella (datafix 6 Des). Total OpEx & untung tidak berubah — hanya akunnya.

## DR-094: Link booking terisi per nomor WA (Rama 7 Des 2026, lewat sesi HERMES)

### Context
Bot WA sudah mengumpulkan data acara di chat, lalu klien harus mengetik ulang semuanya di booking web + verifikasi kode WA (±33–38 ketukan, 2× pindah aplikasi).

### Decision
1. `POST /api/bot/booking-link` → `/booking?t=<token>` (tabel `portal_booking_links`, **bukan** `portal_invites` supaya token tak bisa dipakai di /akun/masuk). `phone` wajib nomor asli; LID ditolak → bot pakai link biasa + kode.
2. Wizard terisi field wizard saja (paket, durasi, tanggal, jam, jenis acara, kota, venue, nama, nama acara); harga tidak pernah dari bot; promo tidak (Rama tidak mencentang). Pembuka satu tombol "Lanjutkan booking" → layar pertama yang kosong (`firstGap`).
3. Nomor dianggap terverifikasi (chat datang dari nomor itu, DR-027): **48 jam, sekali pakai** — dihabiskan saat booking dikirim (pratinjau WA ikut membuka URL), `opened_at` dari browser. Link basi: isian tetap, nomor lewat OTP.
4. Membuka link tidak membuat sesi. Sesi dibuat setelah booking hanya kalau nomor belum punya booking lain (link diteruskan tak membuka dasbor/harga lama).
5. Satu fungsi `createBookingLink` untuk bot & admin; idempoten per kartu Booking Masuk (link lama dicabut, isian digabung). Booking web ditautkan ke kartunya (`booking_inbox.client_booking_id`).
6. NEXT: kartu Booking Masuk (garis status, edit isian oleh admin, buat/kirim ulang/cabut, penanda nyangkut 24 jam) + baris corong — kolom `created_by`, `opened_at`, `used_at` sudah ada.

## DR-095: Izin foto acara ditampilkan Tetra (Rama 7 Des 2026)

### Context
Rama minta centang izin foto di form booking. Centangnya sudah ada (`client_bookings.detail.izin_portofolio`), tapi teksnya
"untuk portofolio", nilainya tidak tampil di admin, dan hilang saat booking web dikonversi jadi event.

### Decision
1. Kolom `events.photo_consent boolean` (NULL = belum ditanya, true = boleh, false = tidak). Migration
   `20261207b_event_photo_consent.sql` (aditif, sudah diterapkan). Event lama tetap NULL (25 event bertaut booking web tidak
   punya data izin — tidak ada isian mundur).
2. Konversi booking web (`portal-admin` → `createBooking`, jalur yang sama dengan form) membawa izin: dicentang → boleh,
   tidak dicentang → tidak, kunci tidak ada → belum ditanya.
3. Form booking admin: pilihan "Foto boleh ditampilkan" (Belum ditanya · Boleh · Tidak) untuk booking dari chat; tampil di
   detail event (kartu Klien & Acara). Kunci tidak dikirim (bot, MCP lama) = kolom tidak disentuh.
4. Teks ke klien halus, tanpa kata "promosi" (Rama: "biar klien tidak terintimidasi"): "Boleh, beberapa foto dari acaraku ikut
   ditampilkan di Instagram dan galeri Tetra Photobooth. Opsional." Tidak tercentang otomatis (UU PDP: izin dari klien).
5. Catatan terbuka: pasal 8 S&K website masih model "boleh kecuali klien menolak" — beda dengan centang opsional; perlu
   keputusan Rama sebelum diselaraskan.

## DR-096: Kategori frame dikelola owner, satu frame boleh beberapa kategori (Rama 8 Des 2026)

### Context
Rama minta chip jenis acara di galeri katalog (default Semua, di dalam tiap ukuran), lalu tombol untuk tambah/edit kategori dan meng-assign tiap frame — boleh lebih dari satu kategori. `design_templates.category` tidak bisa dipakai: kolom itu milik sync Booth dan ditimpa tiap sinkron, dan hanya satu nilai.

### Decision
1. Tabel `design_categories` (nama unik, sort) + `design_template_categories` (penghubung, CASCADE dua arah). Hapus kategori = frame hanya lepas dari kategori itu.
2. Nama kategori dipakai apa adanya di dashboard dan galeri klien (satu sumber, tanpa peta label). Isi awal oleh Claude, Rama menyesuaikan: Pernikahan, Ulang tahun (Sweet 17 digabung — kata Rama sama saja), Wisuda, Kantor & instansi, Natal, Umum ("Serbaguna" ditolak, terdengar seperti gedung).
3. Galeri: chip hanya muncul kalau ukuran itu punya ≥2 kategori, urut terbanyak; ganti ukuran → kembali ke Semua; cari kode lintas semua.
4. Template baru dari Booth tidak otomatis diberi kategori (tampil "Tanpa kategori" berwarna di kartu); owner mengatur sendiri.

## DR-097: EO yang booking dipisah dari klien, kontak orang klien, ruangan venue (Rama 8 Des 2026)

### Context
Invoice INV-TP-03-04122026 (Labiru Tour, EO) diubah jadi event: Labiru Tour masuk ke kolom Klien, Hani (orang EO) jadi PIC, dan venue tertulis "Pullman Ciawi Vimala Hills — Kayu Manis Room" dalam satu kolom (master venue jadi dobel per ruangan). Form sebenarnya sudah punya blok EO (Sumber = Vendor), tapi namanya "Vendor" dan tersembunyi di langkah 1, jadi tidak terpakai.

### Decision
1. Tidak ada kolom EO baru: EO tetap `channel='vendor'` + `vendor_name` (perusahaan EO) + `vendor_pic_name` (orang EO) + `vendor_contact`. Label channel jadi "EO / Vendor", bagian 2 "EO / WO / vendor yang booking".
2. Di bagian Klien & acara (channel bukan vendor) ada tombol "<nama> itu EO, bukan klien": pindahkan nama klien → EO, pembooking → PIC EO, WA → WA PIC, invoice ditujukan ke EO, kosongkan klien supaya diisi pemilik acara sebenarnya.
3. `events.klien_name` (baru): nama orang di pihak klien, berpasangan dengan `klien_wa`. `client_org` tetap nama perusahaan/instansi/pengantin. "Pembooking sama dengan klien" sekarang mengambil nama orang (klien_name), bukan nama perusahaan.
4. `events.venue_room` (baru): ruangan/ballroom. Master `venues` tetap per gedung. Dokumen/briefing/halaman crew menampilkan "Venue — Ruangan" lewat satu helper `venueWithRoom`; teks venue dari dokumen dipecah balik lewat `splitVenueRoom` (prefill Deal dan ensureVenue dokumen lepas).
5. Migration `20261208b_event_venue_room_klien_name.sql` (aditif, sudah diterapkan). Kontrak bot/MCP Hermes tidak diubah.

## DR-098: Form booking disusun 4 kelompok + perbaikan audit 6 hukum desain (Rama 8 Des 2026)

### Context
Audit `docs/AUDIT-FORM-BOOKING-6-HUKUM-2026-12.md` menemukan 12 bagian tanpa kelompok, 54 kolom terbuka sekaligus, checkbox bawaan, emoji di keterangan, tombol 36 px di HP, dan centang "Kelengkapan" palsu untuk booking EO. Rama: "benerin semuanya".

### Decision
1. Badan form = 4 kelompok berjudul yang sama dengan panel kanan: Yang booking & klien (Sumber, EO/relasi, Sales, Klien, Kontak) · Jadwal & lokasi · Paket & perlengkapan (Layanan, Backdrop, Desain, Add-on, Bonus) · Harga. Nomor bagian dihitung dari yang tampil (`stepOf`). Anchor panel: cluster-source / cluster-event / cluster-service / cluster-price.
2. Sales Tetra & Bonus mulai tertutup kalau kosong. `CollapsibleCard keepMounted` dipakai semua bagian form booking — kartu tertutup tetap mengirim isiannya (dulu kartu yang ditutup membuang inputnya).
3. Gross-up PPh tampil untuk kategori corporate/gathering/instansi atau kalau sudah terisi; lainnya tombol "+ Gross-up PPh".
4. Checkbox bawaan → `ToggleRow` (sakelar, seluruh baris bisa diketuk) dan kotak centang custom di add-on. Emoji di keterangan → `HintStatus` (ikon). Tombol pill 44 px di HP.
5. HP: `MobileGroupNav` (Klien · Jadwal · Paket · Harga + titik status) menempel di atas.
6. "Kelengkapan" item pertama = "Klien belum diisi" (tanpa centang) untuk booking EO yang kliennya kosong.
7. Dokumen ditujukan ke nama yang ada di daftar EO/rekanan → form langsung pindah ke bagian EO saat dibuka.
8. Nomor WA dibaca mata lewat `groupPhone` (0821-3713-7179); penyimpanan tetap `rapikanNomor`.
9. Tidak dipasang: peringatan "Kota vs Kabupaten" — availability.ts membuang kata itu sebelum membandingkan, jadi tidak berpengaruh.

## DR-099: API baca-saja untuk Studio Konten (Rama 11 Des 2026)

Rama: "buat mcp atau api tetra ops dengan studio konten supaya dia lebih tahu tentang Tetra Photobooth".
Studio Konten (repo konten IG) minta API, bukan MCP (dipanggil skrip `scripts/tetra-ops.mjs` di sana).

1. `GET /api/studio-konten/{acara|jadwal|ringkasan|katalog|desain}`, Bearer `STUDIO_KONTEN_TOKEN`
   (token sendiri, bukan MCP_API_TOKEN yang setara owner). Satu file: `src/app/api/studio-konten/[bagian]/route.ts`.
2. Disaring di server: nama klien → inisial ("R & I"), tanpa HP/email/alamat, tanpa nominal per klien,
   HPP/margin, atau data crew. Harga katalog boleh (pricelist publik); add-on tanpa kolom `hpp`.
3. Galeri acara dari Booth hanya kalau `photo_consent` bukan false (NULL ikut keputusan Rama 5 Des: semua
   klien setuju fotonya dipakai); dibatasi 30 acara terbaru per panggilan (satu fetch Booth per acara).
4. `desain` = katalog frame berkode (`katalogRows()` dipakai bareng /katalog/<token>) + link R2 7 hari
   (frame terisi foto & frame kosong).
5. Kunci R2 Booth sengaja TIDAK diberikan ke Studio Konten (kuncinya bisa hapus, melewati foto yang
   disembunyikan klien, tak terpetakan ke acara). Foto lengkap per acara lewat endpoint Booth baru
   (dikerjakan sesi Booth) yang nanti diteruskan Ops sebagai `/api/studio-konten/foto`.
6. Tidak tersimpan di Ops: testimoni klien & pertanyaan tersering (sumbernya FAQ-KLIEN.md di repo bot WA).
7. `foto` (11 Des, sore): semua foto galeri publik satu acara dari Booth #378, izin foto dicek di Ops.
8. Arsip foto terbaik sebelum galeri Booth dihapus (Rama: "simpan 5–15 foto, khususnya pengantin"):
   Studio Konten memilih (bisa melihat isi foto) → `POST /api/studio-konten/arsip {kode, foto:[{session_id,kind,idx,catatan}]}`
   → Ops menyalin ke R2 Ops `stok-foto/<kode>/` + tabel `foto_arsip` (maks 20/acara, hanya original/strip).
   Jaring pengaman cron harian `/api/cron/arsip-foto` 07.15 WIB: galeri dihapus ≤14 hari lagi & belum ada arsip → 10 foto
   merata (satu per sesi). ±1 MB/foto → ±20 MB/acara, aman di free tier R2. Booth menghapus SEMUA objek acara saat purge;
   file resolusi kamera penuh tetap di laptop booth (tanpa pembersihan otomatis) sampai dihapus manual.
9. Rama 11 Des: Studio Konten yang memilih foto terbaik tiap Senin (rutin dicatat di repo Studio Konten); cron Ops tetap cadangan.
10. Jadwal cloud Claude "Tetra: arsip foto terbaik tiap Senin" (trig_01YNcQzhDxtN7swGUoRXhdXW, Senin 09.00 WIB, Sonnet) memilih & POST /arsip tanpa perlu sesi Studio Konten dibuka. Token terpisah `STUDIO_KONTEN_CLOUD_TOKEN` (env Vercel + variabel environment cloud "Default"), bisa dicabut tanpa mematikan skrip lokal.
11. Booth #379 (Rama): foto pilihan juga ditahan di R2 Booth & tetap tampil di galeri klien setelah purge. Ops memanggil `POST /api/ops/events/{kode}/keep` dengan daftar LENGKAP arsip acara (`tahanDiBooth`) tiap kali arsip berubah, dan cron arsip-foto mengulanginya untuk acara ≤14 hari sebelum purge. Batas arsip turun 20 → 15 per acara (= batas Booth & kebijakan privasi Booth). Salinan R2 Ops `stok-foto/` tetap jalan.

## DR-100: Bayar fee crew sekalian lintas tanggal (Rama 12 Des 2026)

**Pemutus:** Rama ("gas, bikin bisa lintas tanggal") — melanjutkan DR-071/DR-072 yang dulu terkunci di hari yang sama.

**Keputusan.**
- Daftar "Bayar sekalian" / "Transfer sekalian" di kartu fee crew kini memuat fee crew yang sama di event lain yang belum
  dibayar dari tanggal mana pun: sejak finance cutoff sampai hari ini (atau sampai tanggal event yang dibuka kalau lebih
  maju). Event yang sudah di-settle tapi tidak bisa dibayar dari sini (pre-cutoff / di-reopen) tidak ditampilkan.
- Bawaan "Ikut" hanya untuk event di hari yang sama; event beda hari tampil dengan tanggalnya ("Rab, 10 Des") dan
  bawaannya "Tidak" — owner memilih sendiri supaya fee lama tidak ikut terbayar tanpa sengaja.
- Pembukuan tidak berubah: satu jurnal per event, biaya admin dibagi rata, bukti menempel ke semua event. Rincian untuk
  crew menyebut tanggal per event kalau beda hari.
- Server (`payCrewFeesSekalian`, `aturFeeGabungan`) tidak lagi menolak beda tanggal; tetap satu crew + cek semua event dulu.

## DR-101: Hemat kuota Vercel — prefetch saat ada niat, proxy tidak di /api (audit 12 Des 2026)

**Pemutus:** Rama ("audit mendalam, efektifkan dan perbaiki serta tingkatkan").

**Temuan (data asli).** tetra-ops = 97% pemanggilan fungsi di team Vercel (±8.400/hari, 26% kuota Hobby). Ukur lokal
(`next start` + headless): satu kali buka halaman owner = 58–66 request prefetch (sidebar ±50 link + baris acara + kartu),
tiap request ×2 di Vercel karena proxy tercatat sebagai fungsi tersendiri (`serverless-middleware` di log). Hermes
mengirim ping MCP tiap 180 dtk dari tiap profil (±1.200/hari, ×2 dengan proxy). Banner bot memanggil server action
`reportBotHealth` di setiap halaman walau bot sehat.

**Keputusan.**
- Semua `<Link>` memakai `@/components/ui/intent-link` (prefetch saat hover/sentuh/fokus, pola resmi Next
  "Hover-triggered prefetch"). Hasil ukur: buka Dashboard/Operations 66/58 → 1 request; hover memicu prefetch, klik/tap
  tetap pindah halaman. Link baru WAJIB impor dari intent-link, bukan `next/link`.
- `src/proxy.ts` matcher melewatkan `/api/` — route API sudah cek izin sendiri dan bisa menyegarkan cookie sendiri.
- `BotDownBanner` hanya melapor saat bot mati atau untuk membersihkan `alert_notified_at` lama (layout membaca kolomnya).
- `/api/mcp` mencari owner pelaku hanya untuk `tools/call` (ping & tools/list tanpa query DB).
- Belum dikerjakan (di luar repo ini, butuh izin): `keepalive_interval` Hermes untuk MCP tetra-ops bisa dinaikkan karena
  server MCP stateless; job Hermes ke booth.tetraphoto.com tiap 1–2 menit memakai akun Vercel lain.
- Lanjutan audit Supabase & R2 (12 Des 2026): DB 45 MB/500 MB, semua tabel public ber-RLS, R2 0,75 GB/10 GB.
  `BotDownBanner` hanya membaca bot_status saat tab terlihat. `/api/berkas` cek izin lalu 302 ke URL R2 bertanda tangan
  (1 jam, cache browser 50 menit) — isi file tidak lagi dialirkan lewat fungsi Vercel. `compressImage` selalu mengubah
  HEIC ke JPEG (8 foto HEIC lolos karena jalan pintas ukuran; HEIC tidak tampil di Chrome). Usulan di luar repo: bot WA
  memuat ulang setelan/aturan/kontak tiap 60 dtk (±0,7 GB egress/bulan) — cukup tiap 5 menit atau cek versi dulu.

## DR-102: Rekap sebelum settle tersimpan otomatis (Rama 12 Des 2026)

**Konteks.** Rama mengisi rekap bertahap (mis. fee crew dulu, sisanya nanti). Dulu angka baru masuk DB setelah tombol
"Simpan fee crew" / "Simpan split" / "Simpan komisi sales"; lupa menekan = ketikan hilang tanpa peringatan.
Rama: "pengennya sih otomatis tersimpan dan bisa dilanjut nanti".

**Keputusan.**
- Hook `useAutoSave` + `AutoSaveStatus` (`src/components/rekap/use-auto-save.tsx`): simpan ke DB 1,2 dtk setelah isi
  berhenti berubah, dipicu sidik isi form (bukan penanda "dirty"), status satu baris menggantikan tombol Simpan
  ("Menyimpan…" / "Tersimpan otomatis 18.35" / "Belum tersimpan: …" + Coba lagi). Gagal tidak diulang terus-menerus;
  ada perubahan belum tersimpan → peringatan browser saat menutup halaman.
- Dipakai di kartu Fee crew (fee, bonus, reimburse, catatan, bukti, admin, rencana bayar saat settle, transfer
  sekalian), Split add-on, dan Komisi sales (selama belum dibayar/diantre). Semua aksi simpan aman diulang.
- Isi yang belum sah tidak disimpan dan alasannya tampil: saldo rekening rencana bayar kurang, paid + bonus ≠ total,
  komisi tanpa sales penerima. Membuka kartu saja tidak memicu simpan.
- Tombol aksi (Bayar, Konfirmasi settle, catat pengeluaran tambahan) tetap manual.
- Diuji `next start` + headless (desktop & HP) pakai dummy PRJ-20271230-TEST/PRJ-20271228-TEST: fee & catatan tersimpan
  lalu muncul lagi setelah muat ulang; rencana bayar nyala/mati membuat/menghapus antrean; transfer sekalian lintas
  event tergabung lalu lepas lagi di sesi yang sama; komisi tanpa sales tidak disimpan. Dummy dibersihkan.

## DR-103: Rekap gabungan — crew 2+ acara sehari mengisi rekap sekali (Rama 12 Des 2026)

**Pemutus:** Rama ("pengen bisa ngerecap langsung satu kali saja untuk 2 event… uang jalannya digabung, sewa mobilnya
juga… crew nginputnya ga satu persatu, gua juga biar ga bingung"; "gas, bagi rata"). Kasus: Kuku & Fikri pegang Febi dan
Rifki 09.00 + Primera Wedding 19.00 di hari yang sama.

**Keputusan.**
- Halaman crew `/crew/rekap-hari/<tanggal>`: ① yang beda tiap acara (cetak, bahan, add-on, tambah jam, bukti — form
  produksi per acara, kartu lipat dengan tanda Lengkap/Belum); ② perjalanan & uang jalan hari itu diisi SEKALI. Satu
  tombol "Kirim rekap N acara". Pintu masuk: daftar "Perlu submit rekap" (acara di tanggal sama jadi satu baris) dan
  kartu "Rekap sekaligus" di rekap satu acara.
- Data tetap satu `crew_rekap` per acara (settle, stok, buku, bagi hasil tidak berubah). Kolom baru `gabung_group`
  (tanda grup) + `gabung_input` (isian harian asli, supaya form dibuka ulang persis seperti yang diketik).
- Pembagian (`bagiUangHari`, src/lib/rekap/gabung.ts, 9 tes): biaya dibagi rata urut jam mulai, sisa pembulatan ke
  acara pertama (sama dengan DR-069). Pill "Untuk: Semua acara ▾" di tiap biaya → bisa ditandai hanya untuk satu acara.
  Uang jalan mengikuti biaya: tiap acara kebagian sebesar biaya yang dibayar dari uang jalan di acara itu + sisa dibagi
  rata (tidak ada acara "kurang" sementara acara lain "sisa"). Uang jalan yang sudah dicatat owner manual di satu acara
  tetap di acara itu (laporan dicocokkan per acara — kalau dipindah, buku dobel).
- Server `submitRekapGabung` cek semua acara dulu (tanggal sama, crew bertugas, belum disetujui, isian lengkap) lalu
  menyimpan tiap acara lewat jalur rekap biasa (`simpanRekap`). Sewa mobil → otomatis satu grup mobil (DR-069).
  Owner dikabari SATU pesan Telegram untuk semua acara; lonceng tetap per acara.
- Sudah ada rekap per acara → digabung otomatis (angka dijumlah, baris disambung) — crew tidak mengisi ulang.
- Owner: kartu "Rekap gabungan · N acara" di halaman rekap (total biaya jalan sehari, bagian tiap acara, status) +
  tombol "Setujui N rekap sekaligus" (`reviewRekapGabung` → `reviewRekap` per acara). Settle tetap per acara.

**Diuji** `next start` + Chrome headless (HP 390 px & desktop 1230 px) dengan dummy PRJ-20271230-TEST/PRJ-20271228-TEST
dipindah ke tanggal sama: rekap lama (bensin 100rb + uang jalan 300rb dari Rama / tol 50rb) tergabung; parkir 30rb
ditandai acara kedua → tersimpan bensin 50/50rb, tol 25/25rb, parkir 0/30rb, uang jalan 135/165rb (buku uang jalan total
300rb, tidak dobel), grup mobil terbentuk; kirim ulang tidak menambah catatan uang jalan. Jurnal uji dibalik (1-320 &
1-110 nol bersih), dummy disembunyikan lagi. Tombol "Setujui sekaligus" hanya dicek tampilannya (mengeklik = memotong
stok sungguhan).

## DR-104: Info klien & acara boleh ditandai Menyusul → bahan pertanyaan ke EO/WO (Rama 14 Des 2026)

**Masalah.** Event lewat EO/WO sering dibooking sebelum EO menyebut siapa kliennya, nama acaranya, kontak klien, atau
Instagram-nya. Form hanya bisa dikosongkan ("Klien belum diisi"), dan kosong tidak masuk daftar data menyusul, jadi
tidak ada yang mengingatkan untuk menanyakannya.

**Keputusan.**
- Tombol "Menyusul" (pola sama dengan Venue/Jam/PIC) di 4 isian bagian Klien & acara: Klien, Nama acara, Instagram
  klien, Kontak klien (nama + WA satu tombol). Klik = kosongkan + kunci kolomnya; catatan di bawah bagian menyebut apa
  saja yang menyusul.
- Disimpan eksplisit di `events.info_menyusul text[]` (migrasi 20261214, aditif). Kunci & label di
  `INFO_MENYUSUL` (src/lib/events/tbc.ts). Kolom kosong TANPA tanda tetap tidak dianggap menyusul (EO memang kadang
  tidak pernah menyebut kliennya — keputusan sadar owner, bukan alarm otomatis).
- Tanda gugur sendiri begitu kolomnya terisi — dicek saat dibaca (`infoMenyusulAktif`), karena bot WA (DR-074) bisa
  mengisi klien/nama acara/IG belakangan tanpa menyentuh tandanya. Saat simpan form, tanda yang kolomnya terisi dibuang.
- Masuk `listMissingFields` paling akhir (tidak menghambat lapangan) → banner halaman event ("Konfirmasi ke EO/WO" untuk
  event lewat EO), chip daftar event, tombol "Minta data" (draf Hermes, penerima WO/EO lebih dulu), `kurang` di
  /api/bot/klien, push H-7/H-3, ringkasan pagi Telegram. TIDAK ke tampilan crew (crew tidak butuh nama klien/IG).

**Diuji** `next build` dari commit + `next start` + Chrome headless (1230 px & 390 px) dengan dummy PRJ-20271230-TEST
(sementara dijadikan event EO): tandai Klien + Kontak klien → Simpan → `info_menyusul = {klien,kontak_klien}`, dibuka
ulang tombol tetap nyala, tak ada elemen keluar layar di HP; halaman event: banner "4 hal masih menyusul … nama klien
(pemilik acara) · kontak klien (nama & WA). Konfirmasi ke EO/WO"; `client_org` diisi langsung di DB (meniru bot) →
banner turun jadi 3 hal. Dummy dikembalikan & disembunyikan. Tombol "Minta data" tidak tampil di dummy (tanpa nomor WA
asli) — jalurnya memakai daftar yang sama, tidak diklik.

**Revisi 14 Des (Rama, sesi HERMES).** "Kalau dari EO atau WO kita tidak boleh meminta atau langsung mengkontak klien itu
gak etis … kita cukup tau nama kliennya aja." Sempat dicoba menyembunyikan Klien dari penerima "Minta data" di event
`channel = vendor` (e1f3b4f6), lalu DIKEMBALIKAN setelah Rama menjelaskan: "kalau memang ada kontaknya gapapa" dan "kadang
ada juga yang kliennya juga kontak kita langsung meskipun dia pake wo". Klien tetap muncul (setelah WO/EO) hanya kalau
nomornya tercatat. Untuk event EO/WO, skill Hermes hanya
menanyakan nama klien (+ nama acara) ke EO; "kontak klien" dan "Instagram klien" tidak ditanyakan walau ditandai
Menyusul. Pesan galeri (gallery-thanks-run) dan notif draf desain (design-admin) ke `klien_wa` event EO TETAP jalan —
Rama: "kalau memang ada kontaknya gapapa". Yang dilarang hanya MEMINTA kontak klien ke EO/WO.

## DR-105: Flashdisk jadi add-on, kenang-kenangan keychain + photo magnet gratis (Rama 14 Des 2026)

**Keputusan Rama.** Mulai **booking baru 14 Des 2026** flashdisk tidak lagi termasuk paket → add-on
**Flashdisk + Box Custom Rp150.000** (modal flashdisk Rp65.517 + box Rp10.000 ≈ Rp75.500, `addons.hpp` 75.500).
Penggantinya kenang-kenangan gratis: **keychain foto & photo magnet, jumlah diisi per event, bawaan 2 + 2**
(modal ±Rp3.000 + Rp5.500 per pcs). **Pouch tetap gratis untuk semua event.** 13 event 2027 yang sudah dibooking
dengan flashdisk tetap dapat flashdisk (janji di quotation).

**Cara kerja.**
- `events.include_flashdisk_pouch` artinya "event ini dapat flashdisk": booking lama, ATAU add-on flashdisk dipilih
  (server `snapshotAddons` menyalakannya saat simpan; menghapus add-on mematikannya). Rekap crew (flashdisk_used =
  flashdisk + box + pouch, else pouch_used = 1), stok, HPP, chip daftar event tetap membaca kolom ini tanpa diubah.
- `bookingDefaultsFromEvent` tidak membawa tanda itu kalau flashdisk-nya dari add-on → jalur revisi (agent, bot,
  tagihan tambahan) tidak mengunci flashdisk menyala.
- `events.souvenir_keychain_qty` / `souvenir_magnet_qty` (migrasi 20261214b): NULL = booking lama, default kolom 2
  untuk insert baru (form, portal). Add-on flashdisk sengaja tanpa `inventory_item_id` (stok lewat rekap, cegah potong dobel).
- Form: bagian "Backdrop & untuk klien" → "Untuk klien setelah acara": Pouch (selalu), stepper Keychain & Photo
  magnet, saklar add-on flashdisk (sama dengan centang di bagian Add-on), saklar "booking lama" hanya muncul di event lama.
- Rekap: kenang-kenangan dihitung sebagai bonus → keychain/magnet terisi otomatis.
- Satu daftar `barangUntukKlien` (src/lib/events/souvenir.ts) di jadwal crew, detail event, ringkasan event, kartu
  rekap, pesan WA, briefing crew H-1, pengingat pagi hari H, dan cek persiapan owner H-1.
- Quotation bawaan Photobooth Classic: "Flashdisk kayu berisi seluruh file foto" → "Kenang-kenangan untuk klien:
  keychain foto dan photo magnet". Dokumen yang sudah dibuat tidak berubah (isinya tersimpan).

**Belum (di luar repo ini):** pricelist website & pengetahuan bot WA/Hermes masih menyebut flashdisk termasuk.
**Bot (sesi HERMES, 14 Des):** `/api/bot/klien` menambah `untuk_klien` = `barangUntukKlien` per acara (06_API_SPEC §21),
supaya bot menjawab "flashdisk sudah termasuk" hanya untuk acara yang memang dapat flashdisk (13 event 2027 + add-on);
calon klien & booking baru dijawab add-on Rp150.000 + kenang-kenangan. PDF pricelist lengkap TIDAK diperbarui (Rama).

**Diuji** `next build` dari commit + `next start` + Chrome headless (1230 px & 390 px), dummy PRJ-20271230-TEST:
booking baru → 2/2, flashdisk mati, tanpa saklar booking lama, tanpa elemen keluar layar; event lama → saklar
booking lama nyala, 0/0 → matikan, +2/+2, nyalakan add-on → tersimpan flag true, 2/2, add-on Rp150.000, total
3.650.000 → 3.800.000; detail/ringkasan/rekap "Flashdisk + box + pouch · 2 keychain foto · 2 photo magnet", rekap
terisi keychain 2/magnet 2/flashdisk 1/pouch 0; dibuka ulang saklar booking lama hilang; add-on dimatikan → flag
false, total kembali 3.650.000, rekap pouch 1/flashdisk 0. Dummy dikembalikan & disembunyikan.

## DR-106: Pantau SEO harian bertindak sendiri — kirim ulang sitemap otomatis + pantau indeks Bing (Rama 14 Des 2026)

**Masalah.** Cron `/api/cron/seo` (06.45 WIB) sudah mendeteksi 35 artikel tetraphoto.com "URL tidak dikenali oleh
Google" sejak 12 Des, tapi hanya tampil di dashboard: Google terakhir membaca sitemap 9 Des (32 URL), padahal
sitemap sudah 69 URL. Bing (sumber ChatGPT Search & Copilot) tidak dipantau sama sekali — ternyata baru 29 halaman.

**Keputusan (Rama minta "jadwalkan cek otomatis").** Kembangkan cron yang sudah ada, bukan routine baru:
- Ada halaman sitemap yang belum pernah dikunjungi Google (inspeksi tanpa `lastCrawlTime`) → cron mengirim ulang
  sitemap ke Search Console (PUT sitemaps, aman diulang). Baris teknis "Kirim ulang sitemap" ditulis tiap hari.
  Scope token GSC jadi `webmasters` penuh (service account tetra-seo = pengguna penuh properti).
- Baris teknis "Bing (ChatGPT & Copilot)": `GetCrawlStats` Bing Webmaster → halaman di indeks Bing vs jumlah
  halaman sitemap; ok bila ≥80%. Env `BING_WEBMASTER_KEY` (sama dengan website) dipasang ke Vercel lewat API.
- Tidak mengirim ulang URL ke Bing/IndexNow tiap hari: website sudah mengabari IndexNow saat artikel terbit, dan
  kiriman berulang untuk URL yang tidak berubah tidak dianjurkan Bing.

## DR-107: Sewa mobil bisa "Dibayar oleh" rekening Tetra langsung (Rama 15 Des 2026)

**Masalah.** Pilihan "Dibayar oleh" di Transport & sewa mobil cuma nama owner (+ saldo titipan). Kosong = rekap
mencatat `owner` (belum jelas siapa) → settle tidak membukukan sewa sama sekali (hanya info `owner_paid_total`),
jadi sewa yang dibayar dari BCA Tetra hilang dari buku kecuali dicatat manual.

**Keputusan.** Tambah chip per rekening bank aktif (`bank_accounts.account_kind='bank'`, kini "Rekening Bank BCA").
Nilainya `acct:<bank_accounts.id>` di `events.transport_paid_by` + `crew_rekap.expense_paid_by.transport` — jalur
yang sama dengan kartu e-toll: `paid_from_account_coa` → settle mengkredit 1-110 + penjaga saldo rekening, tanpa
hutang ke owner/crew. Kas tunai & kartu e-toll sengaja tidak ditawarkan. Teks saat kosong kini menyebut "belum
dipilih — tidak tercatat di buku". Label rekap crew/owner: "Rekening Bank BCA" (bukan "Kartu …").

**Diuji** `tsc` + `next build` + `next start` + Chrome headless 1230 px & 390 px di rekap PRJ-20261212-1533: chip
muncul, terpilih → teks "Dibayar langsung dari rekening Bank BCA…"; tidak disimpan (data event asli).
`paid_from_account_coa('acct:<BCA>')` = 1-110. Simpan ke DB belum diuji di event nyata.

## DR-108: Kartu "Yang perlu ditransfer" di rekap owner (Rama 15 Des 2026)

**Masalah.** Uang yang harus ditransfer satu acara tersebar di beberapa kartu (Fee crew, Komisi rekanan, Komisi
sales, transport) — owner bingung dan lambat. Rama: "rekapan siapa aja dan berapa aja gua harus transfer… card yang
simple, rapih dan straight forward".

**Keputusan.** Satu kartu di bawah kartu judul rekap (`#transfer`): total belum dibayar + satu baris per penerima
(nama panggilan, untuk apa, nominal, Sudah/Belum; belum di atas). Ketuk nominal = salin angka; nomor rekening
(`users.bank_account`, baru 1 dari 15 crew terisi) ketuk = salin digitnya. Isi: fee crew (rumus `transferFeeCrew` di
`uang-jalan.ts` — kini dipakai juga kartu Fee crew, satu sumber), komisi vendor/relasi & sales (state kartu
Komisi), sewa mobil yang dibayar dari rekening Tetra (DR-107; total semua acara grup, Sudah = acara ini settle).
Kartu ini hanya rangkuman — bayarnya tetap lewat kartu masing-masing. Tidak termasuk: hutang ke owner (talangan
owner:<id>, dilunasi lewat Hutang-piutang owner) dan "Pemasukan / pengeluaran lain".

**Diuji** `tsc`, test `transfer-list` (3) + `uang-jalan` (14), `next build`, `next start` + Chrome headless 1230 px &
390 px di Febi dan Rifki / Filbert & Yuli / Shella (sudah settle): angka Kuku Rp149.250 = "Transfer ke Kuku" di kartu
Fee crew, salin nominal → `149250`, tanpa elemen keluar layar.

**Revisi DR-108 (Rama 15 Des: "semua orang yang perlu gua transfer dan nominalnya pokoknya dicantumkan").** Kartu kini
juga memuat (1) **hutang ke owner** dari acara ini yang belum lunas — sisa per item dari `loadTalanganOwner` (data
kartu Hutang-piutang owner, pelunasan menutup item paling lama dulu; owner bersaldo minus tidak ditampilkan), dengan
nama talangannya ("Uang jalan Kuku", "Gojek backdrop"); (2) **pengeluaran lain** yang antre dibayar dari kas/bank
Tetra saat settle (bukan uang jalan, kartu e-toll, atau talangan owner). Diuji: Febi dan Rifki → Adit Rp63.000 +
Fahmi Rp117.250 (= uang jalan dari uang pribadi Fahmi di DB); National Sales Conference → Adit Rp400.000 (uang
jalan 200rb + top up gopay 200rb). Baris pengeluaran lain baru diuji lewat unit test (belum ada antrean nyata).

## DR-109: "Untuk apa" wajib di Pemasukan / pengeluaran lain (Rama 15 Des 2026)

**Masalah.** National Sales Conference: Adit mencatat "top up gopay kukuh" Rp200.000 (talangan owner, transport
online) di kartu Pemasukan/pengeluaran lain, padahal top up itu sudah dilaporkan Kuku sebagai uang jalan (bukti
screenshot GoPay Top Up Rp200.000 via BCA VA yang sama) → hutang ke Adit & biaya transport tercatat dua kali.

**Keputusan.** Kolom keterangan jadi **"Untuk apa"** dan wajib (min. 5 huruf) di form dan di server
(`queueEventExpense` zod); di bawahnya pengingat "Uang jalan / top up GoPay ke crew dicatat di kartu Uang jalan
crew, bukan di sini". "Catat semua" biaya rekap tidak terpengaruh (keterangan terisi otomatis). Diuji Chrome headless
390 px: kosong / 3 huruf → tombol Catat transaksi mati; "Gojek kirim backdrop" → aktif (tidak disimpan).

## DR-110: Transport online wajib 2 bukti — berangkat & pulang (Rama 15 Des 2026)

**Masalah.** Rama mengira nota gocar National Sales Conference cuma satu (Rp52.500 dari Rp106.500): kartu Kesiapan
settle hanya menautkan `expense_nota_urls.transport` ("Nota"), padahal Kuku sudah mengunggah bukti berangkat
(Rp54.000) & pulang (Rp52.500) di `transport_proof_*_url`. Form crew punya 3 slot (Nota + Berangkat + Pulang) →
struk pulang diunggah 2x.

**Keputusan.** Form crew, transport online: slot "Nota" di kolom total dihapus; Bukti Berangkat & Bukti Pulang
**wajib** — tombol kirim terkunci ("Upload bukti transport") sampai keduanya ada (crew, bukan rekap gabungan).
Kesiapan settle menampilkan link **Berangkat** / **Pulang**; yang kosong ditandai "tanpa nota berangkat/pulang" dan
dihitung kurang nota. Diuji: NSC → Transport · Berangkat · Pulang. Kunci kirim di sisi crew belum diuji di browser
(tak ada rekap crew terbuka yang aman untuk dicoba); halaman rekap gabungan (/crew/rekap-hari) belum ikut.
**Revisi (Rama 15 Des, "ya wajib kan").** Rekap gabungan (/crew/rekap-hari) ikut: kunci "Upload bukti transport"
berlaku di form uang gabungan (semua form crew kecuali bagian produksi), dicek sebelum blok per-acara.
**Revisi (Rama 15 Des, DR-109 diperluas).** Form **Catat uang jalan** (kartu Uang jalan crew, owner memberi) juga wajib
"Untuk apa" min. 5 huruf: tombol Simpan mati + dicek di aksi `beriUangJalan`. Disimpan di kolom lama `uang_jalan.note`
(tanpa migrasi), ikut ke keterangan jurnal, tampil di daftar catatan. Catatan otomatis dari laporan crew & "Terima sisa"
tidak diwajibkan. Diuji headless 1230/390 px: kosong → mati, diisi → aktif (tidak disimpan), tanpa overflow.

## DR-111: Rekap gabungan — sisa uang jalan satu tempat (Rama 15 Des 2026)
**Masalah.** "Uang jalannya belum menyatu": Kuku pegang Febi dan Rifki + Primera Wedding (12 Des), uang jalan Fahmi
Rp200.000, terpakai Rp198.500. `bagiUangHari` membagi rata sisa Rp1.500 → Rp750 di tiap acara, jadi tiap halaman rekap
punya "Sisa uang jalan Rp750" + pilihan Potong/Bonus sendiri (Febi jadi bonus, Primera dipotong — tidak konsisten).
**Keputusan.** Uang jalan tetap mengikuti biaya per acara, tapi **sisanya utuh ke acara pertama** (jam mulai paling awal);
acara lain "Uang jalan habis terpakai". Satu sisa, satu keputusan. Data 12 Des dirapikan lewat jalur sinkron yang sama
(`syncUangJalanDariLaporan`, jurnal lama dibalik): Febi 117.250→118.000, Primera 82.750→82.000 (total Fahmi tetap 200rb);
bonus Rp750 Kuku di Febi dinolkan → sisa Rp1.500 bawaan "Potong dari fee" (transfer Kuku 148.500 + 150.000).
Ikut dibetulkan di kartu "Yang perlu ditransfer": label "sudah dipotong sisa uang jalan" hanya kalau sisa benar dipotong;
nama acara yang mengandung "—" dibuang utuh dari keterangan hutang owner.
**DR-108 revisi 2 (Rama 15 Des, "padahal udah sekalian bayar").** Kartu "Yang perlu ditransfer" sekarang tahu transfer
gabungan: fee crew yang `fee_gabungan`-nya sudah dibayar di acara lain tampil **Sudah** ("Sudah ditransfer sekalian di
<acara> · tercatat saat settle"), dan sewa mobil bareng (DR-069) tampil **Sudah** kalau acara lain di grup mobilnya sudah
di-settle (kartu acara itu sudah menulis total semua acara). Sebelumnya Primera Wedding menampilkan Kuku 200rb, Fikri
150rb, dan sewa 250rb sebagai "Belum" padahal sudah ditransfer bersama Febi dan Rifki → risiko transfer dobel.
**DR-108 revisi 3 (Rama 15 Des).** (a) Hutang ke owner acara ini yang sudah dilunasi di halaman Hutang tetap tampil
**Sudah** (dulu barisnya hilang): `loadTalanganOwner(db, { semua: true })` + field `hutang` (semua item, termasuk
lunas); kartu Hutang-piutang tetap memakai filter `talanganAktif`. (b) "ini masih bisa di edit harusnya ke lock" — fee
crew yang sudah ikut Transfer sekalian dan dibayar di acara lain (`feeSudahSekalian`, satu sumber untuk kartu transfer,
form Fee crew, dan `saveCrewFees`) **dikunci**: field fee/bonus/reimburse/catatan/bukti/admin baca-saja + keterangan
"Sudah ditransfer sekalian di <acara>"; server menolak perubahan angka. Batal bayar di acara itu → kunci lepas sendiri.

## DR-112: Form event baru tidak kehilangan isian + pesan "aplikasi baru diperbarui" (Rama 15 Des 2026)
**Masalah.** "Ini error mulu pas gua simpan draft" di /operations/new?fromInvoice=… — log Vercel: `Failed to find Server
Action … from an older or newer deployment` (409). Tab dibuka 13:51 WIB, deploy selesai 13:52 → tombol Simpan menunjuk
kode versi lama. "Coba lagi" (reset) tidak menolong karena kodenya tetap versi lama; isian hilang, harus input ulang.
**Keputusan.** (1) Error boundary owner & crew mengenali kasus ini (`unstable_isUnrecognizedActionError`): judul
"Aplikasi baru saja diperbarui", tombol **Muat ulang** = `window.location.reload()`. (2) Form event baru menyimpan isian
ke browser tiap ada perubahan + tepat sebelum kirim (`BookingFormDraft`, kunci `booking-baru:<sumber>`, penyimpanan sama
dengan draf rekap crew); dibuka lagi → "Isian terakhir dipulihkan · Mulai dari awal"; terhapus setelah berhasil simpan.
Halaman edit event tidak ikut (draf lama bisa menimpa data yang lebih baru). Diuji headless: isi → reload → pulih;
simulasi respons `x-nextjs-action-not-found` → layar baru → Muat ulang → isian tetap ada.

## DR-108 revisi 4: Transfer sekalian menghitung talangan crew di acara lain (Rama 15 Des 2026)

Keluhan: di rekap Filbert & Yuli, baris Sultan & Naadiyah di "Transfer sekalian" Mou hanya Rp150.000 —
transport online Rp67.000 yang dia talangi di Sultan tidak ikut, jadi owner harus buka dua rekap.
Penyebab: pratinjau event yang belum di-settle memakai `reimbursement_amount` (masih 0 — baru diisi
`syncCrewReimbursement` saat settle). Perbaikan: rumus settle dipisah jadi `rencanaReimbursement`
(reimbursement.ts) dan dipakai juga oleh `pratinjauBayarFee` → baris itu kini Rp217.000 dengan
"Reimburse Rp67.000". Pemegang uang jalan tetap lewat potongan sisa uang jalan (talangannya sudah
mengurangi sisa), jadi tidak dihitung dua kali. Pembayaran saat settle tidak berubah (selalu dihitung ulang).

## DR-108 revisi 5: Transfer sekalian satu langkah (Rama 15 Des 2026)

Keluhan: kotak "Transfer sekalian" sudah dinyalakan tapi total tetap Rp452.500 — tombol baris acara lain
bertulisan "Tidak" terbaca sebagai status, bukan tombol; kartu "Yang perlu ditransfer" juga hanya
menampilkan fee acara ini. Perbaikan: (1) menyalakan sakelar langsung mengikutkan semua acara di daftar
(bisa dikeluarkan satu-satu); tombol baris jadi "✓ Ikut" / "+ Ikutkan". (2) kartu "Yang perlu ditransfer"
menjumlah acara lain di grup fee_gabungan yang sama ("sekalian Sultan & Naadiyah Rp217.000") — satu
transfer, satu angka.

## DR-108 revisi 6: Fee terkunci tidak memblokir simpanan crew lain (Rama 15 Des 2026)

Kasus Sultan & Naadiyah: Mou sudah ditransfer sekalian di Filbert & Yuli. Form mengisi otomatis
reimbursement Mou dari rekap (67.000 vs tersimpan 0) → saveCrewFees menolak SELURUH simpanan, jadi
bukti transfer Marsha ikut "Belum tersimpan". Kini baris terkunci memakai fee/bonus/admin yang tersimpan
(reimbursement boleh ikut — settle tetap menyamakannya dengan rekap), crew lain tersimpan normal. Teks
rencana bayar memisahkan transfer baru dari yang "sudah ditransfer sekalian … tidak ditransfer lagi".

## DR-113: Sakelar e-meterai di dokumen (Rama 18 Des 2026)

Kasus invoice PT Ruang Raya (Rp6.153.846): portal e-meterai Skill Academy menolak PDF (react-pdf menulis
versi 1.3, portal minta ≥1.7) dan kotak e-meterai (±60pt) tidak muat di kolom tanda tangan (77pt, teks
ketentuan mepet). Keputusan:
1. Semua PDF dokumen ditulis versi 1.7 (`pdfVersion` di `<Document>`).
2. `documents.meterai_enabled` (migrasi 20261218, default mati). Nyala → teks Ketentuan berhenti 36pt
   lebih awal + area tanda tangan +12pt → ruang kosong ±75×77pt di kiri tanda tangan. Mati = tata letak lama.
3. Sakelar "Bubuhkan e-meterai" di editor invoice/quotation (bagian Tanggal & tanda tangan, ikut tersimpan
   saat Simpan) dan di halaman kuitansi & nota lunas (langsung tersimpan). BAST tanpa sakelar (tanpa nominal).
4. Nilai di dokumen > Rp5 juta (`METERAI_THRESHOLD`) dan sakelar mati → peringatan kuning + tombol
   "Sisakan ruang meterai". Tidak menyala sendiri — owner yang memutuskan.
5. Invoice dari quotation & salinan quotation mewarisi sakelar sumbernya.
Catatan hukum: UU 10/2020 mewajibkan bea meterai untuk dokumen penerimaan uang > Rp5 juta (kuitansi);
invoice/quotation tidak wajib, tapi sering diminta klien korporat — peringatan tetap tampil sesuai permintaan Rama.

## DR-114: Cara tampil gross-up di dokumen — Ditambahkan / Dipotong klien / Termasuk harga (Rama 18 Des 2026)

PT Ruang Raya minta invoice direvisi: "subtotal 6.153.846, PPh 2,5% (153.846), sisa tagihan 6.000.000" atau
rincian dihapus sehingga hanya nilai gross-up. `documents.gross_up_view` (migrasi 20261218b):
- `tambah` (bawaan): harga dasar + baris "Gross-up PPh r%", Total = bruto.
- `potong`: harga ditulis bruto, "PPh r% (dipotong klien)" dalam kurung, Total & Sisa tagihan = netto.
- `lebur`: harga ditulis bruto tanpa rincian pajak, Total = bruto.
Harga bruto per baris = `grossedItems` (totals.ts, selisih pembulatan ke baris qty-1 terbesar; ada tes).
Hanya tampilan dokumen — tagihan event (billable_total bruto) tidak berubah. Konsekuensi `potong`: klien
mentransfer netto, sehingga di Billing tersisa PPh sebagai piutang sampai dicatat (belum ada alur
"PPh dipotong klien"; menunggu keputusan Rama).

## DR-115: Catat PPh dipotong klien (Rama 18 Des 2026)

Klien korporat (PT Ruang Raya) mentransfer tagihan dikurangi PPh 2,5% dan menyetor PPh itu ke kantor pajak
atas nama Tetra. Tanpa pencatatan, event tertinggal "kurang bayar" Rp153.846 dan untung event terhitung dari
grand total yang tidak pernah masuk kas. Keputusan (migrasi 20261218c):
1. `events.pph_dipotong` (bigint, default 0) + `pph_dipotong_date`. Diisi owner lewat tombol
   "Catat PPh dipotong" di halaman Pembayaran event (isi cepat = PPh gross-up / sisa tagihan; bisa diubah &
   dihapus). Maksimal = sisa tagihan; terkunci kalau event sudah di-settle (buka ulang settle dulu).
2. `recalculate_event_payment_status`: total_paid = pembayaran + PPh dipotong. Semua tempat yang membaca
   total_paid / remaining_balance (Billing, hero event, portal klien, bot, digest, guard overpay) ikut benar
   tanpa diubah satu per satu. PPh yang menutup sisa → Nota Lunas terbit seperti pelunasan biasa.
3. Bukan baris `payments` dan tanpa jurnal: kas memang tidak bertambah, 4-100 tetap = uang yang masuk.
4. Settle (`settle_event_impl`) + preview (`profit-preview.ts`) + laporan untung bulanan (event belum settle):
   pendapatan event = grand_total − PPh dipotong (kontra-pendapatan) — untung & bagi hasil dari uang nyata.
5. PDF invoice/nota lunas: baris riwayat "PPh dipotong klien · tanggal"; tampilan gross-up `potong` sudah
   mengurangkan PPh di Total, jadi baris itu disembunyikan dan "Sudah dibayar" = uang masuk saja. Kuitansi:
   sisa setelah pembayaran ikut dikurangi PPh yang tercatat s/d tanggal pembayaran.
Belum: bukti potong (nomor/berkas) tidak disimpan — tambah kalau dibutuhkan untuk lapor pajak.


## DR-116: Pricelist 2027 — extend hari H Rp600rb, Photomagnet Rp750rb (Rama 23 Des 2026)

Pengecekan PDF "PRICELIST 2027" (Canva) terhadap katalog. Keputusan Rama:
1. **Extend di hari H** Photobooth Classic & Videobooth 360: Rp500rb → **Rp600rb/jam** (add-on "Tambahan Durasi 1 Jam").
   Sama dengan Mingle (DR-078). Combo 3+ crew tetap Rp750rb (DR-041).
2. **Jam tambahan yang dibooking dari awal tetap +Rp500rb/jam** (pricelist: "Lebih dari 4 jam: +Rp500.000/jam (booking
   di awal)"). Karena itu `extraHourPrice` (quotation bot/Deal, mis. 7 jam = 6 jam + 1 jam) tidak lagi membaca add-on
   extend untuk booth 2 crew, 360 & Mingle → tetap Rp500rb. Sebelumnya Mingle ikut add-on Rp600rb (7 jam Mingle
   terhitung Rp100rb lebih mahal dari pricelist). Combo masih membaca add-on 3+ crew.
3. **Photomagnet 50 cetak**: Rp650rb → **Rp750rb** (Rp15rb/pcs; HPP 367.500 → untung kotor ±51%). Photomagnet 100 cetak
   tetap Rp1,2jt (belum diputuskan).
4. Photostage Only 3 jam = Rp2jt (katalog sudah benar; PDF yang salah, dibetulkan Rama di Canva). Voucher Rp35rb/100 pcs.
5. Catatan syarat quotation baru: "Extend di hari H Rp 600.000/jam (Classic, 360 & Mingle); paket combo Rp 750.000/jam".
   Event, quotation & invoice yang sudah ada **tidak berubah** — harga add-on tersimpan per baris (`event_addons.unit_price`,
   form edit mempertahankan harga lama).
Belum: skill bot WA (Hermes faq-tetra/cara-balas-wa) & artikel website masih menulis extend hari H Rp500rb dan Photomagnet
Rp650rb — disinkronkan di sesi masing-masing.
