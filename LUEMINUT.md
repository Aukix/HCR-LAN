# Mäkimestari LAN

Oma mäkiajopeli kavereiden kanssa pelattavaksi kotiverkossa (LAN). Pelataan puhelimen
(Android tai iPhone) tai tietokoneen selaimella – mitään ei tarvitse asentaa puhelimiin.

## Käynnistys

1. Tuplaklikkaa **start.bat** tällä koneella (tarvitsee Node.js:n, joka on jo asennettu).
2. Musta ikkuna näyttää osoitteen (esim. `http://192.168.1.148:8080`) ja **QR-koodin**.
3. Kaverit skannaavat QR-koodin puhelimen kameralla tai kirjoittavat osoitteen selaimeen. Puhelimen pitää olla **samassa WLANissa**.
   QR-koodin saa näkyviin myös pelistä: aloitusruudun "📱 Näytä QR-koodi kavereille" tai aulan 📱-nappi.
4. Ensimmäinen liittyjä on isäntä 👑: hän valitsee kentän ja pelimuodon ja aloittaa kierroksen.

Palvelin sammuu, kun suljet mustan ikkunan (tai painat Ctrl+C).

### Automaattiset päivitykset

Pelikone tarkistaa parin minuutin välein, onko GitHubin `main`-haarassa uusi versio, ja asentaa sen itse:

- Uusi versio testikäynnistetään ensin sivussa. Jos se ei toimi, vanha jää käyttöön.
- Käynnissä olevaa kierrosta ei katkaista: päivitys otetaan käyttöön kierroksen jälkeen.
- Puhelimet lataavat uuden version ja liittyvät takaisin itsestään.
- Rahat, autot ja ennätykset (`data`-kansio) säilyvät. Edellinen versio on tallessa kansiossa `data/edellinen`.
- Omat muutokset pelin tiedostoihin korvautuvat. Git-kopiossa päivitys tehdään vain, jos muutoksia ei ole.

Pois päältä: luo tyhjä tiedosto `data/ei-paivityksia.txt`. Ilman nettiä peli toimii aivan normaalisti.

### Jos puhelin ei saa yhteyttä

Windowsin palomuuri voi estää yhteyden. Kun palvelin käynnistyy ensimmäisen kerran,
Windows kysyy lupaa: valitse **Yksityiset verkot** ja **Salli**. Jos ikkunaa ei tullut,
aja tämä kerran järjestelmänvalvojan PowerShellissä:

```powershell
New-NetFirewallRule -DisplayName "Makimestari LAN" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private
```

Tarkista myös, että kotiverkko on Windowsissa merkitty **yksityiseksi** verkoksi.

### Puhelinvinkit

- Pidä puhelinta vaakatasossa. Vasen poljin = jarru/peruutus, oikea = kaasu.
- Androidilla peli menee koko näytön tilaan, kun liityt peliin.
- iPhonella: Safari → Jaa → **Lisää Koti-valikkoon**, niin peli aukeaa koko näytölle.

## 3D-ajotila

Isäntä valitsee aulassa **Ajotilan**: *3D – takaa kuvattu* (oletus) tai *2D – sivukuva* (alkuperäinen peli).
3D-tilassa samat kentät, ajoneuvot, päivitykset, voltit ja kolikot ovat käytössä, mutta tiellä on
leveyttä ja mutkia – ja autoa ohjataan itse:

- **Puhelin:** vasemmalla ohjaus, oikealla JARRU ja KAASU. 🎥-nappi vaihtaa kameran takaa ohjaamoon ja takaisin.
  Ohjaustavan voi valita: ⚙ Asetukset → **Ohjaus puhelimessa**:
  - *◀ ▶ Nuolet*: mitä kauemmas keskeltä painat, sitä jyrkemmin auto kääntyy
  - *🛞 Ratti*: pyöritä rattia sormella, irrotus suoristaa
  - *📱 Puhelimen kallistus*: käännä puhelinta kuin rattia (katso alta)
- **Tietokone:** ↑ / W = kaasu, ↓ / S = jarru, ← → / A D = ohjaus, C = kamera, N tai välilyönti = ilokaasu.
- Kivet, kannot, rungot ja kraatterit voi **väistää**. Suolla pitkospuut ovat vain osassa tietä: ohjaa sillalle!
- **Toisia voi tönäistä:** aja perään tai kylkeen. Raskas auto työntää kevyttä enemmän, ja kyljestä tönäisty
  luistaa hetken. Ylikin voi hypätä. Tarkistuspisteelle palannut auto on hetken koskematon.
- Kolikot ja kanisterit ovat eri kaistoilla; kanisterin yllä on punainen valokeila, joka näkyy kauas.
- Piennar hidastaa ja reunavalliin osuminen vie vauhtia. Liukkaalla ja kovassa vauhdissa auto luisuu,
  ja ilmassa auto lentää suoraan, vaikka tie kääntyisi – hidasta ennen mutkaa.
- Ruudun **maastoprofiili** näyttää mäet, hypyt ja oman auton asennon sivulta. Mutkanuoli muuttuu
  keltaiseksi tai punaiseksi, kun vauhtia on mutkaan liikaa.
- **Ohjausapu** (⚙ Asetukset) on oletuksena pois eli ohjaat mutkat itse. *Kevyt* auttaa hieman ja *Vahva* seuraa tietä
  puolestasi (hyvä pienille kuskeille).
- 3D-tilalla on omat ennätykset, koska rata on erilainen kuin sivukuvassa.
- Ennätykset nollattiin kerran versiossa 3.2, koska radat vaikeutuivat. Vanhat ovat tiedostossa `data/vanhat-ennatykset-1.json`.

### Kallistusohjaus

Selaimet antavat puhelimen asentotiedon vain suojatussa (**https**) osoitteessa. Kun valitset kallistuksen, peli
tarjoaa nappia *Siirry suojattuun osoitteeseen*. Osoite on sama, mutta alussa on `https://`. Selain varoittaa
varmenteesta, koska palvelin on tehnyt sen itse: valitse **Lisäasetukset → Jatka** (iPhonella *Lisää tietoja →
Avaa sivusto*). Nimi ja asetukset siirtyvät mukana. iPhone kysyy vielä luvan liikeanturiin.
Herkkyyttä voi säätää asetuksista. Jos anturi ei toimi, käytössä ovat nuolet. Jos peliin ei pääse
https-osoitteessa (mahdollista osalla iPhoneista), aloitusruutuun tulee nappi takaisin tavalliseen osoitteeseen.

### Sujuvuus puhelimessa

Peli mittaa ruudunpäivitystä ja säätää tarkkuutta ja näkyvyyttä itse. Jos kuva silti nykii, valitse
⚙ Asetukset → Grafiikka: *Kevyt*. Grafiikka on omaa WebGL-koodia, joten nettiyhteyttä tai lisäosia ei tarvita.
Jos laite ei tue WebGL:ää, kierros näytetään sivukuvana.

## Peli

- **Pisin matka**: aja niin pitkälle kuin pääset. Kierros päättyy, kun kaadut (pää osuu maahan)
  tai bensa loppuu. Kun kaikki muut ovat ulkona (kaatuneet, bensa loppu tai
  poistuneet), kierros päättyy ja **viimeisenä ajossa ollut voittaa**. Muut järjestyvät ajetun matkan
  mukaan. Yksin aloitettu kierros jatkuu vapaasti.
- **Kisa maaliin**: ensimmäinen maalissa voittaa. Kaatuessa palaat edelliselle 100 metrin
  tarkistuspisteelle. Kolmannen epäonnistumisen jälkeen este ohitetaan.
- **🎨 Tuunaus** (Autotalli → Tuunaus): maalit, kuviot, hatut, tuuttaukset, moottoriäänet ja vanat kolikoilla. Kaikkea voi
  kokeilla ennen ostamista. Koskee kaikkia omia ajoneuvoja, näkyy muillekin eikä vaikuta ajo-ominaisuuksiin.
  Tuuttaa 📯-napista tai H-näppäimellä.
- **🎁 Esineet radalla** (isäntä valitsee aulassa, oletuksena pois): aja ?-laatikkoon ja käytä esine pyöreästä napista
  (tietokoneella E). 🚀 turbo, 🛡️ kilpi (suojaa kaikelta 10 s), 🛢️ öljyläikkä taakse, ❄️ lumipallo edellä ajavaan,
  💰 kolikkopussi ja ⛽ kanisteri. Perässä ajava saa todennäköisemmin turbon tai lumipallon, johtaja kilven tai öljyä.
  Joukkuekisassa omat eivät osu omiin.
- **🏅 Cup-kisa** (3, 5 tai 7 osakilpailua): ensimmäinen ajetaan valitulla kentällä, loput arvotaan. Sijoituksista saa pisteitä
  10–8–6–5–4–3–2–1, ja lopuksi kolme parasta saavat 1 500 / 800 / 400 kolikkoa. Autoa voi virittää osakilpailujen välissä.
- **🤝 Joukkuekisa**: Punaiset vastaan Siniset. Joukkueen tulos on jäsenten pisteiden summa, ja erikokoiset joukkueet
  tasataan. Joukkuetta vaihdetaan aulassa nimen vierestä, ja isäntä voi arpoa joukkueet. Toimii myös cupissa.
- **Viritä autoa**: jokainen taso tuntuu, ja ensimmäiset eniten. *Moottori*: nopeus ja vääntö. *Jousitus*: auto ei pompi
  hypyn jälkeen. *Renkaat*: pito, eikä muta hidasta. *Tankki*: bensa riittää. Autotalli näyttää, mitä seuraava taso antaa. Alkumatka onnistuu vakioautollakin, mutta kauempana jyrkimmät mäet ja leveimmät laavakuopat
  vaativat päivityksiä.
- Kerää **kolikoita** ja **bensakanistereita**.
- **Ilmassa** kaasu nostaa keulaa heti, ja kun kaasua pitää pohjassa, auto lähtee pyörimään ympäri = **takavoltti**.
  Kun kaasun päästää, pyöriminen rauhoittuu. Jarru laskee keulaa, ja pohjassa pidettynä se tekee **etuvoltin**.
  Isoissa hypyissä kaasua kannattaa siis hellittää ajoissa.
- **Rata vaikeutuu matkan myötä**: mäet jyrkkenevät, kuopat levenevät ja mutkat tiukkenevat. Matkan varrella tulee mukaan myös
  uusia esteitä, joista peli varoittaa ensimmäisellä kerralla: töyssyt, ojat, hajoavat kasat (heinäpaalit, tynnyrit, lumiukot…),
  tietä ylittävät eläimet (lehmät, hirvet, porot, kamelit…) sekä vyöryvät kivet, pallot ja renkaat. Esteen voi väistää,
  odottaa ohi tai hypätä yli; osuma vie vauhtia, ja 🛡️ kilpi suojaa siltäkin. Karkkimaa vaikeutuu hitaimmin.
- **Umpihytti suojaa** 🛡: linja-autossa, retkeilyautossa, ralli-, poliisi-, palo- ja urheiluautossa, monsteriautossa, rekassa,
  traktorissa ja höyryjunassa katolleen päätyminen ei ole kolari. Käännä auto pyörilleen kaasulla tai jarrulla 6 sekunnissa.
  Kolmannella kerralla **katto hajoaa**: sen jälkeen auto on kuin avoauto, ja seuraava kaatuminen päättää ajon. Uudella kierroksella katto on taas ehjä.
  Avoimissa ajoneuvoissa pää on yhä suojattava.
- **Aloitusraha**: jokainen pelaaja saa 1 000 kolikkoa.
- **Ilmalennot** tuovat kolikoita joka kentässä: noin puolen sekunnin hypystä 15, sekunnin hypystä 30. Kuussa ja muissa kevyen painovoiman
  kentissä lennon pitää olla pidempi.
- **Volttikerroin**: jokainen voltti antaa 25 kolikkoa × kerroin, ja kerroin nousee voltti
  voltilta (enintään x6). Kerroin säilyy, jos teet seuraavan voltin 4,5 s:n kuluessa
  laskeutumisesta. Kuussa MX-pyörällä kerroin nousee helposti!
- **Autotalli**: 21 ajoneuvoa ja jokaiselle 4 päivitystä (moottori, jousitus, renkaat, tankki).
  Rakettiautossa on rakettimoottori, joka työntää kaasulla eteenpäin. Höyryjunassa on veturi
  ja kaksi nivelöityä matkustajavaunua.
- **18 kenttää**, joilla on omat erikoisuutensa:
  Niitty, Aavikko, Tunturi (liukas), Vuoristo (jyrkkä), Kuu (matala painovoima),
  Valtatie (asfaltti ja hyppyrit), Kaivos (katto – pää ei saa osua!), Suo (muta hidastaa),
  Mars (kevyt painovoima), Tulivuori (hyppää laavakuoppien yli), Vuoristorata (kiskot ja aallot),
  Yöajo (vain ajovalot näkyvät), Jäätikkö (lähes nolla pito), Metsä (juurakkoinen polku),
  Viidakko (riippusiltoja jokien yli – 3D:ssä pitää osua sillalle), Kaupunki yöllä (hypyt katolta katolle),
  Järven jää (tumma, säröinen jää pettää, jos ajat hitaasti tai pysähdyt) ja Karkkimaa (hyytelömäet pomppauttavat ilmaan).
- **Vaihteleva sää** useimmissa kentissä 450 metrin jälkeen: sade ja lumimyrsky vievät pitoa, sumu ja hiekkamyrsky
  näkyvyyttä. Sää on kaikilla pelaajilla samassa kohdassa rataa.
- Isäntä voi valita päivityssäännön: omat päivitykset, ei päivityksiä tai kaikki täysillä
  (reilu kisa).

**Palkinnot:** kierroksen kolme parasta saa 300 / 150 / 75 kolikkoa ja voittaja pokaalin 🏆
(vain jos ajoi vähintään 100 m tai pääsi maaliin). Pokaaleista saa lisäpalkintoja:
5 → 1 000, 10 → 5 000, 25 → 15 000, 50 → 30 000 ja 100 → 60 000 kolikkoa.
Vaikeammissa kentissä kolikot ovat arvokkaampia (x1,2–x1,5).

Pelaajien kolikot, ajoneuvot, pokaalit ja ennätykset tallentuvat nimen perusteella tiedostoon
`data/profiles.json` palvelinkoneelle.

Jos puhelin lukittuu tai WLAN katkeaa, peli liittyy itsestään takaisin.

## Asetukset ⚙

Aulan yläkulmasta tai pelin valikosta: taustamusiikki ja äänitehosteet (päälle/pois ja
voimakkuus), värinä, polkimien koko, grafiikan laatu (kevyt tila vanhoille puhelimille),
ruudun ohjeet sekä nimen ja värin vaihto. Nimeä vaihdettaessa rahat, ajoneuvot ja ennätykset
siirtyvät uudelle nimelle. Asetukset tallentuvat kunkin puhelimen omaan selaimeen.

## Näppäimet tietokoneella

2D: → / D = kaasu, ← / A = jarru / peruutus. 3D: katso yllä. Molemmissa: Esc = valikko, M = kaikki äänet päälle/pois

## Tiedostot

- `server.js` – käynnistin: pitää palvelimen päällä ja käynnistää sen uudelleen päivityksen jälkeen
- `update.js` – automaattinen päivitys GitHubista
- `game-server.js` – palvelin (HTTP/HTTPS + WebSocket samassa portissa, ei ulkoisia riippuvuuksia)
- `cert.js` – https-varmenteen teko (tallentuu tiedostoon `data/cert.json`)
- `public/` – itse peli (HTML5 canvas)
  - `shared/data.js` – kentät, ajoneuvot ja päivitykset (näitä on helppo säätää)
  - `js/world.js` – maasto ja fysiikka
  - `js/render.js` – 2D-grafiikka
  - `js/track3d.js` – 3D-rata: mutkat, kaistat, ohjaus ja luisu
  - `js/view3d.js` – 3D-näkymä: kamera, autot, taivas, valot ja laadun säätö
  - `js/chunk3d.js` – 3D-radan maasto ja maisema (kenttien 3D-värit: taulukko `S3`), `js/chunkworker.js` rakentaa sen taustasäikeessä
  - `js/models3d.js` – 3D-mallit: ajoneuvot, esteet, puut
  - `js/gl3.js` – pieni WebGL-moottori
  - `shared/tune.js`, `js/paint3d.js`, `js/paint2d.js` – tuunaukset
  - `shared/hazards.js`, `js/hazards*.js` – matkan varrella ilmestyvät esteet
  - `js/weather.js` – sateen, lumen ja sumun piirto
  - `js/itemplay.js`, `js/items.js`, `shared/items.js` – esineet radalla; `shared/cup.js` – cup ja joukkueet
  - `js/main.js` – käyttöliittymä, verkko ja pelilogiikka

## Ylläpito: kolikoiden antaminen

Palvelinkoneen selaimessa (toimii vain palvelinkoneelta):

    http://localhost:8080/api/admin/coins?name=Aulis&add=5000

Negatiivinen summa vähentää kolikoita. Pelaaja näkee muutoksen heti.
