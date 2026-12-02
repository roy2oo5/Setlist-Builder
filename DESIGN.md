---
name: Bandbook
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

# Design System: Bandbook

## Overview

**Creative North Star: "The Backstage Binder"**

Bandbook is the ring binder a band leader keeps in the gig bag: warm paper pages, a leather spine, pencil-brown ink, and tabs you can find by feel. The console (library, setlists, chord editor, members) is a working tool used at a desk or a rehearsal table, so it is dense, calm and scannable. It never performs. Brand lives in the material (paper, leather, brown ink), not in decoration.

Stage View is the page you hold up under stage lights. It keeps the same paper in light mode and switches to true black in dark mode, where amber chords are the only color. The console and Stage View share one family resemblance (warm neutrals, system type) but Stage View owns its own tokens so the binder never bleeds into the performance surface.

The system is flat. Depth comes from tonal layers of paper (paper under cream under beige), hairline borders and the leather sidebar, never from shadows or glows. The earlier dark "studio rig" look (black panels, bright orange, telemetry readouts) is retired from the console and should not return.

**Key Characteristics:**
- Warm paper neutrals with one brown accent; no second hue in the console.
- Flat surfaces separated by 1px warm borders and tonal steps.
- System UI type everywhere; monospace only for data (keys, BPM, chord strings).
- Dense, table-first layouts in one shared page column, collapsing to cards and a bottom tab bar on phones.
- Stage View: same paper in light, pure black in dark, amber reserved for chords.

## Brand

The app is **Bandbook**, the book a band plays from. "Setlist Builder" was its first name and is now only the page where setlists are made; titles read "Setlist Builder | Bandbook".

- **Logo:** the note-b symbol (a stem with a flag over a round bowl) and the "bandbook" wordmark, Outfit SemiBold converted to outlines. The source artwork is the logo kit (`bandbook-logo/`, kept out of git). The app inlines both parts from `src/components/BrandLogo.jsx` in `currentColor`, so they take their colour from tokens and follow the dark theme with no rules of their own. Both are decorative; the name is always also in text for screen readers (`APP_NAME` in `src/brand.js`).
- **Sidebar lockup:** the symbol in Walnut Ink on a 36px Pencil Shaving tile, then the wordmark in cream (`on-leather`).
- **Login lockup:** stacked, the symbol in Saddle Brown over the wordmark in Walnut Ink. In dark these become the kit's dark pairing (tan over cream) through the same tokens.
- **App icons:** `public/` holds what browsers and phones ask for: `favicon.svg` and `favicon.ico` (16, 32, 48), `apple-touch-icon.png` (180), and `icons/` for the two installable apps. The console uses the kit's espresso icon (tan symbol on Spine Leather); Stage View uses the light variant (espresso on tan), so a leader with both installed can tell them apart. Each app has rounded "any" icons (192, 512) for desktops and a full-bleed square "maskable" 512 that Android crops to its own shape; the symbol sits inside the maskable safe circle. Apple icons are full-bleed squares with no transparency (iOS rounds them and fills transparency with black).
- **Don't:** recolour the symbol and wordmark outside these pairings, stretch them, add effects, or bring back the old ♪ mark.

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
- **Night** (night, night-surface, night-edge, night-line): the admin stage player's Dark mode: a black page and toolbar, near-black panels and cards, night-line borders. Text is Binder Paper, secondary text Faded Leather Ink, chords Pencil Shaving (accent-soft), all above 4.5:1. The console's own pages have no dark mode.
- **Print** (print-ink, print-rule, print-chord on white): printed setlists, where black on white reads best under stage light.
- **Live** (stage-live): the one green, the dot that says the Stage relay is connected.

### Stage View
- **Lamp Amber** (stage-amber, light) and **Spotlight Amber** (stage-amber-dark, dark): chord symbols and the selected state in Stage View. This is the only place bright amber is allowed.
- **Stage Ink**, **Stage Paper**, **Stage Surface**: light-mode text, page and panel. **Stage Ink Dark** on **Blackout** for dark mode.

### Dark
The console has a dark theme: the same binder at night. It is chosen under **Appearance** (System, Light or Dark) at the foot of the sidebar and in the phone More sheet; System, the default, follows the device. The choice is stored per browser (`console_theme`) and shows as `<html data-theme="dark">`, which gives the same token names night values in base.css, so no rule needs its own dark variant:
- **Surfaces:** Night Paper #17130f (paper), Night Leaf #211b16 (cream, panels and inputs), Night Tab #2a231c (beige, headers and toolbars), Night Leather #221a14 (the spine).
- **Ink:** Candle Ink #efe6d8 (brown) and Faded Candle #b9aa96 (brown-2), 7:1 or better on every surface.
- **Accent:** Lamp Tan #c8925f carries dark text (#1c1510) instead of light, so primary buttons, keys and checks stay 6:1+; Saddle Tint becomes a dark wash (#3a2b1f) with Lamp Tan text. Focus rings turn light tan (#e0b583); Rust Ink and Status lighten to stay readable.
- **Rules:** light text on leather is `--on-leather` (cream turns dark here); `color-scheme: dark` so native selects and scrollbars follow; screen only, so printing always uses light paper; index.html applies it before the app loads, so a dark console never flashes light. The stage player and members' Stage View keep their own Dark (the Night tokens) and never take this theme.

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

The console is a fixed leather sidebar (`--sidebar-width`, 252px) plus a paper content area under a 64px top bar. The top bar is window chrome on the same paper as the page, split from it by a hairline: the breadcrumb on the left, Team code and Sign out as quiet icon-and-label buttons on the right (no bordered boxes; the sidebar footer already names the band and person). Content is table-first: the song library is a full table above 1240px and becomes stacked cards at 1240px and below so it never scrolls sideways. Panels sit in grids that collapse to one column between 1050px and 650px depending on the screen.

**One column for every page, anchored to the sidebar.** Each workspace page sits in the same column: it starts one gutter (`--page-gutter`, 16–40px) from the sidebar and is at most 1440px wide (`--page-max`); on big screens the extra width falls to the right. It is not centered: a centered column next to a sidebar leaves a gap that makes the page float away from its navigation. Pages use `.page` for the frame and `.page-header` for the title, a Lead subtitle in Faded Ink, and the page's actions on the right, 32px below the top bar (20px on phones). Full-width bands (Edit Song) pad with `--page-start` and `--page-end` so their content keeps the same edges. The breadcrumb starts at the same left edge as every page title and panel. A page never sets its own max-width or percentage padding, and never adds full-width tinted bands of its own: one surface (paper) under the top bar, with cream panels on it.

**One scroll at a time.** A page never makes you choose between two scroll areas. Workspaces with side-by-side panels (Setlist Builder above 1100px, View Setlist above 900px) fit the window and do not scroll as a page: the title, search boxes, toolbars and save dock stay put, and only the lists inside the panels scroll, each under its own pinned header. When the layout stacks into one column the page is the only scroll: Setlist Builder shows one view at a time behind a pinned two-way switch (Song Library | Setlist, with the song count), and View Setlist scrolls the chosen setlist into view. No scroll area inside a scrolling page, ever: on a phone the inner one is a trap for the thumb.

At 700px and below the sidebar and top bar give way to a bottom tab bar (see Navigation). The shell becomes a column, the page scrolling above the tab bar, so bars that stick to the bottom of a page (the Setlist Builder save bar) are `position: sticky` and land on top of the tab bar on their own.

Spacing is a tight, near-4px rhythm: 4px inside chips, 8px between related controls (the most common gap), 12px between groups, 18px between sections. Row actions are 32px tall with a mouse and 44px on coarse pointers.

Stage View is a single reading column. In phone landscape (orientation landscape and height 540px or less) it switches to a two-column grid: the song text on the left, follow status and controls on the right, with Next ahead of Previous.

The admin stage player (`/admin/stage/:id`) is full screen, outside the console shell; its setlist picker (`/admin/stage`) is an ordinary workspace page. Its toolbar follows the console: the same paper and hairline as the top bar, a quiet "All setlists" back link, the setlist name, then one row of 36px controls in a single style: search (icon inside), Previous and Next, a Chords & lyrics | Vocalist segmented switch, a text size stepper with spoken labels, and Auto scroll and Dark as pressed-state toggles (Saddle Tint when on). Labels are sentence case with icons, never uppercase or letter-spaced. Below 1280px the controls take their own row; on phones Back, the name and an Options button share one line, Previous and Next sit under it, and the rest folds behind Options so the lyrics keep the screen. The song heading is the title with one meta line under it (artist, category, "2 of 26"), no label above it.

**Dark** in the player is a device setting shared with members' Stage View (`stage_device_settings.theme`): turning it on in either view darkens both on that device, it survives reloads, and index.html paints the page black before the app loads so a dark room never sees a flash.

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
- **Desktop:** Spine Leather sidebar with cream text. Hover and active items fill with Worn Leather; the active item also carries `aria-current`. At its foot, above the band and person, the Appearance switch: three icon segments (System, Light, Dark) on a cream wash, native radios underneath.
- **Phone (700px and below):** a Spine Leather tab bar at the bottom, in thumb reach: Builder, Setlists, Songs, Stage and More, each an icon over an 11px label. The current tab turns cream and bold with a pill of cream wash behind its icon. Song tasks (Add Song, Chord Builder, editing) keep Songs lit, because the library is where they start. **More** opens a sheet from the bottom over the Scrim: the band and person at the top, then Add Song, Chord Builder and Team Members (Leader only), then Team code and Sign out. The sheet traps focus, closes on Escape or a tap outside, and returns focus to More. There is no top bar on phones; each page's own header names it.
- **Icons:** Lucide outline icons, 1.75 stroke, 18px in the sidebar and 22px in the tab bar, always beside or above a text label and hidden from screen readers. One icon per page, shared by the sidebar and the tab bar. No Unicode glyphs or emoji as icons (the Bandbook symbol is the brand, not an icon; see Brand).

### Save dock
An editor whose work is saved in one step (Setlist Builder) ends in a checkout-style dock, the width of the page column. Where the page fits the window (desktop) it is the last row of the layout, flat with a Pencil Rule border. Where the page scrolls (stacked layouts) it floats, sticky 16px above the bottom (12px above the tab bar on phones), with the floating shadow. The running totals sit on the left (Lead count, Small detail line), the one Saddle Brown Save on the right, with a quiet Cancel beside it while editing. There is no second Save elsewhere on the page.

### Icon buttons
Row-level actions are 32px square icon buttons (Lucide, 16px): Faded Ink on a clear ground, a cream tile with a Pressed Edge border on hover, 35% opacity when disabled, Rust Ink on hover for deletes. Each has an aria-label naming the action and its object ("Move Opening up"). An add action in a picking list is a 36px square with a plus; it fills Saddle Brown on hover and turns into a check on Saddle Tint once the item is in the chosen group.

### Segmented switch
Three or fewer mutually exclusive choices that change the form below them, such as Log in, Create band and Join band on the login card. A Tab Beige track with a 3px inset; the chosen segment is a Cream Leaf tile with a Pencil Rule border and bold Walnut Ink, the others Faded Ink. It stays quiet on purpose: the form's submit button is that region's one Saddle Brown control. Built from native radio buttons, so arrow keys move between segments. A one-line hint under it explains the chosen option and keeps two lines of height so switching never moves the form.

### Password fields
A show/hide eye button sits inside the right end of the field (44px wide), labelled "Show password" or "Hide password". The browser's own reveal button (Edge) is hidden so there is only one.

### Notices
Messages that never block the page: a cream card with the floating shadow, top right just under the top bar (on phones, which have no top bar, across the top 12px from the edge and clear of the notch). Errors have a Rust Ink border and stay until dismissed; information clears itself. A delete shows **Undo** as a Saddle Brown button for 10 seconds, and the countdown waits while the notice is hovered or focused.

### Stage View Reader
The signature surface. Lyrics in Stage Ink on Stage Paper (light) or near-white on Blackout (dark); chords in amber at 0.85em bold above the lyric they start on. A Dark toggle in the top bar (`aria-pressed`) switches themes for any member and persists. Transpose and text size controls are paired icon buttons with spoken labels.

## Do's and Don'ts

### Do:
- **Do** use Saddle Brown as the single accent for primary actions and selected states.
- **Do** separate surfaces with tonal steps (paper, cream, beige) and 1px warm borders.
- **Do** keep every text size at 11px or larger.
- **Do** give every interactive element the shared 2px focus outline.
- **Do** let tables become cards (1240px) and the sidebar become a bottom tab bar (700px) instead of scrolling sideways.
- **Do** put every page in the shared column (`.page`, `.page-header`, `--page-start` and `--page-end`), anchored to the sidebar; never give one page its own width, alignment or full-width band.
- **Do** turn tables into cards on phones (Song Library at 1240px, Team Members at 750px) rather than letting them scroll sideways.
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
