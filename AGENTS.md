# Gut Gabi (`gutgabi.hu`) — Repo Szabályzat (`AGENTS.md`)

> Ez a fájl biztosítja, hogy ha közvetlenül a `cloudflare_gutgabi/` repóban dolgozunk, akkor is mindig érvényes legyen a **Borbás Webdesign Dev-First** és a **Gut Gabi egyéni projekt szabályzata**.

## 1. DEV-FIRST DEPLOY SZABÁLY (KÖTELEZŐ!)
- **Minden módosítást ELŐSZÖR a `dev` branch-re pusholj (`git push origin dev`)!**
- Cloudflare Pages automatikus preview címe: **`https://dev.gutgabi-hu.pages.dev`**
- **TILOS közvetlenül a `main` ágra pusholni**, amíg `dev`-en nem lett ellenőrizve és Daniel kifejezetten jóvá nem hagyta az élesítést (`https://gutgabi.hu/`).

## 2. Technikai & Biztonsági Invariánsok
- **Szigorúan tilos** a `_headers` CSP-ből kivenni a `data:`-t a `font-src`-ban (mert a `styles.css` `data:font/woff2;base64` betűtípusokat használ!).
- **Szigorúan tilos** API kulcsot (`.env`, `.dev.vars`, `RESEND_API_KEY`, `BUNNY_API_KEY`) commitolni — ezek csak `.gitignore`-olt helyi fájlban vagy Cloudflare Secrets-ben élhetnek.
- **Zéró runtime CDN:** Ne adj hozzá külső CDN keretrendszert (`cdn.tailwindcss.com`).
- **Védett szelektorok:** `#kapcsolat-main-form`, `#tk-info-form`, `[data-cal-form]`, `[data-minup-booking]`, `#videotar-login-form`, `#video-modal`.
- **Infrastruktúra döntés:** Cloudflare Pages + Cloudflare D1 + Resend (`/api/form`) + Bunny.net Stream (`826224`) + Minup (`gut-gabi`). Nincs Railway, Netlify vagy Supabase.
- **Védett céges adatok:** Gut Gabriella e.v. | 6726 Szeged, Tanács utca 10/A | Adószám: `64365572-1-26` | Nyilv. szám: `9236094` | Tel: `+36 70 942 4443` | E-mail: `veledegyutt@gutgabi.hu` | K&H: `10401268-50526869-55891009`.
