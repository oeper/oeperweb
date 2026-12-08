# Liquid glass for the glass themes

`shared/liquid-glass.js` is built from here (`npm install`, then `npm run build`), and copied to
`desktop/epicai/app/liquid-glass.js`.

- `vendor/`: `engine.ts`, `dom-snapshot.ts`, `glass-layer.tsx` and `LICENSE` copied unchanged from
  https://github.com/bilalgursen/liquid-glass (commit 54339a38). Never edit them; to update, copy again.
- `attach.tsx`: ours. Puts the library's `GlassLayer` on existing plain-HTML elements (Preact stands in
  for React). Which elements get glass is the `BUTTONS` / `PANELS` lists at the top of it.
- `shared/theme-boot.js` loads it only while light glass or dark glass is selected. Without WebGL2
  nothing changes and the old CSS frosted look stays.
