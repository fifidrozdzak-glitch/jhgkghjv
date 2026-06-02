# Volt Casino Demo

Static HTML/CSS/JS casino-style demo with local accounts, virtual coins, animated Roulette, Blackjack, Mines, and Plinko.

This project is entertainment/demo software only. It has no real-money deposits, withdrawals, backend wallet, payment system, or production authentication.

## Run locally

The current local preview can be served from this folder:

```powershell
C:\Users\fdroz\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe -m http.server 4173 --bind 127.0.0.1
```

Then open:

```text
http://localhost:4173
```

You can also open `index.html` directly in a browser because the app is fully static.

## Deploy on Vercel

1. Go to https://vercel.com/new.
2. Upload/import the contents of this `outputs` folder.
3. Framework Preset: `Other`.
4. Build Command: leave empty.
5. Output Directory: `.`.
6. Deploy.

## What is included

- Local email/password/nickname account flow with browser storage.
- Promo code redemption. Use `HAJS` for 10,000 demo coins.
- Session statistics popup with rounds, wagered, returned, RTP, and profit/loss per game.
- European-style roulette with authentic number order, SVG wedge pockets, clickable roulette table, outside bets, straight-up number bets, animated ball phases, and winning pocket highlight.
- Blackjack with readable card faces, smooth staggered deal animation, colored Hit/Stand/Double buttons, result overlay, shuffled deck, and 3:2 natural blackjack.
- Mines with 5x5 grid, gem/bomb reveals, working Auto pick, 1-24 mine setting, cashout, and probability-based multipliers.
- Plinko with rows, risk levels, physics-style gravity/peg bounce simulation, sound effects, autodrop, and multiplier bins.
