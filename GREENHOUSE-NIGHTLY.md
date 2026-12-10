# Nachtelijke greenhouse-job

Elke nacht verbetert een lokaal LLM (Qwen via Ollama, aangestuurd door Hermes) de
3D-kas op [ootes.io/greenhouse](https://ootes.io/greenhouse). Een apart
controlescript zet het resultaat automatisch live, maar alleen als alle checks
slagen.

## Hoe het werkt

```
23:00  Hermes cron "greenhouse" (agent, qwen4:35b-a3b-q4_K_M)
         ← context.sh: repo schoon op origin/main, screenshot van de huidige scène,
           opdracht uit greenhouse.md, notities + gate-resultaat van vorige nacht
         → itereert in rondes tot de cutoff van 04:15: verbetering, check.sh,
           fouten oplossen, goede stand bewaren met check.sh --save
         → schrijft .greenhouse/NOTES.md en als laatste .greenhouse/DONE
04:00  Hermes cron "greenhouse-gate" (geen LLM, alleen script)
         → wacht op DONE (uiterlijk 04:50)
         → checks OK  → commit + push naar main → GitHub Pages zet het live
         → eindstand faalt of geen DONE → laatste goede tussenstand proberen
         → ook die faalt of er is geen → reset, de vorige versie blijft live
         → log, screenshots en notities naar ~/Nextcloud/LLM/greenhouse-runs/YYYY-MM-DD/
         → compact resultaat naar .greenhouse/state/last-gate.txt (context van de
           volgende nacht: de agent ziet of zijn werk live ging of waarom niet)
```

**De agent maakt, het script beslist.** Het model commit of pusht nooit zelf.

De job heeft een eigen `reasoning_effort: xhigh`, los van de globale instelling in
`~/.hermes/config.yaml`. Het huidige model `qwen4:35b-a3b-q4_K_M` kent de niveaus
`false`, `low`, `medium`, `high`, `xhigh` en `max` (standaard `high`; zie
`ollama show qwen4:35b-a3b-q4_K_M`). Een niveau dat het model niet kent, zet Hermes
terug naar het dichtstbijzijnde niveau. Het model is ooit gewisseld van
`qwen3.8:27b-mtp-q8_0` — controleer bij een modelwissel altijd even welke niveaus
het nieuwe model kent.
Wijzigen: `hermes cron edit 9fdb72d72018 --reasoning-effort <niveau>`.

## Rondes, eindtijd en DONE

De jobprompt (in `~/.hermes/cron/jobs.json`, wijzigen met
`hermes cron edit 9fdb72d72018 --prompt ...`) laat de agent in rondes werken in plaats
van één verandering te maken:

1. Elke ronde begint met `date`. Vanaf 04:15 begint de agent geen nieuwe ronde meer.
   Het model ziet zelf geen klok.
2. Verbetering maken, check.sh draaien, after.png (+ after.mobile.png) bekijken, de 3
   duidelijkste fouten benoemen en oplossen. De agent itereert door tot de cutoff:
   na elke goedgekeurde ronde pakt hij het volgende punt (uit "Vervolg volgende nacht"
   of de Opdracht); "vroeg klaar" bestaat niet. Rondes klein houden, zodat er per ronde
   iets te `--save`-en valt.
3. Is de ronde goed, dan bewaart `check.sh --save` de stand in `.greenhouse/good/`
   als laatste goede tussenstand. Zo niet, dan zet de agent de vorige stand terug.
4. Afronden: `NOTES.md` schrijven en als allerlaatste stap `.greenhouse/DONE`.

Waarom zo:
- **DONE in plaats van "10 minuten niets gewijzigd".** Bij `xhigh` kan het model
  langer dan 10 minuten denken zonder een bestand aan te raken. De oude gate zag dat
  als "klaar" en kon een halve stand live zetten.
- **Start 23:00, itereren tot de cutoff van 04:15, gate om 04:00 die wacht tot 04:50.**
  Met 5¼ uur per nacht is ~3× zoveel ruimte voor rondes; de agent stopt nooit vrijwillig
  vroeg maar itereert door tot het fluitje, afronden (NOTES per ronde 1–2 regels + DONE)
  vóór 04:50. Goedgekeurd werk staat eerder live dan in de oude 05:30-situatie.
- **Gate-terugkoppeling.** De gate schrijft zijn resultaat naar
  `state/last-gate.txt` en context.sh voert het de volgende nacht aan de agent voor.
  Was de eindstand afgekeurd, dan lost de agent eerst de reden op; ontbreekt het
  resultaat (vastgelopen nacht), dan start hij extra voorzichtig.
- **Opdracht wint van notities.** Notities van eerdere nachten kunnen met de opdracht
  botsen (12-08: tank "vol" gemaakt terwijl de opdracht halfvol zegt); de regels leggen
  nu expliciet vast dat de opdracht altijd wint.
- **Tussenstand.** Gaat de laatste ronde mis, dan gaat het werk van de eerdere rondes
  niet verloren.
- **`check.sh` in plaats van losse commando's.** Het script laadt `env.sh`, zodat
  `pnpm` gevonden wordt. In de run van 2 december stond pnpm niet op het PATH van de
  agent en installeerde die zelf `pnpm@9.12.0` globaal met `npm i -g`. De prompt
  verbiedt nu om iets te installeren.

`context.sh` verwijdert aan het begin van elke run `DONE`, `good/` en de `after.*`
van de vorige nacht. `.greenhouse/` staat in `.git/info/exclude`, dus `git clean`
ruimt die map niet op.

## Wat er is aangemaakt

| Wat | Waar |
|---|---|
| Opdracht (prompt), bewerkbaar vanaf elk apparaat | `~/Nextcloud/LLM/greenhouse.md` |
| Aparte clone waarin de agent werkt (jouw werkkopie blijft onaangeroerd) | `~/Projects/ootes-io-greenhouse` |
| Gedeelde instellingen (paden, toegestane bestanden) | `~/.hermes/scripts/greenhouse/env.sh` |
| Voorbereiding vóór de agent | `~/.hermes/scripts/greenhouse/context.sh` |
| Bouwen + render-check voor de agent, `--save` bewaart een tussenstand | `~/.hermes/scripts/greenhouse/check.sh` |
| Laatste goede tussenstand van de agent (alleen toegestane bestanden) | `~/Projects/ootes-io-greenhouse/.greenhouse/good/` |
| Resultaat van de vorige gate-run (context van de volgende nacht) | `~/.hermes/scripts/greenhouse/state/last-gate.txt` |
| Back-up van gate.sh, context.sh en jobs.json van vóór de rondes | `~/.hermes/scripts/greenhouse/backup-2026-12-02/` |
| Back-up van vóór de 10-12-wijzigingen (mobiele check, fps, gate 04:00) | `~/.hermes/scripts/greenhouse/backup-2026-12-10/` |
| Render-check: jekyll build, headless Chromium, screenshots (desktop 1280×800 én mobiel 390×844), consolefouten, leeg-canvas-detectie, fps-probe | `~/.hermes/scripts/greenhouse/shot.mjs` |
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

Alle controles moeten slagen. Faalt er een, dan probeert de gate één keer de laatste
goede tussenstand (`.greenhouse/good/`) met dezelfde controles. Faalt die ook of is er
geen, dan volgt een reset:
1. **Wachten tot de agent klaar is.** De gate start om 04:00 en wacht op `.greenhouse/DONE`, kijkend elke 5 minuten, tot uiterlijk 04:50 (`GH_DEADLINE`, formaat HHMM, default 450). Daarna gaat hij verder met de tussenstand, of keurt af als die er niet is.
2. **Alleen toegestane bestanden.** Dat zijn `assets/js/hero3d.js`, `assets/js/hero3d.bundle.js` en `greenhouse.html`.
3. **Bundle met bron.** Is de bundle gewijzigd, dan moet ook de bron gewijzigd zijn. De bundle wordt altijd opnieuw gebouwd met `pnpm build:js`.
4. **Render-check, desktop én mobiel.** Geen consolefouten of page errors op beide viewports (1280×800 en 390×844), en het canvas is op beide niet leeg of effen (luminantie-stddev ≥ 8). `shot.mjs` meet daarnaast een fps-probe (2 s rAF-telling in software-rendering): informatief, richtwaarde ~5 à 6; flink lager betekent dat de scène te zwaar is geworden.
5. **Commit, rebase en push.** Commit `greenhouse: nacht YYYY-MM-DD` met NOTES.md als body. Is de tussenstand gebruikt, dan staat dat met de reden bovenaan de body, omdat NOTES.md dan meer kan beschrijven dan wat live staat. De afgekeurde eindstand staat in `rejected.diff` in de map van die nacht, dan `git pull --rebase` en daarna een push naar `main`.

`DRY_RUN=1 ~/.hermes/scripts/greenhouse/gate.sh` doet alles behalve committen en pushen. Met `GH_WAIT_SEC=0` sla je het wachten tussen de DONE-checks over.

## Getest

- `shot.mjs` op de huidige main: OK (canvas 1280×780, stddev 68,9, geen fouten).
- `context.sh`: OK.
- Gate zonder wijziging: "geen wijziging", geen commit.
- Gate dry-runs (met `GH_QUIET_MIN=0`, zodat de wachtstap wordt overgeslagen):
  - wijziging in `hero3d.js`: goedgekeurd
  - wijziging in alleen `greenhouse.html`: goedgekeurd
  - wijziging in `index.html`: afgekeurd (niet toegestaan)
  - `hero3d.js` die een fout gooit: afgekeurd (render-check faalt)
- Beide Hermes-jobs staan erin: `greenhouse` om 23:00 en `greenhouse-gate` om 04:00 (wacht tot uiterlijk 04:50 op DONE).
- Deploy key staat op GitHub met schrijfrechten. Een `git push --dry-run` via `github-ootes` slaagt.
- De host key van GitHub staat in `~/.ssh/known_hosts`. De fingerprint is vergeleken met de officiële waarde.
- Gate dry-runs na de omzetting naar rondes en DONE (2 december, met `GH_WAIT_SEC=0` en aparte log- en notitiepaden):
  - geldige wijziging + DONE: goedgekeurd
  - wijziging zonder DONE en zonder tussenstand: afgekeurd na 12 wachtrondes
  - eindstand gooit een fout, tussenstand is goed: terugval op tussenstand, goedgekeurd
  - geen DONE, tussenstand goed, plus een gewijzigde `index.html`: terugval op tussenstand, goedgekeurd zonder `index.html`
  - DONE zonder wijziging: "geen wijziging"
- De remote van de clone is `git@github-ootes:tomootes/ootes-io-jekyll.git`. Die stond eerst op HTTPS.
- Bijwerkingen van 10 december (in aparte kopie van de scripts, `GH_STATE`/`GH_RUNS` naar /tmp):
  - `shot.mjs` op de main van dat moment: desktop OK (1280×780, stddev 54.7), mobiel OK (390×780, stddev 53.9), fps-probe 5.6 à 6 (software-rendering); geen console- of pagefouten op beide viewports.
  - Gate dry-run, schone repo + DONE: "geen wijziging", en `state/last-gate.txt` geschreven.
  - Gate dry-run, wijziging in `hero3d.js`: goedgekeurd, mobileOk=true, fps 5.9 in after.json.
  - Gate dry-run, verboden `index.html` + goede tussenstand: terugval op tussenstand, goedgekeurd zonder `index.html`, rejected.diff bewaard.
  - `context.sh`: toont de sectie "Resultaat van de gate na de vorige nacht" (live gezet / afgekeurd + reden / ontbreekt-vastgelopen).

## Nog te doen

1. **NIGHT_LOG automatiseren.** De kalender-UI op de pagina haalt zijn data uit `NIGHT_LOG` in `hero3d.js`, die de agent elke nacht met de hand ververst. Een build-stapje (vite-plugin die de runs-map inleest) zou dat overbodig maken — dan hoeft de agent zich daar niet meer mee bezig te houden.

## Beheer

- Status: `hermes cron list`, `hermes cron runs greenhouse`, `hermes cron doctor`
- Pauzeren: `hermes cron pause greenhouse` (en `greenhouse-gate`)
- Opdracht wijzigen: pas `~/Nextcloud/LLM/greenhouse.md` aan. Dat werkt vanaf elk apparaat en de nieuwe opdracht geldt vanaf de volgende nacht.

## Bewust geaccepteerde risico's

- De agent draait met shell-rechten als `tom`. Wie `greenhouse.md` kan bewerken, stuurt dus 's nachts een agent op deze machine aan. Wat live gaat, blijft beperkt tot de toegestane bestanden.
- De deploy key is leesbaar voor de agent (zelfde gebruiker). De schade blijft beperkt tot deze ene repo.
- De pc moet om 23:00 aan staan en de Hermes-gateway moet draaien. De agent gebruikt de
  machine 5 uur lang zwaar (GPU/RAM); s avonds werken en de job draaien gaan samen niet.
