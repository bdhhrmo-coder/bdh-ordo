# BDH Ordo design guide
For anyone (person or AI) changing a screen. These owner decisions win over any design skill.

- **Purpose:** register, tracker and monitoring tool used daily by HRMU and PACD. Clear and quick beats striking.
- **Colours:** "Jade Pebble Morning" (olive and sage) in `client/tailwind.config.js`; navy and blue on the login page only.
- **Shared pieces:** buttons, inputs and status pills come from `client/src/lib/ui.ts` and `client/src/components/ui`. Change them there, not page by page.
- **Status:** green done or on track, slate in progress, amber due soon or at risk, rose overdue. Always write the word too.
- **Type:** Inter; JetBrains Mono only for control numbers and codes.
- **Motion:** rules at the top of `client/src/index.css`. Pages, tables and charts do not animate.
- **Must pass:** text contrast 4.5:1 in light and dark, keyboard use, no sideways page scrolling at 390 px.
- **Not wanted:** landing-page layouts, decorative animation, new fonts or libraries, anything loaded from the internet.
