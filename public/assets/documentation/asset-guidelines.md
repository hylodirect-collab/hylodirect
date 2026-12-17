# Hylodirect Asset Guidelines

## Brand colours

- Brand blue: `#1E3A8A`
- Amber: `#F59E0B`
- Success green: `#10B981`
- Slate: `#64748B`
- Canvas: `#F8FAFC`
- White: `#FFFFFF`

## Official logo

Use `assets/branding/logo/hylodirect-mark.svg` or the existing React logo component. Do not recolour or redraw the logo geometry. Preserve clear space equal to at least one quarter of the mark width.

## Icon system

- ViewBox: `24 24`
- Stroke: `1.75px`
- Line caps and joins: round
- Primary stroke: brand blue
- Success: green
- Warning: amber
- Error: rose/red

## Illustration system

- Use flat backgrounds, soft slate shadows, and restrained blue/amber/green accents.
- Keep illustrations language-neutral.
- Preferred category subjects: groceries, grains, dals/pulses, oils/ghee, dairy/bakery, produce, snacks, household, and beverages.
- Do not embed English or Kannada copy in reusable category, empty-state, error, or banner SVGs.

## Assets

- Logos and icons: SVG
- Illustrations and placeholders: SVG, optimized SVG preferred
- Banners: SVG source; export WebP/AVIF only after final copy and aspect-ratio approval
- PWA: existing 192px and 512px PNG assets plus SVG source
- Motion: CSS/SVG; avoid GIF/Lottie unless platform requirements justify it

## Responsive ratios

- Home banners: `1200 × 420`
- Mobile cards: `2:3` or `1:1`
- Category thumbnails: `3:2`
- PWA icons: 192px and 512px
- Apple touch icon: 180px

## Accessibility

- Decorative SVG assets should have `aria-hidden="true"` or equivalent.
- Informative assets should provide meaningful `alt` text.
- Respect `prefers-reduced-motion: reduce`.
- Keep loader and feedback layout dimensions stable.
- Do not use colour alone to communicate success, warning, or error.

## Usage

Use `HyloAsset` and `HyloEmptyIllustration` React helpers where available. Point category images to `illustrations/categories/<category-id>.svg` only for known categories. Use placeholder assets when an image is missing.
