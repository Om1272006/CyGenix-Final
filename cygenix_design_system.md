---
name: "CyGenix Editorial Enterprise"
description: "Warm, editorial, high-craft SaaS design system for CyGenix — a two-sided business problem-solving and verified earning platform."
---

## Overview

CyGenix connects businesses facing operational challenges with contributors who earn by solving them and automatically build verified work history—without needing a pre-existing portfolio. The interface reflects an established, trustworthy, editorial technology brand: calm warm-ivory canvases, deep espresso typography, antique bronze accents, generous whitespace, crisp 1px beige borders, and restrained motion.

**Style:** Editorial Minimalism & Structured Enterprise SaaS.
**Audience:** Indian SME & enterprise business owners, independent contributors/specialists, and platform administrators.
**Strict Exclusions:** No blue-purple SaaS gradients, no neon hues, no glassmorphism or backdrop blurs, no decorative illustrations, no overcrowded metric walls.

## Colors

The CyGenix palette is anchored in Warm Ivory (`#F5F0E7`) and Soft Beige (`#E9DFD0`) surfaces, Deep Espresso Brown (`#38251B`) and Muted Brown (`#786657`) typography, and Antique Bronze (`#A77B50`) accents.

- **Surfaces:** `warm-ivory` (`#F5F0E7`) is the primary page canvas. `soft-beige` (`#E9DFD0`) grounds navigation sidebars, subtle inset panels, and secondary bands. `card-surface` (`#FCFAF6`) elevates cards, modals, and data tables cleanly.
- **Brand & Accents:** `antique-bronze` (`#A77B50`) and `soft-champagne` (`#D8C3A5`) carry brand warmth for active highlights, progress bars, and editorial accents. Interactive primary buttons use `primary` (`#7D562F`, a deepened bronze from the `#A77B50` tonal spread) paired with `on-primary` (`#FFFFFF`) to guarantee WCAG AA contrast.
- **Text & Borders:** `deep-espresso` (`#38251B`) for headings and primary data; `muted-brown` (`#786657`) for secondary labels and metadata; `border-beige` (`#D9CCBA`) for crisp 1px hairlines.
- **Semantic Status:** `muted-sage` (`#71816A`) and `muted-amber` (`#B78A4B`) represent verified/success and pending/warning states respectively, paired with accessible container tints (`success-container`, `warning-container`, `error-container`).

```yaml
colors:
  warm-ivory: "#F5F0E7"
  soft-beige: "#E9DFD0"
  card-surface: "#FCFAF6"
  deep-espresso: "#38251B"
  muted-brown: "#786657"
  antique-bronze: "#A77B50"
  soft-champagne: "#D8C3A5"
  border-beige: "#D9CCBA"
  muted-sage: "#71816A"
  muted-amber: "#B78A4B"
  primary: "#7D562F"
  on-primary: "#FFFFFF"
  primary-hover: "#623F19"
  primary-container: "#FFEEE1"
  on-primary-container: "#482905"
  secondary: "#E9DFD0"
  on-secondary: "#38251B"
  surface: "#F5F0E7"
  on-surface: "#38251B"
  surface-container-low: "#FCFAF6"
  surface-container: "#E9DFD0"
  surface-container-high: "#DFD3C1"
  on-surface-variant: "#786657"
  outline: "#786657"
  outline-variant: "#D9CCBA"
  success: "#53634D"
  on-success: "#FFFFFF"
  success-container: "#E5F6DA"
  on-success-container: "#263422"
  warning: "#7D571D"
  on-warning: "#FFFFFF"
  warning-container: "#FFEEDC"
  on-warning-container: "#452B00"
  error: "#9A4436"
  on-error: "#FFFFFF"
  error-container: "#FFEDEA"
  on-error-container: "#5D170D"
```

## Typography

CyGenix pairs **Cormorant Garamond** for editorial headings and page titles with **Inter** for all functional UI copy, buttons (`Inter SemiBold`), and financial/INR metrics (`Inter Medium` with `tabular-nums`).

```yaml
typography:
  display-lg:
    fontFamily: "Cormorant Garamond"
    fontSize: 44px
    fontWeight: 600
    lineHeight: 52px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Cormorant Garamond"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 44px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Cormorant Garamond"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: 0px
  headline-sm:
    fontFamily: "Cormorant Garamond"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-sm:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.3px
  metric-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 500
    lineHeight: 34px
    letterSpacing: -0.4px
  metric-md:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 500
    lineHeight: 26px
    letterSpacing: -0.2px
```

## Layout & Spacing

Primary target is a **1440px desktop web application** (rendered cleanly in 1280px–1440px viewports) with a persistent 256px left sidebar (`soft-beige`), a 64px top utility header, and a spacious main content area (`warm-ivory`) capped at `1160px` max-width with `32px` page padding. Authentication screens use a centered editorial split or focused card layout on `warm-ivory`. Mobile viewports (`390px`) collapse multi-column grids to single columns and move the sidebar behind a drawer toggle.

A strict **4px / 8px** spacing scale governs all internal component padding and page-level section gaps.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 32px
```

## Elevation & Depth

CyGenix uses **Tonal Layering + Thin Beige Borders** rather than heavy drop shadows or glassmorphism.
- Cards and tables sit on `card-surface` (`#FCFAF6`) with a crisp `1px solid` `border-beige` (`#D9CCBA`) and at most a whisper-soft warm shadow (`0 1px 3px rgba(56, 37, 27, 0.04)`).
- Never use `backdrop-blur`, translucent glass panels, or heavy elevation shadows.

## Shapes

Soft, refined rounded corners between `10px` and `14px` establish a calm, crafted feel without looking bubbly.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 14px
  xl: 18px
  full: 9999px
```

## Motion & Micro-interaction

Motion is restrained, tactile, and unhurried—never bouncy or decorative. Interactive hover and focus transitions complete in `150ms`; surface entrances (modals, drawers) decelerate smoothly over `220ms`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Authoritative, warm, plain-spoken, and outcome-oriented. No hype or buzzwords ("Seamlessly", "Elevate", "10x").
- **Capitalisation:** Sentence case for headings, labels, and table headers; title case only for proper nouns and portal names.
- **Currency & Locale:** All monetary values use Indian Rupees (`₹`) with Indian numbering commas (e.g., `₹1,25,000`, `₹4,500`) and `tabular-nums`. All example companies, contributors, cities, and GST/UPI references use realistic Indian business data.
- **Button Labels:** Specific verb + object (`Analyze Problem`, `Accept Instant Task`, `Withdraw to UPI`, `Request Instant Connect`).
- **Verification Honesty:** AI Verification is framed as an initial automated check with explicit confidence/review states and a clear path to Manual Review for uncertain cases.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
