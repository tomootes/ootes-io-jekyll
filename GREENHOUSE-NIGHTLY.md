# Nachtelijke greenhouse-job

Elke nacht verbetert een lokaal LLM (Qwen via Ollama, aangestuurd door Hermes) de
3D-kas op [ootes.io/greenhouse](https://ootes.io/greenhouse). Een apart
controlescript zet het resultaat automatisch live, maar alleen als alle checks
slagen.

## Hoe het werkt

```
03:00  Hermes cron "greenhouse" (agent, qwen3.8:27b-mtp-q8_0)
         ← context.sh: repo schoon op origin/main, screenshot van de huidige scène,
           opdracht uit greenhouse.md, notities van vorige nacht
         → past assets/js/hero3d.js (en zo nodig greenhouse.html) aan,
           bouwt, maakt screenshot, schrijft .greenhouse/NOTES.md
05:00  Hermes cron "greenhouse-gate" (geen LLM, alleen script)
         → checks OK  → commit + push naar main → GitHub Pages zet het live
         → check faalt → reset, de vorige versie blijft live
         → log, screenshots en notities naar ~/Nextcloud/LLM/greenhouse-runs/YYYY-MM-DD/
```

**De agent maakt, het script beslist.** Het model commit of pusht nooit zelf.

De job heeft een eigen `reasoning_effort: high`, zodat thinking aan blijft, ook
als de globale instelling in `~/.hermes/config.yaml` verandert. Voor Qwen via
Ollama is dit in de praktijk alleen thinking aan of uit. Wijzigen:
`hermes cron edit 9fdb72d72018 --reasoning-effort <niveau>`.

## Wat er is aangemaakt

| Wat | Waar |
|---|---|
| Opdracht (prompt), bewerkbaar vanaf elk apparaat | `~/Nextcloud/LLM/greenhouse.md` |
| Aparte clone waarin de agent werkt (jouw werkkopie blijft onaangeroerd) | `~/Projects/ootes-io-greenhouse` |
| Gedeelde instellingen (paden, toegestane bestanden) | `~/.hermes/scripts/greenhouse/env.sh` |
| Voorbereiding vóór de agent | `~/.hermes/scripts/greenhouse/context.sh` |
| Render-check: jekyll build, headless Chromium, screenshot, consolefouten, leeg-canvas-detectie | `~/.hermes/scripts/greenhouse/shot.mjs` |
| Controle en deploy | `~/.hermes/scripts/greenhouse/gate.sh` |
| Notities van de vorige run (geheugen tussen nachten) | `~/.hermes/scripts/greenhouse/state/last-notes.md` |
| Resultaten per nacht | `~/Nextcloud/LLM/greenhouse-runs/YYYY-MM-DD/` |
| Deploy key (SSH, alleen voor deze repo) | `~/.ssh/greenhouse_deploy`, host-alias `github-ootes` in `~/.ssh/config` |

Details van de setup:
- De clone pusht via `git@github-ootes:tomootes/ootes-io-jekyll.git`, dus met de deploy key en niet met je eigen account.
- Het is een losse clone en geen `git worktree`, omdat `main` niet in twee worktrees tegelijk uitgecheckt kan zijn.
- Playwright staat apart in `~/.hermes/scripts/greenhouse/` (eigen `package.json`), zodat de site-repo er geen dependency bij krijgt.
- `.greenhouse/` (screenshots en notities van de agent) staat in `.git/info/exclude` van de clone.

## Controles in gate.sh

Alle controles moeten slagen, anders volgt een reset:
1. **Wachten tot de agent klaar is.** Er mag 10 minuten niets gewijzigd zijn. Na 60 minuten wachten wordt de run afgekeurd.
2. **Alleen toegestane bestanden.** Dat zijn `assets/js/hero3d.js`, `assets/js/hero3d.bundle.js` en `greenhouse.html`.
3. **Bundle met bron.** Is de bundle gewijzigd, dan moet ook de bron gewijzigd zijn. De bundle wordt altijd opnieuw gebouwd met `pnpm build:js`.
4. **Render-check.** Geen consolefouten of page errors, en het canvas is niet leeg of effen (luminantie-stddev ≥ 8).
5. **Commit, rebase en push.** Commit `greenhouse: nacht YYYY-MM-DD` met NOTES.md als body, dan `git pull --rebase` en daarna een push naar `main`.

`DRY_RUN=1 ~/.hermes/scripts/greenhouse/gate.sh` doet alles behalve committen en pushen.

## Getest

- `shot.mjs` op de huidige main: OK (canvas 1280×780, stddev 68,9, geen fouten).
- `context.sh`: OK.
- Gate zonder wijziging: "geen wijziging", geen commit.
- Gate dry-runs (met `GH_QUIET_MIN=0`, zodat de wachtstap wordt overgeslagen):
  - wijziging in `hero3d.js`: goedgekeurd
  - wijziging in alleen `greenhouse.html`: goedgekeurd
  - wijziging in `index.html`: afgekeurd (niet toegestaan)
  - `hero3d.js` die een fout gooit: afgekeurd (render-check faalt)
- Beide Hermes-jobs staan erin: `greenhouse` om 03:00 en `greenhouse-gate` om 05:00.
- Deploy key staat op GitHub met schrijfrechten. Een `git push --dry-run` via `github-ootes` slaagt.
- De host key van GitHub staat in `~/.ssh/known_hosts`. De fingerprint is vergeleken met de officiële waarde.
- De remote van de clone is `git@github-ootes:tomootes/ootes-io-jekyll.git`. Die stond eerst op HTTPS.

## Nog te doen

1. **Bronvermelding.** `greenhouse.html` citeert nog de oude prompt. De agent mag dat bestand nu aanpassen, maar beter is dit één keer zelf te doen.

## Beheer

- Status: `hermes cron list`, `hermes cron runs greenhouse`, `hermes cron doctor`
- Pauzeren: `hermes cron pause greenhouse` (en `greenhouse-gate`)
- Opdracht wijzigen: pas `~/Nextcloud/LLM/greenhouse.md` aan. Dat werkt vanaf elk apparaat en de nieuwe opdracht geldt vanaf de volgende nacht.

## Bewust geaccepteerde risico's

- De agent draait met shell-rechten als `tom`. Wie `greenhouse.md` kan bewerken, stuurt dus 's nachts een agent op deze machine aan. Wat live gaat, blijft beperkt tot de toegestane bestanden.
- De deploy key is leesbaar voor de agent (zelfde gebruiker). De schade blijft beperkt tot deze ene repo.
- De pc moet om 03:00 aan staan en de Hermes-gateway moet draaien.
