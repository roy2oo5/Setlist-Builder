---
name: Setlist Builder
description: A band's song library, setlists and offline Stage View, on warm paper.
colors:
  paper: "#f4efe6"
  cream: "#fffaf1"
  beige: "#eee5d7"
  control: "#efe4d2"
  border: "#d8cbb8"
  brown: "#4a3528"
  brown-2: "#736252"
  accent: "#9b6640"
  accent-soft: "#d4ad7d"
  focus-ring: "#845737"
  danger: "#8a4c36"
  leather: "#5a4637"
  leather-hover: "#725c49"
  on-accent: "#fffaf3"
  leather-edge: "#806650"
  leather-ink: "#dcccb7"
  leather-ink-2: "#c9b79f"
  control-border: "#cbb998"
  border-strong: "#d2c2aa"
  hover-paper: "#f3eadc"
  accent-edge: "#9a633f"
  accent-hover: "#8a5a37"
  accent-tint: "#f5e1c4"
  scrollbar: "#b99a72"
  success: "#315b36"
  success-tint: "#e8f4e8"
  danger-edge: "#d7a69d"
  danger-tint: "#f9e8e4"
  night-surface: "#141414"
  night-edge: "#252525"
  night-line: "#49423b"
  print-ink: "#111111"
  print-rule: "#cccccc"
  print-chord: "#7b4b22"
  stage-live: "#28c77a"
  stage-ink: "#28231b"
  stage-amber: "#985700"
  stage-muted: "#6b6256"
  stage-background: "#f7f4ed"
  stage-surface: "#fffdfa"
  stage-ink-dark: "#f5f3ee"
  stage-amber-dark: "#f59e0b"
  stage-background-dark: "#000000"
typography:
  headline:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.04em"
  display:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "27px"
    fontWeight: 700
    lineHeight: 1.15
  heading:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.3
  lead:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  ui:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
  body:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    letterSpacing: "0.06em"
  data:
    fontFamily: "ui-monospace, SFMono-Regular, Consolas, Liberation Mono, monospace"
    fontSize: "12px"
    fontWeight: 400
  chord:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, sans-serif"
    fontSize: "0.85em"
    fontWeight: 700
rounded:
  tag: "4px"
  control: "7px"
  panel: "11px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "18px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    padding: "12px 14px"
    typography: "{typography.body}"
  button-secondary:
    backgroundColor: "{colors.control}"
    textColor: "{colors.brown}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "32px"
  input:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.brown}"
    rounded: "{rounded.control}"
    padding: "12px 14px"
  card:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.brown}"
    rounded: "{rounded.panel}"
    padding: "16px"
  nav-item:
    backgroundColor: "{colors.leather}"
    textColor: "{colors.cream}"
    rounded: "{rounded.control}"
  nav-item-active:
    backgroundColor: "{colors.leather-hover}"
    textColor: "{colors.cream}"
  key-badge:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.tag}"
    padding: "5px 9px"
---

# Design System: Setlist Builder

## Overview

**Creative North Star: "The Backstage Binder"**

Setlist Builder is the ring binder a band leader keeps in the gig bag: warm paper pages, a leather spine, pencil-brown ink, and tabs you can find by feel. The console (library, setlists, chord editor, members) is a working tool used at a desk or a rehearsal table, so it is dense, calm and scannable. It never performs. Brand lives in the material (paper, leather, brown ink), not in decoration.

Stage View is the page you hold up under stage lights. It keeps the same paper in light mode and switches to true black in dark mode, where amber chords are the only color. The console and Stage View share one family resemblance (warm neutrals, system type) but Stage View owns its own tokens so the binder never bleeds into the performance surface.

The system is flat. Depth comes from tonal layers of paper (paper under cream under beige), hairline borders and the leather sidebar, never from shadows or glows. The earlier dark "studio rig" look (black panels, bright orange, telemetry readouts) is retired from the console and should not return.

**Key Characteristics:**
- Warm paper neutrals with one brown accent; no second hue in the console.
- Flat surfaces separated by 1px warm borders and tonal steps.
- System UI type everywhere; monospace only for data (keys, BPM, chord strings).
- Dense, table-first layouts that collapse to cards and a top nav on phones.
- Stage View: same paper in light, pure black in dark, amber reserved for chords.

## Colors

A single family of warm paper and brown ink, with one leather tone for the spine and one amber that belongs only to Stage View.

### Primary
- **Saddle Brown** (accent): the only action color in the console. Primary buttons, selected chips and tabs, key badges, the current pagination page, checkbox marks. White text on it passes AA.
- **Pencil Shaving** (accent-soft): avatar and logo tiles, soft highlights behind brown text. Never used for text.

### Neutral
- **Binder Paper** (paper): the page background behind everything in the console.
- **Cream Leaf** (cream): cards, panels, inputs, table rows. The surface you write on.
- **Tab Beige** (beige): headers, toolbars, table heads, footers. One step down from cream to mark structure.
- **Pressed Card** (control): resting background for secondary buttons and filter chips.
- **Pencil Rule** (border): every hairline border and divider.
- **Walnut Ink** (brown): primary text and icons on all paper surfaces.
- **Faded Ink** (brown-2): secondary text, metadata, captions. Darkened to keep 4.5:1 on cream and beige.
- **Spine Leather** (leather) and **Worn Leather** (leather-hover): the sidebar and its hovered or active nav item, with cream text.
- **Focus Graphite** (focus-ring): the 2px keyboard focus outline on paper surfaces. On the leather sidebar the ring switches to cream.
- **Rust Ink** (danger): text for destructive actions (Delete Song, Clear All Chords) and error messages. Text only, never a fill.

### Supporting tones
- **Leather Edge** (leather-edge), **Leather Ink** (leather-ink) and **Faded Leather Ink** (leather-ink-2): the sidebar's border and its primary and secondary text.
- **Pressed Edge** (control-border): the border of secondary buttons and filter chips. **Strong Rule** (border-strong): the border under beige headers and toolbars.
- **Hover Paper** (hover-paper): the hover and highlight wash on cream rows, cards and the selected setlist.
- **Saddle Edge** (accent-edge), **Saddle Shade** (accent-hover) and **Saddle Tint** (accent-tint): the accent's border, its hover and pressed state, and a pale fill for admin badges.
- **Status** (success and danger, each with a tint and danger with an edge): feedback text and its background. Text carries the meaning; color only confirms it.
- **Night** (night-surface, night-edge, night-line): the admin stage page's dark mode, matching Stage View's dark theme.
- **Print** (print-ink, print-rule, print-chord on white): printed setlists, where black on white reads best under stage light.
- **Live** (stage-live): the one green, the dot that says the Stage relay is connected.

### Stage View
- **Lamp Amber** (stage-amber, light) and **Spotlight Amber** (stage-amber-dark, dark): chord symbols and the selected state in Stage View. This is the only place bright amber is allowed.
- **Stage Ink**, **Stage Paper**, **Stage Surface**: light-mode text, page and panel. **Stage Ink Dark** on **Blackout** for dark mode.

### Named Rules
**The One Ink Rule.** The console has exactly one accent hue, Saddle Brown. If a screen needs a second color to explain itself, the hierarchy is wrong.

**The Amber Belongs On Stage Rule.** Bright amber (#f59e0b family) appears only inside Stage View, and there only for chords and selected controls. Never in the console: no orange dots, bars, buttons or glows.

**The Token Rule.** Every color, font size and corner radius in the stylesheets is a token: a CSS custom property in src/base.css named like the entries above (`var(--accent)`, `var(--text-title)`, `var(--radius-control)`). A value that is not on the scale needs a new token here first.

## Typography

**Body Font:** system-ui (with -apple-system, Segoe UI, Roboto, Noto Sans)
**Data Font:** ui-monospace (with SFMono-Regular, Consolas, Liberation Mono)

**Character:** The native system face reads like the band's own handwriting cleaned up: neutral, fast, familiar on every phone. Monospace is a tool for aligning data, not a costume.

### Hierarchy
- **Headline** (700, 34px, 1.15): every page title, the same size on every screen; **Display** (27px) on phones and for dialog titles. Balanced wrapping.
- **Heading** (700, 22px): large section headings and Stage View's drawer and landscape titles.
- **Title** (700, 18px, 1.3): panel and section headings, song names in banners.
- **Lead** (16px): standout values and subtitles.
- **UI** (14px): inputs, buttons with room to breathe, notice text.
- **Body** (400, 13px, 1.5): table cells, form text, descriptions. Pretty wrapping on paragraphs.
- **Small** (12px): compact buttons, helper text, meta lines.
- **Label** (700, 11px, 0.06em tracking, often uppercase): column heads, field labels, nav labels, badges. 11px is the floor.
- **Data** (400, 12px+, monospace): keys, BPM, time signatures, ChordPro source.
- **Chord** (700, 0.85em of the lyric size): chord symbols above lyrics in Stage View and previews, in amber, with 0.45em trailing space so adjacent chords never collide.

### Named Rules
**The 11px Floor Rule.** No text renders below 11px anywhere, including badges and captions.

**The Data-Only Mono Rule.** Monospace is for values a musician reads character by character (keys, chords, tempos). Labels, headings, buttons and login copy use the UI font.

## Layout

The console is a fixed leather sidebar plus a paper content column. Content is table-first: the song library is a full table above 1240px and becomes stacked cards at 1240px and below so it never scrolls sideways. Panels sit in grids that collapse to one column between 1050px and 650px depending on the screen.

At 700px and below the sidebar turns into a horizontal top nav (icons with an underline for the active page), labels and footer hide, and the content column takes the full width with fixed footers pinned to the left edge.

Spacing is a tight, near-4px rhythm: 4px inside chips, 8px between related controls (the most common gap), 12px between groups, 18px between sections. Row actions are 32px tall with a mouse and 44px on coarse pointers.

Stage View is a single reading column. In phone landscape (orientation landscape and height 540px or less) it switches to a two-column grid: the song text on the left, follow status and controls on the right, with Next ahead of Previous.

## Elevation & Depth

The system is flat paper. Surfaces stack by tone (Binder Paper, then Cream Leaf for content, then Tab Beige for structure) and are separated by 1px Pencil Rule borders. There are no resting shadows and no glows.

### Shadow Vocabulary
- **Floating** (`--shadow-float`, `0 8px 20px rgba(48, 34, 20, .18)`): only for things that float over content, such as notices and the Stage search results. Nothing that sits in the page flow gets a shadow.
- **Scrim** (`--scrim`, warm brown at 55%): behind dialogs such as Team code.

### Named Rules
**The Flat Paper Rule.** If an element is part of the page, it is flat. Shadows are only for things that genuinely hover above the page (popovers, search results) and disappear when they close.

## Shapes

Gently rounded, paper-cut corners. Key and status tags use a near-square 4px; controls (buttons, inputs, chips) use 7px; panels and cards use 11px; count pills are fully rounded. Borders are 1px and warm, never pure gray. No clipped corners, no decorative side stripes on cards or rows.

## Components

### Buttons
Quiet, pressed-card buttons; the brown one is the only loud one.
- **Shape:** gently rounded (7px).
- **Primary:** Saddle Brown with near-white text, 13px at 600 weight, 12px by 14px padding. One per view region (Save, Create setlist, Unlock).
- **Secondary:** Pressed Card background, Walnut Ink text, 1px warm border. Filters, row actions, toolbar actions.
- **Selected:** a selected chip or tab takes the primary treatment.
- **Focus:** 2px Focus Graphite outline, 2px offset, on every interactive element. Cream outline on the sidebar.
- **Touch:** 44px minimum on coarse pointers.

### Chips and Badges
- **Filter chips:** secondary button styling; selected chips turn Saddle Brown.
- **Key and status tags:** Saddle Brown tags (4px corners) with bold near-white text.
- **Count pills** (for example "8 songs"): Tab Beige with Faded Ink text, never dark.

### Cards and Containers
- **Corner Style:** 11px.
- **Background:** Cream Leaf; headers and footers inside them use Tab Beige.
- **Shadow Strategy:** none (see Flat Paper).
- **Border:** 1px Pencil Rule.

### Inputs and Fields
- **Style:** Cream Leaf background, 1px Pencil Rule border, 7px radius, Walnut Ink text and caret.
- **Focus:** the shared 2px Focus Graphite outline.

### Navigation
- **Desktop:** Spine Leather sidebar with cream text. Hover and active items fill with Worn Leather; the active item also carries `aria-current`.
- **Phone (700px and below):** horizontal scrolling top nav, labels hidden, active item underlined.

### Notices
Messages that never block the page: a cream card with the floating shadow, top right under the top bar (below the navigation on phones). Errors have a Rust Ink border and stay until dismissed; information clears itself. A delete shows **Undo** as a Saddle Brown button for 10 seconds, and the countdown waits while the notice is hovered or focused.

### Stage View Reader
The signature surface. Lyrics in Stage Ink on Stage Paper (light) or near-white on Blackout (dark); chords in amber at 0.85em bold above the lyric they start on. A Dark toggle in the top bar (`aria-pressed`) switches themes for any member and persists. Transpose and text size controls are paired icon buttons with spoken labels.

## Do's and Don'ts

### Do:
- **Do** use Saddle Brown as the single accent for primary actions and selected states.
- **Do** separate surfaces with tonal steps (paper, cream, beige) and 1px warm borders.
- **Do** keep every text size at 11px or larger.
- **Do** give every interactive element the shared 2px focus outline.
- **Do** let tables become cards (1240px) and the sidebar become a top nav (700px) instead of scrolling sideways.
- **Do** keep amber for chords and selected controls inside Stage View.

- **Do** offer Undo after a delete instead of asking "Are you sure?". Keep confirmations for actions that cannot be undone.
- **Do** take every size, radius and color from a token (see The Token Rule).

### Don't:
- **Don't** use bright orange (#f59e0b) anywhere in the console: no status dots, row bars, footer buttons or glows.
- **Don't** bring back dark panels, black pills or dark badges inside the paper console.
- **Don't** add resting shadows, glows or gradients to cards, buttons or rows.
- **Don't** use colored side stripes on rows or cards to mark state.
- **Don't** use monospace as decoration for labels, headings or login copy.
- **Don't** add fake system readouts or telemetry copy as atmosphere.
- **Don't** use `!important`. The cascade order is set by layers: reset (base.css), console (styles.css), components (notices).
