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

## Peli

- **Pisin matka**: aja niin pitkälle kuin pääset. Kierros päättyy, kun kaadut (pää osuu maahan)
  tai bensa loppuu.
- **Kisa maaliin**: ensimmäinen maalissa voittaa. Kaatuessa palaat edelliselle 100 metrin
  tarkistuspisteelle.
- Kerää **kolikoita** ja **bensakanistereita**. Ilmassa kaasu kallistaa taaksepäin ja jarru eteenpäin.
- **Volttikerroin**: jokainen voltti antaa 25 kolikkoa × kerroin, ja kerroin nousee voltti
  voltilta (enintään x6). Kerroin säilyy, jos teet seuraavan voltin 4,5 s:n kuluessa
  laskeutumisesta. Kuussa MX-pyörällä kerroin nousee helposti!
- **Autotalli**: 21 ajoneuvoa ja jokaiselle 4 päivitystä (moottori, jousitus, renkaat, tankki).
  Rakettiautossa on rakettimoottori, joka työntää kaasulla eteenpäin. Höyryjunassa on veturi
  ja kaksi nivelöityä matkustajavaunua.
- **14 kenttää**, joilla on omat erikoisuutensa:
  Niitty, Aavikko, Tunturi (liukas), Vuoristo (jyrkkä), Kuu (matala painovoima),
  Valtatie (asfaltti ja hyppyrit), Kaivos (katto – pää ei saa osua!), Suo (muta hidastaa),
  Mars (kevyt painovoima), Tulivuori (hyppää laavakuoppien yli), Vuoristorata (kiskot ja aallot),
  Yöajo (vain ajovalot näkyvät), Jäätikkö (lähes nolla pito) ja Metsä (juurakkoinen polku).
- Isäntä voi valita päivityssäännön: omat päivitykset, ei päivityksiä tai kaikki täysillä
  (reilu kisa).

**Palkinnot:** kierroksen kolme parasta saa 300 / 150 / 75 kolikkoa ja voittaja pokaalin 🏆
(vain jos ajoi vähintään 100 m tai pääsi maaliin). Pokaaleista saa lisäpalkintoja:
5 → 1 000, 10 → 5 000, 25 → 15 000, 50 → 30 000 ja 100 → 60 000 kolikkoa.
Vaikeammissa kentissä kolikot ovat arvokkaampia (x1,2–x1,5).

Pelaajien kolikot, ajoneuvot, pokaalit ja ennätykset tallentuvat nimen perusteella tiedostoon
`data/profiles.json` palvelinkoneelle.

## Asetukset ⚙

Aulan yläkulmasta tai pelin valikosta: taustamusiikki ja äänitehosteet (päälle/pois ja
voimakkuus), värinä, polkimien koko, grafiikan laatu (kevyt tila vanhoille puhelimille),
ruudun ohjeet sekä nimen ja värin vaihto. Nimeä vaihdettaessa rahat, ajoneuvot ja ennätykset
siirtyvät uudelle nimelle. Asetukset tallentuvat kunkin puhelimen omaan selaimeen.

## Näppäimet tietokoneella

→ / D = kaasu, ← / A = jarru / peruutus, Esc = valikko, M = kaikki äänet päälle/pois

## Tiedostot

- `server.js` – palvelin (HTTP + WebSocket, ei ulkoisia riippuvuuksia)
- `public/` – itse peli (HTML5 canvas)
  - `shared/data.js` – kentät, ajoneuvot ja päivitykset (näitä on helppo säätää)
  - `js/world.js` – maasto ja fysiikka
  - `js/render.js` – grafiikka
  - `js/main.js` – käyttöliittymä, verkko ja pelilogiikka

## Ylläpito: kolikoiden antaminen

Palvelinkoneen selaimessa (toimii vain palvelinkoneelta):

    http://localhost:8080/api/admin/coins?name=Aulis&add=5000

Negatiivinen summa vähentää kolikoita. Pelaaja näkee muutoksen heti.
