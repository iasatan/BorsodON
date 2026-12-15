# BorsodON — Borsod Programok

Magyar nyelvű programkereső Borsod-Abaúj-Zemplén vármegyéhez. Válassz napot vagy hétvégét, majd szűrj település, légvonalbeli távolság, kategória vagy kulcsszó szerint. A találatok forrásonként érkeznek; a forrásállapot mutatja, mi sikerült, mi hiányos, és mikor kell régebbi másolatra támaszkodni.

A felület statikus HTML, CSS és JavaScript; a Pages közzétételéhez nincs frontend-build. A Cloudflare Worker csak az engedélyezett nyilvános forrásokat olvassa és gyorsítótárazza. Az új miskolci Worker-útvonalak és a robots.txt-értelmezés TypeScriptben készültek; az események feldolgozása, szűrése és összevonása a böngészőben történik. Nincs adatbázis, felhasználói fiók, ütemezett vagy fizetős szolgáltatás.

## Telepítés

1. Hozz létre egy önálló, nyilvános GitHub-tárolót, és töltsd fel a projektet a `main` ágra. A GitHub-tároló **Settings → Pages** menüjében válaszd a **Deploy from a branch → main → / (root)** beállítást. Nem kell GitHub Actions-munkafolyamat. A `.nojekyll` fájl maradjon a gyökérben.
2. Telepíts Node.js 24+-t, majd futtasd az `npm ci` és a `npx wrangler login` parancsot. A telepítéshez használható a Workers Free csomag; az eseményforrások nem igényelnek API-kulcsot.
3. A [Wrangler-konfigurációban](worker/wrangler.toml) állítsd a `FRONTEND_ORIGIN` értékét például `https://felhasznalonev.github.io`-ra. **Ne** add hozzá a `/borsodon/` útvonalat vagy a záró perjelet. Saját domain esetén a tényleges éles origint add meg. Ha fiókodban más Worker is használja a megadott rate-limit namespace azonosítókat, válassz két másik, egymástól különböző azonosítót.
4. A projekt gyökeréből futtasd az `npm run worker:check`, majd az `npm run worker:deploy` parancsot (PowerShellben szükség esetén `npm.cmd`). Jegyezd fel a kiírt `https://…workers.dev` címet.
5. Az [index.html](index.html) fájlban a `borsodon-worker` metacímkébe kerül a BorsodON Worker originje. A `borsodon-miskolc-worker` opcionálisan külön origint adhat meg a `/fetch` útvonalhoz. Hagyd üresen vagy távolítsd el, ha a BorsodON Worker frissített változata mindkét útvonalat kiszolgálja. Mindkét Workernek engedélyeznie kell a felület originjét. Töltsd fel a változást a Pages-ágra.
6. Nyisd meg a Pages-címet. A böngésző hálózati nézetében egy sikeres `/source/…` válaszon ellenőrizd a `200` állapotot, a Pages originjére korlátozott `Access-Control-Allow-Origin` fejlécet és az `X-Verified-At` időbélyeget. Ellenőrizd a felületen is a sikeres források számát, és nyiss meg egy találatot a kiadónál. Egy adott napra nem garantált, hogy van találat.

## Miskolci források és offline mód

A MiskolcOn adapterei hét új miskolci forrást adnak a vármegyei kereséshez: a II. Rákóczi Ferenc Könyvtár, a Miskolci Kulturális Központ, a VisitMiskolc, a Programradar, a Programradar moziműsora, a Miskolci Szimfonikus Zenekar és a DVTK. A már meglévő Nemzeti Színházat nem kérdezzük le még egyszer. Külön vetítési időpontok külön találatok; a miskolci források csak akkor futnak, ha Miskolc nincs kizárva a településszűrővel. A Worker a korábbi `/source/…` útvonalakat továbbra is kiszolgálja; az új adapterek a `/fetch?source=…&resource=…` útvonalat használják fix célokkal, robots.txt-ellenőrzéssel és korlátozott lapozással.

A közzétett BorsodON Worker régi verziója a `/fetch` útvonalon 404-et ad. Ezért a jelenlegi Pages-konfiguráció a hét új forráshoz a már telepített MiskolcOn Workert használja, a meglévő forrásokhoz pedig a BorsodON Workert. Ehhez a beállításhoz elég a felületet közzétenni; nem kell újratelepíteni a Workereket. A régebbi proxy-válaszokat a felület mindkét Worker esetén jelöli.

A böngésző telepítés menüpontjából a BorsodON önálló alkalmazásként megnyitható. Az első sikeres online megnyitás után offline is betölt a felület és a településlista. A legfeljebb 24 órával korábban ellenőrzött, az adott kereséshez mentett találatok régebbi adatként jelenhetnek meg. A Worker-válaszokat a service worker nem tárolja; új adatokhoz, képekhez és külső linkekhez internetkapcsolat kell. A statikus felület módosításakor növeld a [service worker](sw.js) cache-verzióját. Az új változat az összes szükséges fájl letöltése után aktiválódik; a már nyitott felület újratöltéskor frissül. Ha egy régebbi telepítés továbbra is 404-et jelez, böngészőben nyisd meg a Pages-címet, és töltsd újra `Ctrl+Shift+R`-rel.

## Ellenőrzött források

Az ellenőrzés során nyilvánosan megnyitható válaszokat és az alábbi valós programbejegyzéseket találtuk. Ez nem folyamatos elérhetőségi garancia: az adatok és az oldalszerkezet változhatnak. A példák nincsenek eseményadatként beépítve az alkalmazásba.

| Forrás | Formátum | Ellenőrzött példa |
| --- | --- | --- |
| [Miskolci Programajánló](https://programajanlo.miskolc.hu/public/event/filter?taxonomy=null&date=2026-12-19&organization=null&page=1) | Napi, lapozott JSON | Külön mozielőadások, 2026. december 19. |
| [Miskolci Nemzeti Színház](https://mnsz.hu/hu/musor) | HTML műsorlista | *Valahol Európában*, 2026. december 15., 19:00, jegylinkkel |
| [MÜHA – Művészetek Háza](https://muhamiskolc.hu/programok) | HTML programlista | Színházi program, 2026. december 21. |
| [Programod van! – Tiszaújváros](https://programodvan.tiszaujvaros.hu/) | HTML programlista | Könyvtári programok, 2026. december eleje |
| [KolorCity](https://kolorcity.hu/programok/) | Naponként csoportosított HTML | Fesztiválprogramok, 2026. augusztus |
| [Mezőkövesd városi rendezvények](https://mezokovesd.hu/rendezvenyek) | HTML rendezvénylista | Matyó Húsvét, többnapos bejegyzés időpont nélkül |
| [Tokaj Fesztiválkatlan](https://fesztivalkatlan.hu/) | HTML műsorkártyák | 2027. június 25-i előadás, jegylinkkel |
| [Szerencs városi eseménynaptár](https://szerencs.hu/wp-json/tribe/events/v1/events?start_date=2026-12-01&end_date=2027-01-01&per_page=20&page=1) | Havi, lapozott JSON | *Adventi koncert*, 2026. december 3., 18:00 |
| [Ózd – Program ajánlatok](https://www.ozd.hu/category/program-ajanlatok/feed/) | RSS, dátum a cikk szövegéből | Színházi program, 2026. december 30.; megnyitó, 2027. január 7. |
| [Bükki Nemzeti Park](https://www.bnpi.hu/hu/esemenynaptar) | HTML eseménynaptár | Lillafüredi és Bükki Csillagda-programok, 2026. december |
| [Aggteleki Nemzeti Park](https://anp.hu/tura/516) | Egy esemény HTML-adatlapja | Koncert, 2026. december 30. |
| [Tourinform Zemplén](https://zempleninfo.eu/?ajde_events=zempleni-fesztival) | Egy fesztivál HTML-műsortáblája | Zempléni Fesztivál előadásai, 2026. augusztus |
| [Programturizmus](https://www.programturizmus.hu/megye-borsod-abauj-zemplen.html) | Vármegyei HTML-lista | Bogácsi szilveszteri program |

### Élő végponttól végpontig tartó ellenőrzés (2026. december 15.)

A teljes láncot valós forrásokkal futtattuk: böngésző → a [Worker kódja](worker/index.js) (`createWorker`, valódi upstream `fetch`, engedélylista, időkorlát, méretlimit, CORS) → nyilvános forrás → böngészőbeli adapterek → normalizálás → deduplikáció. Tesztadat nem volt a láncban. A Worker kódja helyi Node-szerveren futott (`node scripts/serve.mjs --live`), nem Cloudflare-en; a futtatókörnyezet különbözik, a kód azonos. Az ellenőrző oldal: [tests/live.html](tests/live.html).

Eredmény: **13/13 forrás válaszolt** sikeresen a Workeren keresztül, **9 forrásból 147 egyedi, jövőbeli valós esemény** jött (a következő ~400 napra), ebből **60 a következő 7 napra**; települések: Miskolc, Szerencs, Ózd, Tokaj, Aggtelek, Bogács, Répáshuta. Az alkalmazás főoldala ugyanekkor 2026. december 15-re **7 találatot** mutatott (12/12 forrás ellenőrizve; a zempléni forrás csak augusztusban kerül sorra), a „Hétvége” (december 19–20.) nézet **18 találatot** Miskolcról, Szerencsről és Répáshutáról.

| Forrás | Állapot | Jövőbeli esemény / 7 napon belül | Példa (az élő futásból) |
| --- | --- | --- | --- |
| Miskolci Programajánló | OK | 41 / 41 (7 nap lekérdezve) | Miskolc Advent 2026, 2026-12-15 16:00, Szent István tér |
| Miskolci Nemzeti Színház | OK | 75 / 15 | *Valahol Európában*, 2026-12-15 19:00, Nagyszínház, jegylinkkel |
| MÜHA | OK | 6 / 1 | *Funny Money*, 2026-12-21 19:00 |
| Tokaj Fesztiválkatlan | OK | 9 / 0 | Rúzsa Magdi koncert, 2027-06-26 20:30 |
| Szerencs | OK | 3 / 2 | Advent a Fecskésen, 2026-12-18 15:00 |
| Ózd | OK | 2 / 0 | *A kölcsönkért kastély*, 2026-12-30 18:00, ÓMÉK |
| Bükki Nemzeti Park | OK | 7 / 1 | Esti csillagászati program, Bükki Csillagda (Répáshuta), 2026-12-19 18:00 |
| Aggteleki Nemzeti Park | OK | 1 / 0 | Óévbúcsúztató koncert, Baradla-barlang, 2026-12-30 16:00 |
| Programturizmus | OK | 3 / 0 | Síbörze Miskolc, 2027-01-09 |
| Tiszaújváros | OK, 0 jövőbeli | 0 / 0 | Az oldal és a havi naptár 12 bejegyzése mind 2026-12-11 vagy korábbi |
| KolorCity | OK, 0 jövőbeli | 0 / 0 | 6 bejegyzés: XII. Kolorfesztivál, 2026. augusztus 17–22. |
| Mezőkövesd | OK, 0 jövőbeli | 0 / 0 | 8 bejegyzés 2026. április–szeptember között |
| Tourinform Zemplén | OK, 0 jövőbeli | 0 / 0 | 16 előadás, 2026. augusztus 14-től |

Az utolsó négy forrás adapterét a nyers válaszon ellenőriztük: helyesen olvassa a bejegyzéseket, de a kiadók jelenleg csak lezajlott eseményeket közölnek. Ezek a források a kiadó következő frissítésekor adnak találatot. Az eredmény egy adott időpont állapota, nem folyamatos garancia.

**Nem integrált források:** Tokaj városi naptára és az ÓMÉK HTTPS-oldala nem volt megbízhatóan elérhető; a Zempléni Fesztivál saját oldala 403-at, a Tourinform általános rendezvénylistája 404-et adott. Az Aggteleki Nemzeti Park általános naptára helyett az ellenőrizhető részletoldalt használjuk. A Tokaj-Hegyalja turisztikai naptára további jelölt, de az előnézeti kártyák nem adnak minden eseménynél egyértelmű települést. A Jegy.hu nem lekérdezett forrás: a felület az esemény kiadója által megadott jegylinket követi. Közösségi oldalak, belépést igénylő hirdetések és csak plakátképként közölt időpontok nincsenek feldolgozva.

## Lefedettség és adatok

- A [településlista](data/municipalities.json) 358 egyedi települést tartalmaz `[név, szélesség, hosszúság]` alakban. Az adatok a [Wikidata](https://www.wikidata.org/wiki/Q188895) magyar címkéiből, koordinátáiból és KSH-azonosítóval rendelkező vármegyei településeiből származnak (CC0). A lekérdezés: `SELECT ?n ?p WHERE {?s wdt:P131+ wd:Q188895; wdt:P939 ?k; wdt:P625 ?p; rdfs:label ?n. FILTER(LANG(?n)="hu")} ORDER BY ?n`. A 358-as darabszám a KSH-adatokból összeállított [vármegyei jegyzékkel](https://felho.hu/varmegyek/borsod-abauj-zemplen) egyezik. Lillafüred Miskolc településrészeként jelenik meg, nem külön településként.
- Mind a 358 település szűrhető, de nem mindegyikhez van önálló eseményforrás. A „nincs találat” a feldolgozott forrásokra vonatkozik. A távolság Haversine-képlettel számított légvonalbeli érték a települések pontjai között, nem autós útvonal és nem a rendezvényhelyszín pontos távolsága.
- A kereső napjai Budapest időzónáját követik. A naptár szabadon használható, de sok forrás csak aktuális vagy közelgő eseményeket közöl. A közvetlen miskolci keresés az aktuális naptól −366/+370 nap között működik. Szerencs az ezzel a tartománnyal átfedő hónapokat kérdezi le. Mindkét forrás lekérdezése legfeljebb hat lapot dolgoz fel dátumonként vagy hónaponként; túllépésnél a forrás részlegesként jelenik meg.
- Tiszaújváros és a vármegyei Programturizmus-lista első oldalát olvassuk. A Programturizmus többnapos gyűjtő- vagy nyitvatartási tartományait nem tekintjük egyedi eseménynek. Az aggteleki és a zempléni forrás egyetlen évadhoz vagy eseményhez kapcsolódik; nem teljes térségi archívum.
- Csak közölt időpontból és azonosítható településből lesz találat. Ismétlődő műsornál a közzétett alkalmak jelennek meg, nem feltételezett ismétlések. A forrás által azonosítható lemondás jelölve van; a hiányzó ár, pontos idő, helyszín és egyéb metaadat nem lesz kitalálva.
- Az „ellenőrizve” időpont a forrás sikeres letöltése, nem kézi megerősítés a szervezőtől. A Worker 15 percig, a böngésző 5 percig tekinti frissnek az adatot. Hiba esetén legfeljebb 24 órás, jelölt másolat jelenhet meg; a böngésző frissítés közben is kijelezheti a korábban letöltött találatokat. Utazás vagy jegyvásárlás előtt ellenőrizd az eredeti forrást.

## Futtatás és tesztek

- `npm test` — Node-tesztek a dátumokra, földrajzi szűrésre, deduplikációra, párhuzamosságra és a Worker működésére.
- `npm run build` — szigorú TypeScript-ellenőrzés fájlkibocsátás nélkül; a Wrangler a TypeScript-modult a Worker csomagjába építi.
- `npm run test:e2e` → `http://127.0.0.1:4173/tests/browser.html` — böngészős E2E két külön helyi Worker-végponttal: külön mozielőadások, hétvégi lekérés, meglévő szűrők, részleges forráshiba, 320/390/768 px-es nézet és az offline felület települése. Várt eredmény: `PASS`. A tényleges offline újratöltéshez a sikeres online betöltés után a DevTools hálózati nézetében válaszd az **Offline** módot.
- `node scripts/serve.mjs --live` → `http://127.0.0.1:4173/` (az alkalmazás) és `http://127.0.0.1:4173/tests/live.html` (forrásonkénti jelentés) — a Worker kódja helyben, valódi forrásokkal fut, memóriabeli cache-sel. Ha a hálózat HTTP-proxyt igényel, állítsd be a `HTTPS_PROXY` és a `NODE_USE_ENV_PROXY=1` környezeti változót (Node 24+). A `live.html` a `data-result="pass"` értéket adja, ha legalább egy forrásból valós esemény érkezett.
- `BORSODON_WORKER_URL=https://….workers.dev node scripts/serve.mjs` — helyi előnézet egy már telepített Workerrel (a Worker `FRONTEND_ORIGIN` értéke ekkor `http://127.0.0.1:4173` legyen).
- `npm run worker:check` — ellenőrzi a Worker csomagolását éles telepítés nélkül.
- Helyi CORS-próbához indítsd a `wrangler dev --config worker/wrangler.toml --var FRONTEND_ORIGIN:http://127.0.0.1:4173` parancsot. Az engedélyezett originről érkező GET-előkérésre (`OPTIONS`) a `/source/muha` útvonal 204-et ad. A helyi Wrangler nem ad automatikusan éles Cloudflare-kliensazonosítót, ezért teljes helyi böngészőteszthez használd a fixture módot; éles upstream teszthez a telepített Pages oldalt és Workert.

Az eredeti 13 forrás a BorsodON Workeren (`https://borsodon.satanadam.workers.dev`, `FRONTEND_ORIGIN = https://iasatan.github.io`, 2026. december 15.) 200-as választ adott a korábbi éles ellenőrzéskor. Az edge cache (`X-Source-Cache: miss` → `hit`) működött, idegen vagy hiányzó origin 403-at, tetszőleges URL-paraméter 400-at, ismeretlen forrás 404-et kapott. A GitHub Pages-cím: [BorsodON](https://iasatan.github.io/BorsodON/).

## Új forrás hozzáadása

Ellenőrizd a végpontot, a robots.txt-t és az alkalmazandó feltételeket. Adj hozzá egy fix HTTPS-végpontot a [közös forrásjegyzékhez](js/source-list.js), a hostot a [Worker engedélylistájához](worker/index.js), az értelmezőt az [adapterekhez](js/adapters/) és regisztráld a [forráskezelőben](js/sources.js). Teszteld, hogy a közzétett dátumokat, külön műsoridőket és a települést helyesen olvassa ki. Ne továbbíts tetszőleges URL-t, felhasználói fejlécet vagy hozzáférési adatot.

A Worker elutasítja az átirányításokat és a váratlan válaszformátumot, 8 másodperces hálózati időkorlátot és 2 MiB-os válaszlimitet alkalmaz. Az origin-ellenőrzés nem hitelesítés: a fix végpontok, a cache és a Cloudflare helyszínenként érvényesített limitek (90 kérés/perc kliensenként és 18 tényleges lekérés/perc forrásonként) korlátozzák a visszaélést. A forrásadatok feldolgozása a böngészőben marad, és az oldalak HTML-je nem kerül az eseménykártyákba.
