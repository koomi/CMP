# Design System: Institutional Credit Ledger (CreditManagementPlatform)
**Project ID:** `6758820917149944166`
**Screen ID:** `89e78a60e6ab47e8be6dd00575110870`

## 1. Visual Theme & Atmosphere
This design system powers a modern, institutional-grade Bank Credit Management Platform inspired by **Linear, Stripe, and Mercury Banking**. It blends **Minimalism** with **Modern Fintech SaaS** sensibilities:
- **Airy Precision:** Generous whitespace around structured data tables and cards prevents cognitive overload during long analytical sessions.
- **Hairline Structure:** Subtle `1px` borders (`#E2E8F0`) define boundaries cleanly without heavy drop shadows or visual clutter.
- **Tabular Clarity:** Financial figures, loan amounts, interest rates, and dates are rendered with `tabular-nums` to ensure vertical alignment across columns and summaries.

## 2. Color Palette & Roles
- **Electric Cobalt Blue (`#2563EB`)**: Primary calls-to-action (`+ 新建授信项目`), active navigation indicators, focus rings, and interactive links.
- **Deep Slate Ink (`#0F172A`)**: Anchors the persistent left navigation sidebar (`240px`), primary headings, and high-contrast data values.
- **Emerald Mint (`#10B981`)**: Communicates approved credit states, completed milestones, and positive risk metrics.
- **Warm Amber (`#F59E0B`)**: Pending/in-review badges and urgent alerts.
- **Alabaster Canvas (`#F8FAFC`)**: Main application background.
- **Pure Crisp White (`#FFFFFF`)**: Elevated cards, modals, and data tables.
- **Hairline Border (`#E2E8F0`)**: `1px` structural dividers and card/table borders.

## 3. Typography Rules
- **Font Family:** `Inter` paired with Chinese system sans-serif (`Noto Sans SC`, `PingFang SC`, `Microsoft YaHei`) for crisp CJK + Latin rendering.
- **Tabular Numerals:** `font-variant-numeric: tabular-nums` on all financial figures, loan IDs, interest rates, percentages, and table columns.
- **Hierarchy:** Tight negative letter-spacing (`-0.02em` to `-0.01em`) on headlines; `label-sm` (`11px`, `600` weight, `0.04em` tracking) for table headers and status badges.

## 4. Component Stylings
- **Buttons:**
  - *Primary:* Electric Cobalt Blue (`#2563EB`) background, Pure White text, `6px` (`0.375rem`) radius.
  - *Secondary:* Pure White background, `1px solid #E2E8F0` border, Deep Slate Ink (`#0F172A`) text.
- **Status Chips & Badges:** Compact pill/soft-rounded (`4px`) badges; Approved/Completed use Emerald Mint (`#10B981`) on 10% tint; In-Progress uses Cobalt Blue (`#2563EB`) on 10% tint; Pending/Urgent use Warm Amber (`#F59E0B`).
- **Data Tables:** Pure White surface with `1px solid #E2E8F0` row dividers, uppercase `label-sm` headers, `tabular-nums` right-aligned amounts, and `#F8FAFC` row hover highlight.
- **Cards:** Pure White (`#FFFFFF`) container, `1px solid #E2E8F0` border, `8px` (`0.5rem`) radius, `24px` internal padding.

## 5. Layout Principles
- **Desktop (`>= 1024px`):** Fixed `240px` Deep Slate Ink (`#0F172A`) left sidebar + sticky frosted-glass top header (`64px`, `backdrop-blur`) + 12-column fluid main canvas (`65% / 35%` asymmetric split for Projects & Tasks).
- **Tablet (`768px – 1023px`):** Collapsible `64px` icon rail or slide-over drawer.
- **Mobile (`< 768px`):** Single-column stacked layout with drawer navigation.
