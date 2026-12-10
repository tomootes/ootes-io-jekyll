# Nachtelijke greenhouse-job

Elke nacht verbetert een lokaal LLM (Qwen via Ollama, aangestuurd door Hermes) de
3D-kas op [ootes.io/greenhouse](https://ootes.io/greenhouse). Een apart
controlescript zet het resultaat automatisch live, maar alleen als alle checks
slagen.

## Hoe het werkt

```
23:00  Hermes cron "greenhouse-architect" (agent, q35:latest — Qwen3.5 125B, vision)
         ← context-plan.sh: repo schoon op origin/main, before.png van de avondstand,
           opdracht, notities en gate-resultaat van de vorige nacht
         → schrijft .greenhouse/PLAN.md (max 5 items, elk 1-2 rondes werk voor
           de uitvoerder, concreet en verifieerbaar)
         → als allerlaatste .greenhouse/PLAN.DONE — het stokje
       Hermes cron "greenhouse" (agent, qwen4:35b-a3b-q4_K_M) start op hetzelfde moment:
         ← context.sh wacht op het stokje: NIGHT-START (architect leeft) binnen 10 min,
           PLAN.DONE uiterlijk 23:45 (GH_PLAN_WAIT_SEC); daarna eerst RAM vrijmaken met
           `ollama stop q35:latest` en de plan-sectie in de context
         → géén architect of geen plan? → oude flow, de nacht blijft productief
         → itereert in rondes tot de cutoff van 04:15: verbetering, check.sh,
           screenshots bekijken, fouten oplossen, goede stand bewaren met check.sh --save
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
van de vorige nacht (die taak ligt sinds de architect er is bij `context-plan.sh`).
`.greenhouse/` staat in `.git/info/exclude`, dus `git clean` ruimt die map niet op.

## De architect en het stokje

Sinds 10 december 2026 denkt een groter model (`q35:latest`, Qwen3.5 125B MoE mét
vision — de sterkste architect op dit systeem, zie de benchmark-tabel van NVIDIA)
elke nacht het plan na, en bouwt de snelle uitvoerder het. Eén model bedenkt, het
andere bouwt:

1. **23:00 — architect** (`greenhouse-architect`, job-id `c39f6f722a1d`). Zijn script
   ruimt eerst het stokje van de vorige nacht op, zet de repo schoon, maakt de
   avond-screenshot, zet de marker `NIGHT-START` en schrijft `timing.json`
   (architectStartedAt). De agent zelf schrijft alléén `.greenhouse/PLAN.md` en
   als laatste `.greenhouse/PLAN.DONE`.
2. **23:00 — uitvoerder**. `context.sh` start met een eigen tijdsmarkering en wacht:
   - max 10 min (`GH_ARCH_WAIT_SEC`) op een **vers** `NIGHT-START` — nieuwer dan zijn
     eigen markering, dus een stokje van gisteren kan nooit vals-positief zijn;
   - daarna totaal max 45 min (`GH_PLAN_WAIT_SEC`, normaal tot 23:45) op `PLAN.DONE`.
   Krijgt hij het stokje, dan volgt eerst ~20 s rust (`GH_ARCH_GRACE_SEC`, de architect
   maakt z'n laatste tokens af), dan `ollama stop q35:latest` (RAM vrij voor de
   uitvoerder) en wordt `handover.json` geschreven: architectReadyAt, architectMinutes,
   handedOverAt. De timing staat daardoor in de context, het archief én de site.
3. **Vangnetten.** Geen NIGHT-START → architect niet gestart/gcrasht vóór de marker:
   de uitvoerder doet de volledige voorbereiding zelf zals vroeger. NIGHT-START wél maar
   geen PLAN.DONE → architect vastgelopen: zonder plan verder, het RAM wordt evengoed
   vrijgemaakt. In beide gevallen loopt de nacht door met de oude flow (notities + Opdracht)
   en staat de reden in `handover.json`.
4. **Volgorde werk.** De regels laten de uitvoerder eerst de plan-items afwerken (in
   volgorde), daarna "Vervolg volgende nacht", daarna de Opdracht. Het plan is
   richtinggevend: de uitvoerder controleert aannames en mag een item overslaan mits
   dat in NOTES.md staat. Bij twijfel tussen plan en Opdracht wint de Opdracht.

## De kalender op de pagina: nightlog.json

De gate schrijft na een geslaagde controle één entry bovenaan `assets/js/nightlog.json`:
date, llm (uitvoerder uit jobs.json), architect, architectMinutes, plan-items, de
"Veranderd"-kopregel uit NOTES.md als headline, en het gate-resultaat. Nacht voor nacht
additief — een nacht overschrijft alleen zijn eigen datum (dedupe). De agent raakt
het bestand nooit aan (niet in GH_ALLOWED); de UI fetcht het en is daarmee van de
handmatige NIGHT_LOG-data-refresh af (geschat opdracht voor de uitvoerder; de embedded
data blijft als fallback voor lokaal file:// gebruik).

## Wat er is aangemaakt

| Wat | Waar |
|---|---|
| Opdracht (prompt), bewerkbaar vanaf elk apparaat | `~/Nextcloud/LLM/greenhouse.md` |
| Aparte clone waarin de agent werkt (jouw werkkopie blijft onaangeroerd) | `~/Projects/ootes-io-greenhouse` |
| Gedeelde instellingen (paden, toegestane bestanden, wait-variabelen) | `~/.hermes/scripts/greenhouse/env.sh` |
| Voorbereiding architect (vóór het model) | `~/.hermes/scripts/greenhouse/context-plan.sh` |
| Regels architect | `~/Nextcloud`-onafhankelijk: `~/.hermes/cron/greenhouse-architect-prompt.md` |
| Plan van vannacht (modeloutput architect) | repo-clone: `.greenhouse/PLAN.md` + `.greenhouse/PLAN.DONE` (stokje) |
| Timing: architect-start (timing.json) en overname (handover.json) | `.greenhouse/timing.json`, `.greenhouse/handover.json` |
| Voorbereiding uitvoerder + stokje-wachten | `~/.hermes/scripts/greenhouse/context.sh` |
| Bouwen + render-check voor de agent, `--save` bewaart een tussenstand | `~/.hermes/scripts/greenhouse/check.sh` |
| Laatste goede tussenstand van de agent (alleen toegestane bestanden) | `~/Projects/ootes-io-greenhouse/.greenhouse/good/` |
| Kalender-data voor de pagina (additief per nacht, alleen de gate schrijft erin) | repo: `assets/js/nightlog.json` (generator: `~/.hermes/scripts/greenhouse/nightlog.py`) |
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
- Chain-tests van de architect-rondes (10 december, met kortere wait-seconden via de omgevingsvariabelen):
  - `context-plan.sh`: ruimt oud stokje op, zet repo schoon, maakt before.png (desktop+mobiel), NIGHT-START + timing.json, print architect-context. OK.
  - uitvoerder zonder architect: valt na 10--(test: 3) s terug op de oude flow, reden "architect niet gestart (geen NIGHT-START)" in handover.json, eigen before.png. OK.
  - uitvoerder met vers NIGHT-START + PLAN.DONE: stokje gedetecteerd, plan in de context, "stokje overgenomen", handover.json met architectMinutes. OK.
  - uitvoerder met NIGHT-START maar zonder PLAN.DONE (deadline): "niet klaar binnen de deadline", zonder plan verder. OK.
  - gate dry-run met plan + timing + handover: goedgekeurd; nightlog.json entry met architect "qwen3.5 125B (q35:latest)", architectMinutes 16, plan-items, llm "qwen4:35b-a3b-q4_K_M", headline uit de nieuwste NOTES-sectie; een entry voor een datum die al bestaat vervangt alleen diens eigen vorige entry (dedupe), de rest blijft staan. OK.
  - gate dry-run met ongecommitte nightlog.json → "afgekeurd: niet-toegestane bestanden": bevestigt dat alleen de gate dat bestand mag schrijven zodra het tracked is.

## Nog te doen

1. **UI overzetten op nightlog.json.** Eerste agent-nachttaak (staat nu in de Opdracht bij UI Features): kalender/tabs laten fetchen uit `assets/js/nightlog.json`, plán en beide modellen per tab tonen, embedded NIGHT_LOG alleen als fallback voor lokaal gebruik laten staan. Daarna is de handmatige data-refresh definitief verleden tijd.

## Beheer

- Status: `hermes cron list`, `hermes cron runs greenhouse`, `hermes cron doctor`
- Pauzeren: `hermes cron pause greenhouse` (en `greenhouse-gate`)
- Opdracht wijzigen: pas `~/Nextcloud/LLM/greenhouse.md` aan. Dat werkt vanaf elk apparaat en de nieuwe opdracht geldt vanaf de volgende nacht.

## Bewust geaccepteerde risico's

- De agent draait met shell-rechten als `tom`. Wie `greenhouse.md` kan bewerken, stuurt dus 's nachts een agent op deze machine aan. Wat live gaat, blijft beperkt tot de toegestane bestanden.
- De deploy key is leesbaar voor de agent (zelfde gebruiker). De schade blijft beperkt tot deze ene repo.
- De pc moet om 23:00 aan staan en de Hermes-gateway moet draaien. De agent gebruikt de
  machine 5 uur lang zwaar (GPU/RAM); s avonds werken en de job draaien gaan samen niet.
