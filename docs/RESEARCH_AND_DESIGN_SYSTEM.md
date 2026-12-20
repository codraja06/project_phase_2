# CivicTrack AI — Research & Design System Decisions

## 1. Benchmark Research Summary

### Civic & Municipal 311 Platforms
- **SeeClickFix (CivicPlus 311 CRM)**
  - *Queue segmentation*: Route complaints directly to departmental queues by category/geography to avoid monolithic intake noise; keep unmapped items in a central triage queue.
  - *Internal vs. public notes*: Strictly separate internal staff notes (inter-department context, safety notes) from citizen-visible updates.
  - *Duplicate triage & SLAs*: Flag duplicates before dispatch without silently deleting reports; pair category SLAs with supervisor escalation triggers.
- **FixMyStreet (SocietyWorks)**
  - *Spatial interception UX*: Trigger nearby duplicate checks automatically using GPS + category + configurable radius, allowing citizens to review similar reports or continue submitting a legitimate separate issue.
  - *Progressive intake*: Keep the reporting flow guided, map-first for location confirmation, and honest about what the system knows vs. what officers verify.

### Enterprise SaaS & Design Systems
- **Linear & Stripe & shadcn/ui**
  - *Hairline borders over heavy shadows*: Use crisp `1px` borders (`#E4E4E7`) on clean white (`#FFFFFF`) surfaces atop a quiet neutral canvas (`#FAFAF9`) instead of nested drop-shadow cards.
  - *Typography & alignment*: Clean grotesque sans-serif with tight negative tracking (`-0.3` to `-0.5`) on titles/KPIs, tabular/monospace styling on IDs (`CIV-123456`), and restrained uppercase overlines (`11px`).
  - *Single restrained accent*: CivicTrack crimson (`#B71C1C`) reserved strictly for primary CTAs, active navigation indicators, and high-priority signals — never rainbow icons or competing decorative gradients.
  - *Accessible density*: Compact rows, clear hover/selected states, visible keyboard focus rings, explicit `accessibilityLabel` on icon-only controls, and WCAG 2.2 AA contrast ratios (`#18181B` on `#FAFAF9` = 15.4:1; `#52525B` = 6.7:1).

## 2. Core CivicTrack Design System Rules

| Token | Value | Usage |
|---|---|---|
| Canvas (`background`) | `#FAFAF9` | Page floor across all 3 portals |
| Surface (`surface`) | `#FFFFFF` | Cards, panels, tables, headers, sidebar |
| Hairline (`borderLight`) | `#E4E4E7` | Structural dividers and card borders (`1px`) |
| Primary Ink (`textPrimary`) | `#18181B` | Headings, KPI values, primary data |
| Secondary Ink (`textSecondary`) | `#3F3F46` | Body text, descriptions |
| Muted Ink (`textMuted`) | `#52525B` | Metadata, timestamps, overlines |
| Brand Accent (`primary`) | `#B71C1C` | Primary CTA, active nav bar, brand mark |
| Status: Pending | `#92400E` on `#FFFBEB` | Explicit text + semantic badge |
| Status: In Progress | `#1D4ED8` on `#EFF6FF` | Explicit text + semantic badge |
| Status: Resolved | `#047857` on `#ECFDF5` | Explicit text + semantic badge |
| Error / Alert | `#991B1B` on `#FEF2F2` | Validation, overdue, destructive states |

## 3. Portal Hierarchy & Progressive Disclosure

- **Unified Header & Chrome**: Eliminate mismatched dark navy `#0F172A` mobile headers and leftover `gold` border accents inside white workspace views. All three portals share crisp white headers (`1px` `#E4E4E7` bottom hairline) and consistent sidebar/rail/bottom navigation.
- **Citizen Portal**: Emphasizes *Report an Issue*, 4 clean KPIs (*Total, Pending, In progress, Resolved*), recent reports, and guided 5-step intake (`Photo → AI Detection → Category & Description → Location → Review`). Supporting feedback image upload and full lifecycle timeline (`Submitted → Verified → Assigned → In Progress → Resolution Submitted → Resolved` + `Reopened` when applicable) live on Complaint Details.
- **Department Officer Portal**: Emphasizes department scope, *Pending / In progress / High priority / Overdue* counts, filterable queue (Status, Priority, Severity, Category, Department/Unassigned for admins, Dates, Sort), separate internal officer notes (strictly excluded from citizen APIs), before/after repair evidence with automated visual diff disclaimer, and audited bulk operations with confirmation & explicit succeeded/failed summary.
- **Administrator Portal**: Dedicated role-gated console (`AdminPortalScreen`) separated cleanly into tabs: **Overview**, **Users**, **Officers** (with inline department reassignment), **Departments**, **SLA Rules**, **Audit Logs**, **Notifications** (with safe retry), **Health**, and **Data**.

## 4. Non-Goals & Constraints
- No replacement of the existing Expo / React Native / Express / MongoDB / FastAPI stack.
- No fabricated data, accuracy claims, or silent mock fallbacks.
- All authorization boundaries enforced strictly on Express backend APIs.
