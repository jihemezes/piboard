<!--
  PiBoard - WHATSNEW.md
  Les NOUVEAUTES telles qu'elles sont presentees DANS l'application
  (Aide -> Nouveautes), et non le journal technique.

  POURQUOI CE FICHIER EXISTE A COTE DE CHANGELOG.md. Le changelog
  s'adresse a qui developpe : il porte les correctifs, les details
  d'implementation et les notes de test, et une version qui ne corrige
  qu'un bug y a toute sa place. La personne qui utilise PiBoard, elle,
  veut savoir ce que l'application sait faire de plus -- pas qu'un
  en-tete HTTP a ete corrige. Filtrer le changelog automatiquement ne
  marche pas : la difference entre une correction et une fonctionnalite
  est une question de sens, pas de forme. D'ou ce fichier, ecrit pour
  etre lu.

  REGLE D'ECRITURE. Une entree par version qui APPORTE ou MODIFIE une
  fonctionnalite. Une version qui ne corrige que des bugs n'y figure
  pas du tout. On parle de ce que la fonction permet, jamais de la
  facon dont elle est faite.

  FORMAT. Comme CHANGELOG.md : un titre `## <version>`, le bloc
  francais, une ligne `---`, le bloc anglais. La date est facultative
  et s'ecrit `## <version> - AAAA-MM-JJ` ; `node tools/whatsnew-dates.js`
  la renseigne depuis les etiquettes git du depot.

  What's new as shown IN the app (Help -> What's new), as opposed to
  the technical log. One entry per version that ADDS or CHANGES a
  feature; fix-only versions do not appear at all. Same bilingual
  format as CHANGELOG.md; the date is optional and filled in by
  tools/whatsnew-dates.js from the repository's git tags.
-->

# Nouveautes / What's new

## 1.190.1

**Écran de hacker : la composition fonctionne**

En mode édition, les composants se déplacent, se redimensionnent et se règlent enfin, et la barre « ＋ Composant »
répond. Le code affiché ressemble davantage à du pentest, en 11 langages au choix.

---

**Hacker screen: composing works**

In edit mode, components can now be moved, resized and set up, and the "＋ Component" bar responds. The displayed
code looks more like pentesting, in 11 languages of your choice.

## 1.190.0

**Écran de hacker : composez votre propre écran**

L'écran de hacker se compose maintenant à la main : en mode édition, ajoutez des fenêtres parmi 29 composants
(Wireshark, Nmap, BloodHound, Hashcat, Mimikatz, Splunk, carte du monde, radar, horloges…), posez-les où vous voulez,
superposez-les, donnez à chacune sa couleur, sa vitesse et ses options, animée ou figée. Choisissez un fond, réglez
la fréquence des « ACCESS GRANTED », ou partez d'une disposition toute faite comme « Salle de crise SOC ».

---

**Hacker screen: compose your own screen**

The hacker screen is now composed by hand: in edit mode, add windows from 29 components (Wireshark, Nmap,
BloodHound, Hashcat, Mimikatz, Splunk, world map, radar, clocks…), place them anywhere, overlap them, give each one
its colour, speed and options, animated or frozen. Pick a background, set how often "ACCESS GRANTED" shows up, or
start from a ready-made layout such as "SOC war room".

## 1.189.0

**Écran de hacker : faites-vous votre film**

Une nouvelle tuile transforme PiBoard en faux écran de hacker : terminaux qui s'ouvrent et se chevauchent, code qui
s'écrit tout seul, logiciels à titre en ASCII art, carte du monde, radar et « ACCESS GRANTED » qui clignote. Tout est
inventé. Son bouton clavier ouvre le « hacker typer » : tapez n'importe quoi, vous codez comme au cinéma. Et
PiBoard peut maintenant s'endormir quand vous ne l'utilisez plus, même si vous travaillez sur un autre écran — en
écran de hacker, bien sûr.

---

**Hacker screen: make your own movie**

A new tile turns PiBoard into a fake hacker screen: terminals opening and overlapping, code typing itself, software
with ASCII-art titles, a world map, radar and a flashing "ACCESS GRANTED". Everything is made up. Its keyboard
button opens the "hacker typer": type anything, you code like in the movies. And PiBoard can now fall asleep when
you stop using it, even while you work on another screen — as a hacker screen, of course.

## 1.188.0

**Avions : plusieurs réseaux à la fois**

Les tuiles Avions en vue et Carte météo & avions interrogent maintenant quatre réseaux gratuits ensemble
(adsb.lol, adsb.fi, airplanes.live, ADSB One) et fusionnent les avions sans doublon : plus d'appareils, positions
plus fraîches. Ajoutez FlyItalyADSB avec une clé gratuite, OpenSky à la demande d'un bouton sur la carte, ou votre
propre récepteur. Une pastille par réseau montre lequel répond, et chaque avion indique par qui il a été vu.

---

**Aircraft: several networks at once**

The Planes Overhead and Weather & aircraft map tiles now query four free networks together (adsb.lol, adsb.fi,
airplanes.live, ADSB One) and merge aircraft without duplicates: more aircraft, fresher positions. Add FlyItalyADSB
with a free key, OpenSky on demand with a button on the map, or your own receiver. One dot per network shows which
one answers, and each aircraft says which networks saw it.

## 1.187.0

**Formule 1 et MotoGP : les classements sur deux ou trois colonnes**

Quand une carte de séance, de grille, de résultats ou de championnat est trop haute pour sa place mais assez large,
le classement se répartit sur deux ou trois colonnes (P1 à P11 à gauche, la suite à droite) sans rien perdre des
temps ni des écarts. En qualifications, un trait pointillé marque les éliminés de Q1 et Q2.

---

**Formula 1 and MotoGP: standings on two or three columns**

When a session, grid, results or championship card is too tall for its space but wide enough, the standings spread
over two or three columns (P1 to P11 on the left, the rest on the right) without losing any times or gaps. In
qualifying, a dotted line marks those knocked out in Q1 and Q2.

## 1.186.0

**Carte météo & avions : la pluie, le vent et les avions sur une seule carte**

Une nouvelle tuile réunit le radar de pluie, les flèches de vent et les avions en vol : trois boutons sur la carte
affichent ou masquent chaque couche. Un bandeau vous prévient quand la pluie arrive sur votre ville, la vue peut
être verrouillée comme sur la carte de trafic, et les avions se filtrent par altitude, au sol, militaires ou
hélicoptères (ces filtres arrivent aussi dans la tuile Avions en vue). Les tuiles Radar météo et Avions en vue
restent disponibles.

---

**Weather & aircraft map: rain, wind and aircraft on one map**

A new tile brings together the rain radar, wind arrows and aircraft in flight: three buttons on the map show or
hide each layer. A banner warns you when rain is coming to your city, the view can be locked as on the traffic
map, and aircraft can be filtered by altitude, on the ground, military or helicopters (these filters also come to
the Planes Overhead tile). The Weather Radar and Planes Overhead tiles remain available.

## 1.185.0

**PiBoard démarre même quand son port est pris**

Si le port 8090 est déjà utilisé ou réservé par Windows (après une mise à jour, avec Hyper-V, WSL ou Docker),
PiBoard ne s'arrête plus sur une erreur : il essaie les ports suivants puis un port libre, et le signale dans
Réglages → Mises à jour et projet → Serveur interne, où vous pouvez aussi choisir votre port préféré.

---

**PiBoard starts even when its port is taken**

If port 8090 is already in use or reserved by Windows (after an update, with Hyper-V, WSL or Docker), PiBoard no
longer stops on an error: it tries the following ports then a free one, and says so in Settings → Updates and
project → Internal server, where you can also choose your preferred port.

## 1.184.0

**Courriel : votre NAS Synology et vos serveurs maison**

La tuile Courriel sait maintenant lire un serveur dont le certificat n'est reconnu par personne, comme le Mail
Server d'un NAS Synology : choisissez « Faire confiance au certificat de ce serveur », la connexion reste chiffrée
et PiBoard vous prévient si ce certificat change. Un bouton « Tester la connexion » dit étape par étape ce qui
marche et ce qui coince, et la tuile affiche enfin la vraie cause d'un échec. Jusqu'à 50 messages affichés.

---

**Mail: your Synology NAS and home servers**

The Mail tile can now read a server whose certificate nobody recognises, such as a Synology NAS's Mail Server:
choose "Trust this server's certificate", the connection stays encrypted and PiBoard warns you if that
certificate changes. A "Test the connection" button tells step by step what works and what does not, and the
tile finally shows the real cause of a failure. Up to 50 messages shown.

## 1.183.0

**Analyse réseau : « Identifier » vos appareils mystères**

« Espressif », « Tuya », « OVERKIZ »… Le nouveau bouton 🔎 Identifier interroge l'appareil sur le réseau local
(noms, ports, page web, API Shelly ou Tasmota, annonces UPnP) et vous propose son type, son modèle et un nom,
avec les indices qui l'ont mis sur la piste. Un clic applique la proposition à la fiche, et un autre bouton
identifie d'un coup tous les appareils encore sans type. PiBoard retient vos corrections pour les appareils
semblables.

---

**Network scan: "Identify" your mystery devices**

"Espressif", "Tuya", "OVERKIZ"… The new 🔎 Identify button queries the device on the local network (names,
ports, web page, Shelly or Tasmota API, UPnP announcements) and proposes its type, model and a name, with the
clues that led there. One click applies the proposal to the record, and another button identifies every
device still without a type at once. PiBoard remembers your corrections for similar devices.

## 1.182.0

**Analyse réseau : bien plus de types d'appareils**

La fiche d'un appareil propose maintenant 33 types, chacun avec son icône : climatisation, prise connectée,
éclairage, montre connectée, robot aspirateur, thermostat, volet, serrure, sonnette, alarme, électroménager,
borne de recharge, imprimante 3D, assistant vocal et bien d'autres.

---

**Network scan: many more device types**

A device's record now offers 33 types, each with its icon: air conditioning, smart plug, lighting, smartwatch,
robot vacuum, thermostat, shutter, lock, doorbell, alarm, household appliance, charging point, 3D printer,
voice assistant and many more.

## 1.181.0

**Analyse réseau : un vrai référentiel de vos appareils, partagé entre vos PiBoard**

La tuile Analyse réseau construit désormais un **référentiel** : chaque mémorisation enrichit une fiche par
appareil, sans jamais oublier ceux qui étaient éteints ce jour-là. Chaque fiche peut recevoir un **type** (avec
son icône), un **propriétaire**, des **notes** et la mention **de confiance**, et indique où et quand l'appareil a
été vu. Le **réseau** est reconnu par sa box : deux réseaux identiques en apparence restent distincts. Enfin,
exportez le référentiel d'un PiBoard et **fusionnez-le** sur un autre : un écran vous montre ce qui arrive et
vous laisse trancher les conflits. Vos noms déjà saisis sont conservés. Et PiBoard **démarre plus vite**.

---

**Network scan: a real registry of your devices, shared between your PiBoards**

The Network scan tile now builds a **registry**: each memorization enriches one record per device, never
forgetting the ones that were off that day. Each record can get a **type** (with its icon), an **owner**,
**notes** and the **trusted** mark, and tells where and when the device was seen. The **network** is recognised
by its router: two networks that look identical stay distinct. And export a PiBoard's registry and **merge it**
on another: a screen shows what comes in and lets you settle conflicts. The names you already typed are kept.
And PiBoard **starts faster**.

## 1.180.0

**Raspberry Pi : une icône pour relancer PiBoard**

Après « Revenir au bureau », plus besoin de redémarrer le Pi : double-cliquez sur l'icône **PiBoard** du
bureau (ou choisissez PiBoard dans le menu des applications). Elle relance complètement PiBoard, serveur
compris, et rouvre le tableau en plein écran. L'icône est créée automatiquement.

---

**Raspberry Pi: an icon to relaunch PiBoard**

After "Return to the desktop", no need to reboot the Pi any more: double-click the **PiBoard** icon on the
desktop (or pick PiBoard in the applications menu). It fully relaunches PiBoard, server included, and
reopens the dashboard full screen. The icon is created automatically.

## 1.179.0

**Mises à jour : plus d'attente juste après une publication**

Quand une nouvelle version vient de sortir mais que son paquet pour votre système (Mac surtout) est encore en
construction, l'application de bureau vous propose désormais la **version la plus récente déjà prête** au lieu
de vous demander de réessayer plus tard.

---

**Updates: no more waiting right after a release**

When a new version has just come out but its package for your system (the Mac above all) is still being
built, the desktop application now offers the **newest version already ready** instead of asking you to try
again later.

## 1.178.0

**État système : les adresses IPv6**

La tuile **État système** sait maintenant afficher vos adresses en **IPv6**, à côté ou à la place de l'IPv4 :
l'adresse globale de la machine, ses adresses temporaires, locale unique ou de lien local, le **préfixe
réseau**, l'**IPv6 publique** et une pastille **« IPv6 fonctionnel »**. Touchez une adresse pour la
**copier**, et masquez la fin des adresses publiques avant une capture d'écran.

---

**System status: IPv6 addresses**

The **System status** tile can now show your addresses in **IPv6**, alongside or instead of IPv4: the
machine's global address, its temporary, unique local or link-local addresses, the **network prefix**, the
**public IPv6** and an **"IPv6 working"** dot. Tap an address to **copy** it, and hide the end of public
addresses before a screenshot.

## 1.177.0

**Astronomie : les prochains lancements de fusées, et le direct en un geste**

La tuile **Astronomie** affiche maintenant les **prochains lancements** du monde entier : Ariane, Vega,
SpaceX, ULA, Rocket Lab… avec la date, l'état (Go, à confirmer, reporté), la mission et un **compte à
rebours**. Dès que la diffusion est publiée, un bouton **▶ Regarder** ouvre le direct sur YouTube (en QR code
sur le Raspberry Pi). Touchez un lancement pour tous les détails, retrouvez la **rediffusion** des derniers
tirs, filtrez par opérateur, marquez vos **favoris** et recevez une **alerte** (écran, son, téléphone) quelques
minutes avant le décollage.

---

**Astronomy: upcoming rocket launches, and the live stream in one tap**

The **Astronomy** tile now shows **upcoming launches** worldwide: Ariane, Vega, SpaceX, ULA, Rocket Lab…
with the date, status (Go, to be confirmed, on hold), mission and a **countdown**. As soon as the webcast is
published, a **▶ Watch** button opens the live stream on YouTube (as a QR code on the Raspberry Pi). Tap a
launch for every detail, find the **replay** of recent launches, filter by operator, mark your
**favourites** and get an **alert** (screen, sound, phone) a few minutes before lift-off.

## 1.176.0

**Flux RSS : partagez un article avec les moyens de votre système**

Un article vous plaît ? Touchez **⤴ Partager** dans la fenêtre de lecture, ou faites un **appui long**
(ou un clic droit) sur son titre. Sur Mac, le menu de partage du système propose **AirDrop**, **Messages**
et **Mail** ; partout, vous avez aussi le **courriel**, **WhatsApp**, **Telegram**, un **QR code** à
scanner, l'**envoi sur votre téléphone** par notification et la copie du lien. Sur le Raspberry Pi, les
liens s'affichent en QR code pour finir sur le téléphone. Nouveau aussi : une liste **« À lire »** pour
garder un article de côté.

---

**RSS feeds: share an article with your system's tools**

Like an article? Tap **⤴ Share** in the reading window, or **long-press** (or right-click) its title.
On a Mac the system share menu offers **AirDrop**, **Messages** and **Mail**; everywhere you also get
**email**, **WhatsApp**, **Telegram**, a **QR code** to scan, **sending to your phone** as a
notification and copying the link. On the Raspberry Pi, links show as a QR code to finish on the phone.
Also new: a **"To read"** list to keep an article aside.

## 1.175.0

**Analyse réseau : test de ports rapide, étendu ou complet**

Dans la fenêtre d'un appareil, choisissez l'**étendue** du test de ports : **Rapide** (36 ports courants,
2 secondes), **Étendue** (plus de 1 100 ports, une vingtaine de secondes) ou **Complète** (les 65 535 ports).
Une barre montre l'avancement, les ports ouverts apparaissent au fur et à mesure, et **Arrêter** interrompt
le test en gardant ce qui a déjà été trouvé.

---

**Network scan: quick, extended or full port test**

In a device's window, choose the port test **scope**: **Quick** (36 common ports, 2 seconds), **Extended**
(over 1,100 ports, about twenty seconds) or **Full** (all 65,535 ports). A bar shows progress, open ports
appear as they are found, and **Stop** interrupts the test while keeping what was already found.

## 1.174.0

**Analyse réseau : touchez un appareil pour le tester**

Dans la tuile **Analyse réseau**, touchez une ligne : une fenêtre s'ouvre pour cet appareil, avec ses
informations (IP, MAC, fabricant, type d'adresse) et une boîte à outils : **ping**, **ports ouverts** avec
le service reconnu, **traceroute**, **noms** (DNS, Bonjour, NetBIOS), **requête ARP**, **surveillance en
direct** avec courbe et alerte, accès à son **interface web**, **réveil réseau** (Wake-on-LAN) et copie de
l'IP ou de la MAC. Ces tests ne visent que votre réseau local.

---

**Network scan: tap a device to test it**

In the **Network scan** tile, tap a row: a window opens for that device, with its details (IP, MAC,
manufacturer, address type) and a toolbox: **ping**, **open ports** with the recognised service,
**traceroute**, **names** (DNS, Bonjour, NetBIOS), **ARP request**, **live monitoring** with chart and
alert, access to its **web interface**, **Wake-on-LAN** and copying the IP or MAC. These tests only
target your local network.

## 1.173.0

**Carte de trafic : un cadenas pour ne plus déplacer la carte par erreur**

Sous les boutons +/− de la carte, un petit **cadenas** discret **verrouille le zoom et la position** :
plus de glissement ni de molette accidentels, et les données continuent de se mettre à jour. Le verrou
est conservé après un redémarrage. Deux autres boutons : **revenir à la vue d'origine** et **mémoriser la
vue actuelle** comme vue d'origine. Un réglage permet aussi un **retour automatique** à cette vue après
quelques minutes si la carte déverrouillée a été déplacée.

---

**Traffic map: a padlock to stop moving the map by accident**

Under the map's +/− buttons, a small discreet **padlock** **locks zoom and position**: no more
accidental drags or wheel zooms, and the data keeps updating. The lock survives a restart. Two more
buttons: **back to the home view** and **memorize the current view** as the home view. A setting also
gives an **automatic return** to that view after a few minutes if the unlocked map was moved.

## 1.172.0

**Clic droit sur une tuile : un menu pour la modifier seule**

Avec la souris, un **clic droit sur une tuile** ouvre un menu qui ne concerne que cette tuile, sans
passer par le mode édition : **réglages**, **actualiser maintenant**, **déplacer ou redimensionner
cette tuile seule** (les autres restent en place), **plein écran**, **verrouiller** la tuile pour
qu'aucune autre ne puisse la pousser, **déplacer ou dupliquer** vers une autre page, et **supprimer**
(avec confirmation). Le clic droit habituel (copier, coller) reste disponible dans les champs, sur
les liens et le texte sélectionné, ou avec la touche Maj. Pas de menu en mode tactile.

---

**Right-click a tile: a menu to change it alone**

With a mouse, a **right-click on a tile** opens a menu that concerns that tile only, without going
through edit mode: **settings**, **refresh now**, **move or resize this tile alone** (the others
stay put), **full screen**, **lock** the tile so no other can push it, **move or duplicate** to
another page, and **remove** (with confirmation). The usual right-click (copy, paste) stays
available in fields, on links and selected text, or with the Shift key. No menu in touch mode.

## 1.171.1

**Flux RSS : les sites qui refusent PiBoard**

Un flux refusé par son site (erreur 403, comme actu.fr) peut maintenant être lu : dans les options
**⋯** du flux, cochez **« Se présenter comme un navigateur ordinaire »**. Cette case ne concerne
que ce flux ; les autres ne changent pas. Quand un flux échoue, l'avertissement indique aussi
le code de l'erreur.

---

**RSS feeds: sites that refuse PiBoard**

A feed refused by its site (error 403, like actu.fr) can now be read: in the feed's **⋯**
options, tick **"Present as a regular browser"**. This box applies to that feed only; the
others do not change. When a feed fails, the warning now also shows the error code.

## 1.171.0

**Flux RSS : jusqu'à 12 flux dans une seule tuile**

Dans la tuile **Flux RSS**, la liste de flux est maintenant **éditable** : ajoutez jusqu'à
**12 flux**, réordonnez-les, suspendez-en un sans le supprimer, donnez-lui un nom court et une
couleur. Vos trois flux actuels sont repris tels quels. En plus : des **groupes** (Actualités,
Tech, Sport…) avec pastilles de sélection ou rotation automatique, des **filtres par mots-clés**
pour garder ou masquer des articles, un **quota par flux** pour qu'un flux bavard n'écrase pas
les autres, la **suppression des doublons** entre flux, et un **avertissement** quand un flux
ne répond plus.

---

**RSS feeds: up to 12 feeds in a single tile**

In the **RSS feed** tile, the feed list is now **editable**: add up to **12 feeds**, reorder
them, pause one without deleting it, give it a short name and a colour. Your current three
feeds carry over unchanged. Also: **groups** (News, Tech, Sport…) with selector pills or
automatic rotation, **keyword filters** to keep or hide articles, a **per-feed quota** so a
chatty feed does not drown the others, **duplicate removal** between feeds, and a **warning**
when a feed stops answering.

## 1.170.0

**Soyez prévenu quand un nouvel appareil arrive sur votre réseau**

Dans la tuile **Analyse réseau**, touchez **« Mémoriser les hôtes »** quand tout est normal :
les appareils présents deviennent votre **référence**. Dès qu'un inconnu apparaît, il reçoit
une pastille **NOUVEAU** et un bandeau rouge le signale ; vous pouvez le **reconnaître** d'un
geste. Vous choisissez l'alerte : **écran qui clignote**, **son**, et/ou **notification**
sur votre téléphone (ntfy, Home Assistant, SMS Free Mobile…), envoyée une seule fois même si
plusieurs écrans affichent la tuile. Les téléphones à adresse Wi-Fi privée sont repérés pour
éviter les fausses alertes. En plus : un **journal** des arrivées et départs, l'alerte quand
un appareil connu **change d'adresse ou de nom**, et l'alerte quand une caméra ou un NAS
**disparaît trop longtemps**.

---

**Get warned when a new device joins your network**

In the **Network scan** tile, tap **"Memorize hosts"** when everything is normal: the devices
present become your **reference**. As soon as a stranger shows up, it gets a **NEW** badge and
a red banner points it out; you can **acknowledge** it in one tap. You choose the alert:
**flashing screen**, **sound**, and/or a **notification** on your phone (ntfy, Home Assistant,
Free Mobile SMS…), sent only once even if several screens display the tile. Phones using a
private Wi-Fi address are flagged to avoid false alarms. Also: a **log** of arrivals and
departures, an alert when a known device **changes address or name**, and an alert when a
camera or NAS **disappears for too long**.

## 1.169.0

**Une couleur par source dans la tuile Flux RSS**

Quand la tuile réunit plusieurs flux, l'étiquette de chaque source a maintenant **sa propre
couleur**, automatique par défaut, pour reconnaître d'un coup d'œil d'où vient un article.
Dans les réglages, chaque flux propose une **palette de couleurs** (ou une couleur libre) ;
le texte de l'étiquette reste toujours lisible. Une fine barre de la même couleur longe chaque
article, et la fenêtre de lecture reprend la pastille de la source.

---

**One colour per source in the RSS tile**

When the tile combines several feeds, each source's tag now has **its own colour**, automatic
by default, so you can tell at a glance where an article comes from. In the settings each feed
offers a **colour palette** (or a free colour); the tag's text always stays readable. A thin
bar in the same colour runs along each article, and the reading window shows the source pill.

## 1.168.0

**Choisissez précisément vos photos Mac**

Dans la tuile **Diaporama** (source « Photothèque Photos ») et dans l'**écran de veille**,
le bouton **« Choisir dans la photothèque… »** ouvre une fenêtre de sélection. Cochez des
**albums entiers** dans une liste : ils se mettent à jour tout seuls quand vous y ajoutez des
photos. Cochez des photos une à une, ou **décochez** celles que vous ne voulez pas dans un
album : « tout l'album sauf… ». Un compteur indique combien de photos sont retenues, et rien
n'est copié ni modifié dans Photos.

---

**Pick exactly the Mac photos you want**

In the **Slideshow** tile ("Photos library" source) and in the **screen saver**, the
**"Choose in the library…"** button opens a selection window. Tick **whole albums** from a
list: they update by themselves when you add photos to them. Tick photos one by one, or
**untick** the ones you do not want inside an album: "the whole album except…". A counter says
how many photos are kept, and nothing is copied or changed in Photos.

## 1.167.0

**Choisir un dossier ou une photothèque, sans rien taper**

Partout où PiBoard demande un dossier ou une photothèque (diaporama, écran de veille,
enregistrement TV…), le bouton **« Parcourir… »** ouvre maintenant le **Finder** sur Mac,
l'**Explorateur** sous Windows, le sélecteur de fichiers sous Linux. Sur un Raspberry Pi
ou dans un navigateur, l'explorateur de PiBoard prend le relais : gros boutons tactiles,
**raccourcis** (Images, clés USB, photothèques trouvées), **aperçu des images** du dossier,
et il se rouvre là où vous l'aviez laissé.

---

**Pick a folder or a library without typing anything**

Wherever PiBoard asks for a folder or a library (slideshow, screen saver, TV recording…),
the **"Browse…"** button now opens the **Finder** on Mac, **File Explorer** on Windows and
the file chooser on Linux. On a Raspberry Pi or in a browser, PiBoard's own browser takes
over: big touch-friendly buttons, **shortcuts** (Pictures, USB keys, detected libraries),
a **preview of the folder's images**, and it reopens where you left it.

## 1.166.0

**Vos photos Mac dans PiBoard**

Sur un Mac, PiBoard sait maintenant lire votre **photothèque Photos**, sans jamais la modifier.
Le **diaporama** peut afficher toutes vos photos, vos **favoris**, les plus récentes ou
**un album**, en écartant les captures d'écran, en ne gardant que le paysage ou le portrait,
ou les grandes photos seulement. Et partout où l'on choisit une image (fond de page, logo,
écran de veille), le bouton **« Photos (Mac)… »** de la bibliothèque permet de **cocher des
photos** et de les **importer** dans PiBoard. Les photos HEIC de l'iPhone sont converties
automatiquement.

---

**Your Mac's photos in PiBoard**

On a Mac, PiBoard can now read your **Photos library**, without ever modifying it. The
**slideshow** can show all your photos, your **favourites**, the most recent ones or **one
album**, leaving out screenshots, keeping only landscape or portrait, or only large photos.
And everywhere an image is picked (page background, logo, screen saver), the library's
**"Photos (Mac)…"** button lets you **tick photos** and **import** them into PiBoard. iPhone
HEIC photos are converted automatically.

## 1.165.0

**Écran tactile : enfin des réglages utilisables au doigt**

Sur le Raspberry Pi, les réglages numériques (par exemple le nombre de pilotes affichés)
étaient impossibles à modifier : les flèches étaient trop petites. Un **pavé à grandes
touches** s'ouvre maintenant dès que vous touchez un nombre, une heure ou une date, avec
des boutons **−** et **+**, la plage autorisée et une validation de la valeur. Les curseurs,
les boutons du lecteur de chaînes, la barre du bloc-notes et les lignes de pages sont aussi
plus grands. Rien ne change à la souris ou au clavier.

---

**Touch screen: settings you can finally use with a finger**

On the Raspberry Pi, number settings (for example the number of drivers shown) could not be
changed: the arrows were too small. A **big-key pad** now opens as soon as you touch a number,
a time or a date, with **−** and **+** buttons, the allowed range and value checking.
Sliders, the channel player's buttons, the notes bar and the page rows are bigger too.
Nothing changes with a mouse or keyboard.

## 1.164.0

**Bloc-notes : le Markdown, en entier**

Collez une liste depuis un autre outil : les **« [ ] » deviennent de vraies cases à cocher**,
y compris dans les listes à puces ou numérotées et leurs sous-listes. La tuile comprend aussi
les titres, le code, les citations, les séparateurs et les **tableaux**. Les liens et les
images restent du texte. Un bouton **?** dans la barre d'édition rappelle les syntaxes, et un
réglage permet de revenir à l'ancien rendu.

---

**Notes: full Markdown**

Paste a list from another tool: the **"[ ]" turn into real checkboxes**, including inside
bulleted or numbered lists and their sub-lists. The tile also understands headings, code,
quotes, separators and **tables**. Links and images stay plain text. A **?** button in the
editing bar recalls the syntax, and a setting returns to the former rendering.

## 1.163.0

**Chaînes TV : rien que l'image**

Pendant la lecture d'une chaîne, d'un film ou d'un épisode, le cadre de la tuile, sa barre
de titre et les boutons s'effacent au bout de 3 secondes, et le curseur aussi : il ne reste
que la vidéo. Passez la souris sur la tuile, touchez-la ou appuyez sur une touche, et tout
réapparaît, avec le nom de la chaîne. Un réglage permet de revenir à l'affichage habituel.

---

**TV channels: just the picture**

While a channel, movie or episode plays, the tile's frame, title bar and buttons fade away
after 3 seconds, and so does the cursor: only the video is left. Move the mouse over the
tile, touch it or press a key, and everything comes back, with the channel name. A setting
lets you return to the usual display.

## 1.162.0

**Formule 1 : une jolie carte quand il n'y a pas de sprint**

Quand une séance n'existe pas ce week-end — pas de course sprint, ou pas d'essais 2 et 3
sur un week-end sprint — la carte ne se contente plus d'une phrase : elle reste en place
avec un **damier aux ondulations discrètes**, un court message et l'annonce du **prochain
week-end sprint** de la saison. Le texte suit le thème, ou la couleur de votre choix.

---

**Formula 1: a nicer card when there is no sprint**

When a session does not exist this weekend — no sprint race, or no practice 2 and 3 on a
sprint weekend — the card no longer settles for one sentence: it stays in place with a
**chequered flag and gentle ripples**, a short message and the season's **next sprint
weekend**. The text follows the theme, or the colour of your choice.

## 1.161.0

**Réorganisez vos pages, et suivez tout le week-end de Grand Prix**

Dans Réglages → Disposition, vous pouvez maintenant **changer l'ordre de vos pages**
(flèches ▲ ▼ ou glisser-déposer) et **dupliquer une page** avec ses tuiles. La page 1
reste en tête. Les tuiles **Formule 1** et **MotoGP** gagnent des cartes pour les
**essais libres, les qualifications, la course sprint et la grille de départ** : elles
montrent le week-end en cours (sinon le dernier Grand Prix), mettent en évidence votre
**pilote ou équipe favoris**, affichent le **pneu du meilleur tour** (F1) et un badge
**EN DIRECT** pendant une séance. Ces cartes sont décochées par défaut ; la disposition
« Séances » les range pour vous.

---

**Reorder your pages, and follow the whole Grand Prix weekend**

In Settings → Layout you can now **change the order of your pages** (▲ ▼ arrows or
drag and drop) and **duplicate a page** with its tiles. Page 1 stays first. The
**Formula 1** and **MotoGP** tiles gain cards for **free practice, qualifying, the
sprint race and the starting grid**: they show the current weekend (otherwise the last
Grand Prix), highlight your **favourite driver or team**, show the **tyre of the best
lap** (F1) and a **LIVE** badge during a session. These cards are off by default; the
"Sessions" layout arranges them for you.

## 1.160.0

**Chaînes TV : connectez-vous avec votre abonnement**

La tuile Chaînes TV accepte désormais un compte d'abonnement tel que votre fournisseur
vous le donne : **adresse du serveur, identifiant et mot de passe** (le système Xtream).
Choisissez « Serveur Xtream » dans les réglages, puis remplissez les trois champs : le
**mot de passe est conservé chiffré**, jamais affiché ni enregistré avec les réglages.
Un bouton **Tester la connexion** vérifie le tout et affiche l'état de l'abonnement
(date d'expiration, connexions utilisées). Vous retrouvez le **direct, les films et les
séries**, par catégories — que vous pouvez **masquer** ou **placer en premier** avec
quelques mots-clés. Si la connexion échoue, la tuile dit **pourquoi** (mot de passe
refusé, abonnement expiré, serveur injoignable…). Et si vous n'avez qu'un lien du type
« get.php?username=… », collez-le : il est décomposé pour vous.

---

**TV channels: connect with your subscription**

The TV channels tile now accepts a subscription account the way your provider gives it
to you: **server address, username and password** (the Xtream system). Pick "Xtream
server" in the settings, then fill in the three fields: the **password is stored
encrypted**, never displayed nor saved with the settings. A **Test the connection**
button checks everything and shows the subscription's state (expiry date, connections
used). You find the **live channels, movies and series**, by category — which you can
**hide** or **put first** with a few keywords. If the connection fails, the tile says
**why** (password refused, subscription expired, server unreachable…). And if all you
have is a link like "get.php?username=…", paste it: it is split up for you.

## 1.159.0

**Les éléments cochés peuvent disparaître tout seuls**

Dans une liste à cocher du Bloc-notes, un élément fait ne reste plus forcément barré
pour toujours. Le nouveau **sablier** de la barre d'outils fait disparaître les
éléments cochés **aussitôt**, **à minuit**, ou **après un certain nombre d'heures ou
de jours** — et ce **note par note** : votre liste de courses se nettoie pendant que
votre pense-bête garde tout. Rien n'est perdu : les éléments disparus vont dans une
archive (« Terminées »), d'où on les remet dans la liste d'un geste, pendant 30 jours.
Deux petits plus : une **progression** « 5/8 faites » sous la note, et la possibilité
d'**estomper** les éléments cochés depuis plus d'une heure.

---

**Checked items can vanish by themselves**

In a Notes checklist, a finished item no longer has to stay struck through forever. The
new **hourglass** in the toolbar makes checked items disappear **at once**, **at
midnight**, or **after a number of hours or days** — **note by note**: your shopping list
tidies itself while your reminder keeps everything. Nothing is lost: vanished items go to
an archive ("Done"), from where you can put them back in the list in one tap, for 30
days. Two small extras: a **"5/8 done" progress** line under the note, and the option to
**fade** items checked for more than an hour.

## 1.158.0

**Des effets pour la tuile Texte**

La tuile Texte reprend les effets de la tuile Logo / Image : rotations 3D,
respiration, flottement, brillance, pulsation, miroir, rotation et opacité. Elle en
gagne qui n'ont de sens que pour un texte : **machine à écrire**, **arrivée des
lettres** une à une, **vague**, **dégradé qui glisse dans les lettres**, **bandeau
défilant** et **alternance de messages** (une ligne = un message). Côté style : **néon**
(fixe ou scintillant), **contour**, **texte creux** et **relief 3D**. Un titre peut
aussi être **tourné à 90°** pour remplir une tuile haute. Tout est désactivé par
défaut, et le texte garde sa taille automatique.

---

**Effects for the Text tile**

The Text tile now carries over the Logo / Image tile's effects: 3D spins, breathing,
floating, shine, glow, mirror, rotation and opacity. It also gains some that only make
sense for text: **typewriter**, letters **arriving one by one**, **wave**, a **gradient
sliding through the letters**, **scrolling banner** and **rotating messages** (one line =
one message). On the style side: **neon** (steady or flickering), **outline**, **hollow
text** and **3D relief**. A title can also be **turned 90°** to fill a tall tile. Everything
is off by default, and the text keeps its automatic size.

## 1.157.0

**Faire pivoter le tracé du circuit**

Le plan du circuit propose un réglage **Rotation du tracé** : *Normal*, *Pivoté
de 90°*, ou *Automatique*. En automatique, PiBoard choisit seul l'orientation qui
agrandit le plus le dessin dans le bloc, et la change quand vous redimensionnez
la tuile : un circuit tout en hauteur remplit un bloc haut, un circuit tout en
largeur un bloc large. Le dessin épouse désormais toute la forme du bloc, sans
bandes vides. Les noms de virages et la flèche de sens restent toujours droits.
Le réglage est disponible sur la tuile Plan du circuit et sur la carte « Plan du
circuit » des tuiles Formule 1 et MotoGP.

---

**Rotate the circuit outline**

The circuit map offers an **Outline rotation** setting: *Normal*, *Turned 90°*, or
*Automatic*. In automatic, PiBoard picks by itself the orientation that makes the
drawing largest in the block, and changes it when you resize the tile: a tall
circuit fills a tall block, a wide circuit a wide one. The drawing now follows
the whole shape of the block, with no empty bands. Corner names and the direction
arrow always stay upright. The setting is available on the Circuit map tile and on
the "Circuit map" card of the Formula 1 and MotoGP tiles.

## 1.156.0

**Des réglages rangés en familles, comme l'aide**

La fenêtre des réglages devient une page pleine : **Général, Apparence,
Disposition, Tactile et saisie, Écran de veille, Contenus et services, Mises à
jour et projet**. Une recherche retrouve un réglage par un mot (« relief »,
« clavier »…), un **?** sur chaque section ouvre l'aide qui la décrit, et le pied
de fenêtre garde **Enregistrer** et **Annuler** sous les yeux. Une pastille
**modifié** signale les familles dont les réglages ne sont pas enregistrés : on
change de famille sans rien perdre. Le numéro de version s'affiche en haut des
réglages **et de l'aide**, et le bouton Ko-fi reste à portée de main. PiBoard
rouvre sur la dernière famille consultée.

---

**Settings sorted into families, like the help**

The settings window becomes a full page: **General, Appearance, Layout, Touch and
input, Screen saver, Content and services, Updates and project**. A search finds a
setting from one word ("relief", "keyboard"…), a **?** on each section opens the
help describing it, and the footer keeps **Save** and **Cancel** in view. A
**modified** badge flags the families whose settings are not saved yet: switch
family without losing anything. The version number now shows at the top of the
settings **and of the help**, and the Ko-fi button stays within reach. PiBoard
reopens on the last family you looked at.

## 1.155.0

**Votre bibliothèque d'images, directement dans les réglages**

Réglages → Général → « Ouvrir la bibliothèque… » : ajoutez plusieurs images d'un
coup, déposez-les sur la fenêtre, ou collez l'adresse d'une image. Renommez-les,
rangez-les dans une autre section, utilisez-en une tout de suite comme fond de la
page affichée ou photo de l'écran de veille, rétablissez celles que vous aviez
masquées, et voyez la place qu'elles occupent.

---

**Your image library, right in the settings**

Settings → General → "Open the library…": add several images at once, drop them on
the window, or paste an image's web address. Rename them, file them under another
section, use one right away as the displayed page's background or as a screen saver
photo, restore the ones you had hidden, and see how much room they take.

## 1.154.0

**Envoyer une tuile sur une autre page**

Depuis les réglages d'une tuile, ou en la faisant glisser en mode édition sur la
barre de destinations qui apparaît en haut de l'écran : la tuile part sur une autre
page (ou dans un tiroir), avec tous ses réglages, et PiBoard vous y emmène. Vous
pouvez aussi la dupliquer, créer la page d'arrivée au passage, et annuler pendant
quelques secondes.

---

**Send a tile to another page**

From a tile's settings, or by dragging it in edit mode onto the bar of destinations
that appears at the top of the screen: the tile goes to another page (or a drawer)
with all its settings, and PiBoard takes you there. You can also duplicate it,
create the destination page on the way, and undo for a few seconds.

## 1.153.0

**Votre logo dans les tuiles Formule 1 et MotoGP**

Un bloc Logo, en option, accueille le logo que vous téléversez, avec recadrage,
rotation et animations comme la tuile Logo / Image. Transparent par défaut, il se
pose sur le thème de la tuile.

---

**Your logo in the Formula 1 and MotoGP tiles**

An optional Logo block holds the logo you upload, with cropping, rotation and
animations like the Logo / Image tile. Transparent by default, it sits on the tile's
theme.

## 1.152.0

**Un thème rien que pour la tuile Formule 1 ou MotoGP**

Ces deux tuiles peuvent prendre n'importe quel thème de PiBoard, indépendamment de la
page : cadre, barre de titre et contenu, avec la bascule jour/nuit quand le thème la
propose. Le style des cartes reste disponible par-dessus.

---

**A theme just for the Formula 1 or MotoGP tile**

These two tiles can take any PiBoard theme, independently of the page: frame, title
bar and content, with the day/night switch when the theme offers it. The card style
remains available on top.

## 1.151.0

**Disposez vous-même les tableaux de la tuile Formule 1**

En mode édition, chaque tableau de la tuile Formule 1 se déplace et se
redimensionne à la souris ou au doigt, à l'intérieur de la tuile. Des dispositions
prêtes, un bouton pour revenir à celle par défaut, le copier-coller d'une tuile à
l'autre, et une disposition à part pour les week-ends de course. Le texte s'ajuste
à la taille de chaque bloc, et un nouveau bloc montre le plan du circuit du
week-end avec le compte à rebours de la prochaine séance.

**Nouvelle tuile MotoGP**

Le même tableau de bord pour le MotoGP : prochaine manche, programme, classements
pilotes et équipes, derniers résultats de la course ou du sprint, météo des séances
et plan du circuit, disposés comme vous voulez.

---

**Arrange the Formula 1 tile's tables yourself**

In edit mode, each table of the Formula 1 tile moves and resizes with the mouse or a
finger, inside the tile. Ready-made layouts, a button to return to the default one,
copy-paste between tiles, and a separate layout for race weekends. Text fits the
size of each block, and a new block shows the weekend's circuit map with the next
session's countdown.

**New MotoGP tile**

The same dashboard for MotoGP: next round, timetable, rider and team standings,
last race or sprint results, session weather and the circuit map, arranged as you
like.

## 1.150.0

**Des logos qui s'animent**

La tuile Logo / Image peut animer son image : rotation autour d'un axe central
(comme une pièce de monnaie), respiration, flottement, brillance qui traverse ou
pulsation lumineuse. Durée, sens, perspective 3D et pause au survol sont réglables.

---

**Logos that move**

The Logo / Image tile can animate its image: rotation around a central axis (like a
coin), breathing, floating, a sweeping glint or a pulsing glow. Duration, direction,
3D perspective and pause on hover are adjustable.

## 1.149.0

**Changer de page d'un geste de la souris ou du trackpad**

En mode tableau de bord, un glissement latéral du trackpad ou de la Magic Mouse, la
molette inclinable, ou les boutons latéraux de la souris font passer à la page
précédente ou suivante. Un geste change d'une page, dans le sens naturel du tactile
(inversable dans les réglages).

---

**Change page with a mouse or trackpad gesture**

In dashboard mode, a sideways swipe on the trackpad or Magic Mouse, the tilt wheel, or
the mouse's side buttons move to the previous or next page. One gesture changes one
page, in the natural touchscreen direction (reversible in settings).

## 1.148.2

**Plusieurs équipes en valeur dans les classements**

Dans la tuile Classement, on peut maintenant mettre en valeur plusieurs équipes ou
sportifs en les séparant par des virgules ou des points-virgules. Le filtre de la
tuile Scores sportifs accepte aussi plusieurs noms.

---

**Highlight several teams in standings**

In the Standings tile you can now highlight several teams or athletes, separated by
commas or semicolons. The Live scores tile's team filter also accepts several names.

## 1.148.0

**Du relief pour vos tuiles**

Une nouvelle option donne de la profondeur au tableau : ombres en couches, bord
éclairé, lumière réglable, tuiles qui se soulèvent au survol ou au toucher, et
verre dépoli en option. Réglage général (désactivé par défaut) et réglage par
tuile dans la section Apparence.

---

**Relief for your tiles**

A new option gives the board depth: layered shadows, a lit edge, adjustable
light, tiles that lift on hover or touch, and optional frosted glass. A general
setting (off by default) plus a per-tile setting in the Appearance section.

## 1.147.0

**Scores sportifs : matchs à venir partout, et du rugby européen**

Les matchs à venir (date et heure) s'affichent désormais aussi pour la Ligue 1,
la Ligue des champions et les autres compétitions, comme pour le TOP 14. La Coupe
d'Europe de rugby et le Tournoi des 6 Nations rejoignent la liste.

---

**Live scores: upcoming matches everywhere, plus European rugby**

Upcoming matches (date and time) now also show for Ligue 1, the Champions League
and other competitions, like for the TOP 14. The European Rugby Champions Cup and
the Six Nations join the list.


## 1.146.0

**Un plan de circuit plus soigné**

Le tracé des circuits devient un ruban d'asphalte, avec vibreurs rouges et
blancs et ombre portée : il se lit aussi bien sur fond clair que sombre, quel
que soit le thème. Les numéros de virages sont des pastilles posées à côté de
la piste, la flèche de sens est plus nette et la voie des stands plus discrète.

---

**A sharper circuit map**

Circuit outlines become an asphalt ribbon, with red and white kerbs and a drop
shadow: they read equally well on light and dark backgrounds, whatever the
theme. Corner numbers are badges beside the track, the direction arrow is
crisper and the pit lane more discreet.

## 1.145.0

**Suivre le MotoGP dans la tuile Plan du circuit**

Dans les réglages de la tuile, la liste « Circuit » propose maintenant
« Suivre le calendrier de MotoGP » : la tuile affiche le circuit du Grand Prix
du week-end, change seule de circuit d'une course à l'autre, et donne la météo
de la prochaine séance (essais, qualifications, sprint, course). Les 22
circuits du calendrier 2026 sont dans la base, avec leur longueur, leurs
virages à gauche et à droite et leur plus longue ligne droite ; 21 ont leur
tracé dessiné (Le Mans-Bugatti n'a que sa fiche).

---

**Follow MotoGP in the Circuit map tile**

In the tile's settings, the "Circuit" list now offers "Follow the MotoGP
calendar": the tile shows the weekend's Grand Prix circuit, switches circuit
by itself from one race to the next, and gives the weather for the next
session (practice, qualifying, sprint, race). All 22 circuits of the 2026
calendar are in the base, with their length, left and right corners and
longest straight; 21 have their outline drawn (Le Mans-Bugatti only has its
spec sheet).

## 1.144.0

**Une aide plus complète pour chaque tuile**

Chaque fiche de tuile commence maintenant par la liste de tout ce que la
tuile sait faire, et sa rubrique « Options » reprend tous les réglages, avec
les mêmes libellés et dans le même ordre que la fenêtre de réglages. Une
entrée « Accueil » en haut à gauche ramène à l'accueil de l'aide.

---

**More complete help for every tile**

Every tile page now starts with the list of everything the tile can do, and
its "Options" section covers all settings, with the same labels and in the
same order as the settings window. A "Home" entry at the top left takes you
back to the help's home page.

## 1.143.1

**Une aide plus lisible, et le contact à portée de main**

L'aide se pose maintenant sur un panneau de la couleur des tuiles, encadré
par le fond du tableau : le texte reste lisible quel que soit le thème. À
droite, « Signaler un bug » et « Écrire au projet » ouvrent directement un
message pour le projet (ou son QR code sur l'écran mural). La recherche
affiche une loupe.

---

**A more readable help, with contact at hand**

The help now sits on a panel in the tile colour, framed by the board's
background: text stays readable whatever the theme. On the right, "Report a
bug" and "Write to the project" open a message to the project directly (or
its QR code on the wall screen). The search shows a magnifier.

## 1.143.0

**Une aide plus facile à parcourir**

L'aide reprend un nouveau design : à gauche, l'arbre des familles et des
fiches ; au centre, la fiche choisie découpée en rubriques à cliquer, avec le
temps de lecture de chacune ; à droite, la liste des rubriques de la fiche
pour passer de l'une à l'autre. La recherche retrouve aussi les titres de
rubriques.

**Un gros bouton pour revenir à PiBoard**

En haut à gauche, un grand bouton « Retour à PiBoard » referme l'aide, facile
à toucher sur l'écran mural.

---

**A help that is easier to browse**

The help has a new design: on the left, the tree of families and pages; in
the centre, the chosen page split into clickable sections, each with its
reading time; on the right, the page's section list to move between them. The
search also finds section titles.

**A big button to get back to PiBoard**

At the top left, a large "Back to PiBoard" button closes the help, easy to
touch on the wall screen.

## 1.142.0

**Une aide en page pleine, par famille**

L'aide s'ouvre maintenant comme une page dédiée : une carte par famille
de tuiles, et dans chaque carte, les thèmes à cliquer. Un thème s'ouvre
avec un fil d'Ariane et des boutons Précédent / Suivant pour parcourir sa
famille. La recherche en haut retrouve familles et thèmes, sans accents.

**Un thème pour l'aide**

Par défaut, l'aide reprend le thème de votre tableau de bord, jour et
nuit compris. Dans Réglages généraux → Thème de l'aide, choisissez un
thème à part si vous préférez une aide plus lisible. Le mode tactile
agrandit aussi les boutons de l'aide.

---

**A full-page help, by family**

The help now opens as a dedicated page: one card per tile family, with
the topics to click inside each card. A topic opens with a breadcrumb
and Previous / Next buttons to browse its family. The search at the top
finds families and topics, accent-free.

**A theme for the help**

By default the help follows your dashboard's theme, day and night
included. In General settings → Help theme, pick a separate theme if you
prefer a more readable help. Touch mode also enlarges the help's buttons.

## 1.141.0

**Vos abonnements presse dans la tuile Flux RSS**

Abonne au Monde, au Figaro ou a un autre journal ? Dans Reglages ->
Abonnements presse, connectez-vous une fois sur le site lui-meme : les
articles payants s'ouvrent ensuite en entier dans la tuile Flux RSS,
pour tous les flux de ce journal. PiBoard ne voit jamais votre mot de
passe. Dans la liste, un ✓ signale les articles de vos journaux, un 🔒
ceux qui restent reserves aux abonnes. (Application de bureau Mac,
Windows et Linux.)

---

**Your press subscriptions in the RSS tile**

Subscribe to Le Monde, Le Figaro or another newspaper? In Settings ->
Press subscriptions, log in once on the site itself: paid articles then
open in full in the RSS tile, for all that newspaper's feeds. PiBoard
never sees your password. In the list, a ✓ marks your newspapers'
articles, a 🔒 those that remain subscribers-only. (Mac, Windows and
Linux desktop application.)

## 1.140.3

**VLC s'installe en un clic sur Mac**

Comme ffmpeg, VLC s'installe maintenant depuis Reglages -> Outils
multimedias sur un Mac : PiBoard recupere la version officielle de
VideoLAN, verifie qu'elle n'a pas ete modifiee et qu'elle est bien
signee par son editeur, puis la range dans Applications. Et si une
installation echoue, un bouton « Ouvrir le journal » montre directement
pourquoi.

---

**VLC installs in one click on a Mac**

Like ffmpeg, VLC now installs from Settings -> Media tools on a Mac:
PiBoard fetches VideoLAN's official release, checks it was not altered
and is signed by its publisher, then puts it in Applications. And when
an installation fails, an "Open log" button shows why right away.

## 1.140.0

**Retourner et faire pivoter les images**

Un fond de page, une tuile Logo/Image ou un diaporama peuvent desormais
afficher leur image en miroir (horizontal ou vertical) et la faire
pivoter d'un quart de tour, d'un demi-tour ou de trois quarts. Le
fichier lui-meme n'est jamais modifie : la meme image peut etre
retournee a un endroit et intacte a un autre. Pour la tuile Logo/Image,
trois boutons (↔, ↕, ⟳) sont aussi a portee de main dans la barre de
recadrage du mode edition.

---

**Flip and rotate images**

A page background, a Logo/Image tile or a slideshow can now show their
image mirrored (horizontally or vertically) and rotated by a quarter,
half or three-quarter turn. The file itself is never changed: the same
image can be flipped in one place and untouched in another. For the
Logo/Image tile, three buttons (↔, ↕, ⟳) are also at hand in the crop
toolbar in edit mode.

## 1.139.0

**Une tuile « Plan du circuit », et une base de 47 circuits**

Le trace d'un circuit devient une tuile a part : celle du Grand Prix du
week-end, ou celle d'un circuit que vous epinglez. Dessin vectoriel, net
a toute taille, avec le sens de la course, la voie des stands et le nom
des virages la ou il est connu -- plus une fiche technique et la meteo
de chaque seance.

Surtout, la tuile ne va plus chercher le trace sur Internet a chaque
affichage. Il est releve une fois et publie dans une base que PiBoard
lit : l'affichage est immediat et fonctionne hors connexion. La base se
met a jour toute seule, donc un circuit complete arrive sans nouvelle
version de PiBoard.

47 circuits de Formule 1, MotoGP et endurance, dont 27 avec un trace.
Les autres -- Monaco, Bakou, Singapour, Las Vegas, Melbourne, Madrid,
Goiania -- sont des circuits urbains traces sur des rues ordinaires, que
les donnees ouvertes ne distinguent pas de la voirie : la tuile le dit
et affiche quand meme leur fiche.

---

**A "Circuit map" tile, and a base of 47 circuits**

A circuit's outline becomes a tile of its own: the weekend's Grand Prix,
or a circuit you pin. Vector drawing, crisp at any size, with the racing
direction, the pit lane and corner names where they are known -- plus a
spec sheet and each session's weather.

Above all, the tile no longer fetches the outline from the internet on
every display. It is surveyed once and published in a base that PiBoard
reads: display is instant and works offline. The base updates itself, so
a completed circuit arrives without a new PiBoard release.

47 Formula 1, MotoGP and endurance circuits, 27 of them with an outline.
The others -- Monaco, Baku, Singapore, Las Vegas, Melbourne, Madrid,
Goiania -- are street circuits drawn on ordinary roads, which open data
does not tell apart from the rest of the street network: the tile says
so and still shows their facts.

## 1.138.4

**La meteo du circuit, seance par seance**

Septieme carte de la tuile Formule 1 : la meteo du week-end, avec une
ligne par seance et la prevision A L'HEURE DE CETTE SEANCE. Parce que la
meteo d'une course n'est pas la meteo d'un lieu : ce qu'on vient
chercher, c'est s'il pleuvra pendant les qualifications, pas le temps
qu'il fait sur le circuit un mardi.

Le temps, la temperature, et la probabilite de pluie -- le seul chiffre
mis en couleur, parce qu'en Formule 1 c'est celui qui change une course.
La prevision porte a sept jours ; au-dela, la seance garde sa ligne avec
un tiret plutot que de disparaitre.

Donnees Open-Meteo, gratuites et sans cle, comme la tuile Meteo.

---

**Circuit weather, session by session**

A seventh card for the Formula 1 tile: the weekend's weather, one row
per session, with the forecast FOR THAT SESSION'S HOUR. Because a race's
weather is not a place's weather: what you come for is whether it will
rain during qualifying, not what the sky looks like over the circuit on
a Tuesday.

The condition, the temperature, and the chance of rain -- the only figure
in colour, because in Formula 1 it is the one that changes a race. The
forecast reaches seven days; beyond that a session keeps its row with a
dash rather than vanishing.

Open-Meteo data, free and keyless, same as the Weather tile.

## 1.138.3

**Le plan du circuit, et des cartes aux couleurs de la course**

La tuile Formule 1 gagne une sixieme carte : le PLAN DU CIRCUIT du
week-end. Le trace est dessine en vectoriel, donc net quelle que soit la
taille de la tuile, avec une fleche indiquant le sens de la course, la
voie des stands en pointilles et le nom des virages la ou il est connu.

Les plans officiels de la Formule 1 sont sous droits : PiBoard ne les
embarque pas, il DESSINE le trace a partir d'OpenStreetMap. Les noms de
virages s'affichent la ou OSM les connait, et parfois leurs numeros : a
Sepang par exemple, on a « Genting Curve » comme les virages 3, 10, 12,
13 et 15. Ailleurs il n'y a rien, et rien n'est invente.

Ce qui n'existe nulle part, en revanche, ce sont les trois secteurs :
les points de chronometrage S1/S2/S3 ne sont publies par personne, et
colorer trois tiers de tour egaux serait faux.

Nouveau reglage « Style des cartes » : gardez le thème de la page, ou
passez les cartes en « piste sombre » -- le noir profond du paddock et un
lisere rouge -- ou choisissez votre propre couleur de fond.

Au passage, trois icones du catalogue (Formule 1, Image, Texte)
s'affichaient en noir et disparaissaient en mode nuit. C'est corrige.

---

**The circuit map, and cards in racing colours**

The Formula 1 tile gains a sixth card: the weekend's CIRCUIT MAP. The
outline is drawn in vector form, so it stays crisp whatever the tile's
size, with an arrow giving the racing direction, the pit lane dashed and
corner names where they are known.

Official Formula 1 maps are copyrighted: PiBoard does not embed them, it
DRAWS the outline from OpenStreetMap. Corner names appear where OSM has
them, and sometimes their numbers: at Sepang you get "Genting Curve" as
well as corners 3, 10, 12, 13 and 15. Elsewhere there is nothing, and
nothing is invented.

What does exist nowhere is the three sectors: the S1/S2/S3 timing points
are published by nobody, and colouring three equal thirds of a lap would
be wrong.

A new "Card style" setting: keep the page theme, switch the cards to
"dark track" -- the paddock's deep black with a red edge -- or pick your
own background colour.

Along the way, three catalogue icons (Formula 1, Image, Text) rendered
black and vanished in night mode. Fixed.

## 1.138.0

**Une tuile Formule 1**

Prochaine course avec son compte a rebours, programme complet du
week-end a votre heure, classement pilotes, classement constructeurs et
resultats de la derniere course : chaque information est une carte que
l'on affiche ou que l'on cache. Pendant un week-end de Grand Prix, le
compte a rebours vise la prochaine seance plutot que la course -- savoir
que les qualifications commencent dans vingt minutes est plus utile
qu'un compte a rebours de deux jours.

Les donnees viennent de l'API gratuite Jolpica, sans clé ni compte, qui
couvre le championnat depuis 1950 : le reglage Saison accepte n'importe
quelle annee.

---

**A Formula 1 tile**

The next race with its countdown, the full weekend timetable in your own
time, driver standings, constructor standings and the last race's
results: each piece of information is a card you show or hide. During a
Grand Prix weekend the countdown targets the next session rather than
the race -- knowing qualifying starts in twenty minutes beats a two-day
countdown.

Data comes from the free Jolpica API, with no key and no account,
covering the championship since 1950: the Season setting accepts any
year.

## 1.137.0

**Un test de ligne a la demande**

La tuile Sante Internet porte desormais un bouton « Tester maintenant »
sous l'age du dernier relevé. Il lance un test complet -- latence,
gigue, pertes et debit -- sans attendre le prochain relevé automatique
ni ouvrir la fenetre d'historique. C'est ce qu'on veut quand la ligne
semble lente : savoir tout de suite.

Le bouton se grise et tourne pendant la mesure, et un reglage permet de
le retirer sur un tableau mural tactile, ou un effleurement suffirait a
lancer des tests a repetition.

---

**An on-demand line test**

The Internet health tile now carries a "Test now" button under the last
reading's age. It runs a full test -- latency, jitter, loss and
throughput -- without waiting for the next automatic reading or opening
the history window. That is what one wants when the line feels slow:
knowing right away.

The button greys out and spins during the measurement, and a setting
removes it on a touch wall display, where a brush of the hand would
launch repeated tests.

## 1.136.0

**Tuile Statut de service : mise au propre**

Les noms de services sont desormais alignes a gauche, l'icone d'etat
juste a leur droite, et les services sont ranges par rubrique -- cloud,
DevOps, SaaS, IA, France... -- au lieu de suivre l'ordre dans lequel ils
ont ete coches.

Le masquage des problemes hors zone connait maintenant les pays et
territoires du monde avec leur continent : demander l'Europe ecarte bien
le Chili, l'Algerie, l'Australie, l'Irak et Guam, et comprend aussi les
ensembles des fournisseurs (EMEA, APAC, LATAM) et leurs codes de region.

---

**Service status tile: tidied up**

Service names are now left-aligned with the state icon just to their
right, and services are grouped under headings -- cloud, DevOps, SaaS,
AI, France... -- instead of following the order they were ticked in.

Hiding out-of-zone problems now knows the world's countries and
territories with their continent: asking for Europe properly discards
Chile, Algeria, Australia, Iraq and Guam, and it understands provider
groupings (EMEA, APAC, LATAM) and region codes too.

## 1.135.0

**La tuile Statut de service se lit d'un coup d'oeil**

L'etat de chaque service s'affiche maintenant avec une icone -- tout
operationnel, problemes partiels, probleme general, pas d'information --
au lieu d'un point colore et d'un texte a lire. Un service qui va bien
n'affiche plus que son nom : les lignes « aucun incident en cours » et
« aucune maintenance programmee » ont disparu, elles noyaient les
services qui avaient vraiment quelque chose a dire.

Nouveau mode d'affichage **Compact +** : tous les services en pastilles,
y compris ceux en panne, et le detail complet au clic dans une fenetre.
Vingt-cinq services tiennent ainsi dans un coup d'oeil, ce qui en fait
le mode a choisir pour un mur d'ecran.

Enfin, une option permet de masquer les problemes qui ne vous concernent
pas : une panne Cloudflare au Chili ne fait plus passer votre tuile au
rouge si vous travaillez depuis l'Europe. Rien n'est ecarte sans etre
compte -- le nombre de problemes masques reste visible.

---

**The Service status tile reads at a glance**

Each service's state now shows as an icon -- all operational, partial
problems, general problem, no information -- instead of a coloured dot
and text to read. A healthy service shows only its name: the "no ongoing
incident" and "no scheduled maintenance" lines are gone, they drowned
the services that really had something to say.

New **Compact +** display: every service as a chip, failing ones
included, with full detail on click in a window. Twenty-five services
fit in a single glance, which makes it the mode to pick for a wall
display.

Finally, an option hides problems that do not concern you: a Cloudflare
outage in Chile no longer turns your tile red when you work from Europe.
Nothing is discarded without being counted -- the number of hidden
problems stays visible.

## 1.134.0

**La liste des services se met a jour toute seule**

Les fournisseurs demenagent leur page de statut ou changent de format
plusieurs fois par an -- dix d'entre eux viennent de le faire. Jusqu'ici,
chaque correction demandait une nouvelle version de PiBoard. Desormais
la liste des services se met a jour depuis le depot public : une page
qui demenage est corrigee pour tout le monde dans la demi-journee, sans
rien reinstaller et sans rien recocher.

PiBoard ne depend jamais de cette liste distante pour fonctionner : la
liste livree avec votre version reste le repli, et si le depot est
injoignable rien ne change a l'ecran. Une case a cocher, dans les
reglages de la tuile, permet de s'en tenir a la liste installee -- le
bon choix pour un kiosque sans Internet.

---

**The service list updates itself**

Providers move their status page or change format several times a year
-- ten of them just did. Until now each fix required a new PiBoard
release. The service list now updates itself from the public
repository: a page that moves is fixed for everyone within half a day,
with nothing to reinstall and nothing to tick again.

PiBoard never depends on that remote list to work: the list shipped
with your version remains the fallback, and if the repository cannot be
reached nothing changes on screen. A checkbox in the tile's settings
keeps you on the installed list -- the right choice for a kiosk with no
internet.

## 1.133.0

**Heroku, Slack, PagerDuty et Zendesk rejoignent la tuile**

Ces quatre services ont quitte Statuspage pour une page maison, et
PiBoard sait maintenant lire chacune d'elles. Stripe est lu par son
flux d'actualites plutot que par son ancienne API, restee bloquee sur
une reponse de 2024 -- un point d'entree perime qui repond « tout va
bien » est pire que pas de point d'entree du tout. Salesforce, Railway
et WordPress.com ne publient rien de lisible : PiBoard verifie
simplement que leur service repond.

---

**Heroku, Slack, PagerDuty and Zendesk join the tile**

All four left Statuspage for an in-house page, and PiBoard now reads
each of them. Stripe is read from its news feed rather than its old
API, which has been stuck on a 2024 answer -- a stale endpoint
answering "all fine" is worse than no endpoint at all. Salesforce,
Railway and WordPress.com publish nothing readable, so PiBoard simply
checks that their service answers.

## 1.132.0

**AWS, OVHcloud et Backblaze lus correctement**

AWS publie son etat dans un encodage inhabituel, et dans le sens
inverse de celui qu'on avait suppose : c'est corrige, pour de bon cette
fois. Les pages d'OVHcloud s'affichaient « Inconnu » pendant une
maintenance, alors qu'une maintenance annoncee n'est pas une panne.
Backblaze est desormais lu par un adaptateur dedie. Infomaniak et MEGA
ne publiant rien de lisible, PiBoard verifie simplement que leur
service repond.

Enfin, un service retire du catalogue d'une version a l'autre le dit
maintenant clairement, au lieu d'afficher indefiniment une erreur dont
rien n'expliquait l'origine.

---

**AWS, OVHcloud and Backblaze read correctly**

AWS publishes its state in an unusual encoding, and in the opposite
byte order to the one assumed: fixed, for good this time. OVHcloud's
pages read as "Unknown" during a maintenance, although an announced
maintenance is not an outage. Backblaze now has its own adapter.
Infomaniak and MEGA publish nothing readable, so PiBoard simply checks
that their service answers.

Finally, a service withdrawn from the catalogue between versions now
says so, instead of showing an error for ever with nothing explaining
where it came from.

## 1.131.0

**Les derniers services muets de la tuile Statut de service**

Hugging Face et Clever Cloud sont maintenant lus pour de bon : le
premier publie sa page chez un editeur que PiBoard ne connaissait pas,
le second un flux que le catalogue n'indiquait pas. Mistral AI, Free,
Orange, Bouygues Telecom et Qonto ne publient, eux, aucune page de
statut lisible par une machine : PiBoard verifie donc simplement que
leur service repond, avec le tilde qui rappelle que l'etat est deduit.
L'entree « OVH travaux » disparait, son flux n'existant plus et les cinq
pages produits d'OVHcloud couvrant deja le sujet.

---

**The last silent services in the Service status tile**

Hugging Face and Clever Cloud are now properly read: the first publishes
its page with a vendor PiBoard did not know, the second a feed the
catalogue did not point at. Mistral AI, Free, Orange, Bouygues Telecom
and Qonto publish no machine-readable status page at all, so PiBoard
simply checks that their service answers, with the tilde recalling that
the state is inferred. The "OVH travaux" entry is gone: its feed no
longer exists and OVHcloud's five product pages already cover it.

## 1.130.0

**Les corrections du catalogue atteignent enfin les tableaux deja regles**

Les services corriges en 1.129.0 restaient en panne a l'ecran sur un
tableau deja configure : la liste cochee avait fige l'adresse et le
format au moment du clic, et il aurait fallu decocher puis recocher
chaque service. C'est repare -- les corrections de catalogue arrivent
desormais toutes seules, sans rien retoucher.

AWS s'affichait comme injoignable : sa page de statut est servie dans un
encodage que plus personne n'emploie, et PiBoard la lisait de travers.
Elle est maintenant lue correctement. Enfin, une page illisible n'est
plus annoncee comme injoignable : les deux n'appellent pas la meme
verification.

---

**Catalogue fixes now reach boards already configured**

Services fixed in 1.129.0 stayed broken on screen for an already
configured board: the ticked list had frozen the address and format at
ticking time, and every service would have had to be unticked and
ticked again. Fixed -- catalogue corrections now arrive on their own.

AWS read as unreachable: its status page is served in an encoding nobody
uses any more, and PiBoard read it wrongly. It is read correctly now.
Finally, an unreadable page is no longer announced as unreachable: the
two do not call for the same check.

## 1.129.0

**Neuf services qui semblaient en panne ne l'etaient pas**

Neuf services du catalogue -- SFR, AWS, OVHcloud, Oracle Cloud, Alibaba
Cloud, Vultr, Hetzner, Fastly et GitLab -- s'affichaient comme
injoignables alors que leurs pages de statut repondaient parfaitement :
certaines avaient demenage, d'autres ont quitte Statuspage pour une page
maison. C'est repare, et la tuile distingue desormais trois situations
qu'elle confondait : personne ne repond, la page refuse la requete, ou
la page est lue mais dans un format inconnu -- trois causes, trois
verifications differentes.

Nouveaux services lisibles : PayPal, GitLab, Fastly, Vultr, les cinq
pages produits d'OVHcloud et Oracle Cloud. Nouvelle famille
**Stockage & partage de fichiers** : Dropbox, Box, Proton Drive,
WeTransfer, Infomaniak, Backblaze, MEGA et pCloud.

Certains services ne publient aucune page de statut -- pCloud, Alibaba
Cloud, Hetzner, SFR. Pour ceux-la, PiBoard verifie simplement que leur
API publique repond. Attention a ce que cela veut dire : « joignable
depuis chez vous » n'est pas « le fournisseur declare aller bien ». Ces
services portent donc un tilde, comme les flux RSS, et un echec n'est
jamais signale comme une panne majeure.

---

**Nine services that looked down were not**

Nine catalogue services -- SFR, AWS, OVHcloud, Oracle Cloud, Alibaba
Cloud, Vultr, Hetzner, Fastly and GitLab -- read as unreachable although
their status pages answered perfectly: some had moved, others left
Statuspage for an in-house page. Fixed, and the tile now tells apart
three situations it used to confuse: nobody answers, the page refuses
the request, or the page is read in an unknown format -- three causes,
three different checks.

Newly readable: PayPal, GitLab, Fastly, Vultr, OVHcloud's five product
pages and Oracle Cloud. New **File storage & sharing** family: Dropbox,
Box, Proton Drive, WeTransfer, Infomaniak, Backblaze, MEGA and pCloud.

Some services publish no status page at all -- pCloud, Alibaba Cloud,
Hetzner, SFR. For those, PiBoard simply checks that their public API
answers. Mind what that means: "reachable from your place" is not "the
provider declares itself healthy". Those services carry a tilde, as RSS
feeds do, and a failure is never reported as a major outage.

## 1.128.0

**Choisir les services a surveiller en cochant des cases**

La tuile Statut de service se reglait en tapant une adresse par ligne. Elle propose maintenant un catalogue de 67 services, range par familles -- cloud et hebergement, developpement et DevOps, SaaS et collaboration, paiement et messagerie, observabilite, IA et modeles, France -- avec une recherche. AWS, Google Cloud, Azure, OVHcloud, OpenAI, Anthropic, Stripe, Free, Orange et bien d'autres sont lus en direct, sans cle ni compte : quatre formats de pages de statut s'ajoutent a celui d'origine. Une page absente du catalogue s'ajoute toujours a la main, et son adresse est verifiee sur le champ : le format trouve vous est annonce avant d'enregistrer. Le plafond passe a 25 services, avec deux nouveaux affichages pour que cela reste lisible : compact, ou chaque service sain devient une pastille, et « problemes seulement », ou la tuile ne dit rien tant qu'il n'y a rien a dire. Enfin, chaque service porte une cloche : on peut surveiller vingt services et n'etre reveille que par deux, avec un seuil de gravite reglable pour la sirene.

---

**Choosing the services to watch by ticking boxes**

The Service status tile was configured by typing one address per line. It now offers a catalogue of 67 services arranged by family -- cloud and hosting, development and DevOps, SaaS and collaboration, payment and messaging, observability, AI and models, France -- with a search. AWS, Google Cloud, Azure, OVHcloud, OpenAI, Anthropic, Stripe, Free, Orange and many more are read live, with no key or account: four status-page formats join the original one. A page the catalogue does not hold can still be added by hand, and its address is checked on the spot: the format found is named back to you before you save. The ceiling rises to 25 services, with two new displays to keep that legible: compact, where each healthy service becomes a chip, and "problems only", where the tile says nothing while there is nothing to say. Finally, each service carries a bell: you can watch twenty services and be woken by two, with an adjustable severity threshold for the siren.


## 1.127.0

**Emporter une page du tableau de bord**

On pouvait deja sauvegarder une tuile, ou cloner toute l'installation. Il manquait l'entre-deux : une page. Elle s'exporte maintenant seule -- ses tuiles, leurs reglages, son fond, ses images et son theme -- dans un fichier qu'on emporte sur une autre machine. A l'import, au choix : une nouvelle page ajoutee, le remplacement d'une page existante, ou une fusion sous les tuiles deja en place. La configuration est sauvegardee avant toute ecriture, et un apercu dit ce que contient l'archive avant qu'on decide. La meme page peut etre importee plusieurs fois sans qu'une copie en detruise une autre.

---

**Carrying one dashboard page away**

You could already save a tile, or clone the whole installation. The in-between was missing: a page. It now exports on its own -- its tiles, their settings, its background, its images and its theme -- into a file you carry to another machine. On import, your choice: a new page appended, the replacement of an existing one, or a merge below the tiles already in place. The configuration is backed up before anything is written, and a preview says what the archive holds before you decide. The same page can be imported several times without one copy destroying another.

## 1.126.0

**Savoir si la panne vient de chez vous ou de chez eux**

Une nouvelle tuile surveille les pages de statut publiques des services dont vous dependez -- GitHub, Cloudflare, npm, Docker Hub et des centaines d'autres, sans cle ni compte. Tant que tout va bien, une ligne par service. Des qu'un incident est declare, elle montre les seuls composants touches, le stade de l'incident, depuis quand il dure, le dernier message publie et un lien vers lui -- et elle se met toute seule a verifier plus souvent, jusqu'au retour a la normale. Les maintenances programmees sont signalees, et une alerte optionnelle previent a l'apparition d'un incident.

---

**Knowing whether the outage is yours or theirs**

A new tile watches the public status pages of the services you depend on -- GitHub, Cloudflare, npm, Docker Hub and hundreds more, with no key or account. While all is well, one line per service. As soon as an incident is declared it shows the affected components only, the incident's stage, how long it has lasted, the latest message published and a link to it -- and it starts checking more often by itself until things return to normal. Scheduled maintenances are reported, and an optional alert warns when an incident appears.

## 1.125.0

**Les tuiles Texte et Horloge s'accordent au theme**

Un grand titre peut desormais prendre la couleur d'accent du theme -- celle des titres de tuiles -- au lieu du blanc de texte ordinaire, et le fond jour/nuit de l'horloge peut tirer ses deux nuances du theme applique plutot que de deux couleurs fixes : elle garde son repere jour/nuit sans trancher avec le reste du tableau. Les chiffres et aiguilles peuvent eux aussi passer a l'accent. Tout cela reste optionnel et decoche par defaut, et l'editeur de themes montre un echantillon des deux tuiles pour juger avant d'appliquer. Au passage, le numero de version s'affiche des l'ouverture de l'aide.

---

**The Text and Clock tiles match the theme**

A large title can now take the theme's accent colour -- the tile titles' one -- instead of plain text white, and the clock's day/night background can derive both its shades from the applied theme rather than two fixed colours: it keeps its day/night cue without standing apart from the rest of the board. Digits and hands can take the accent too. All of it stays optional and unticked by default, and the theme editor shows a sample of both tiles to judge before applying. Along the way, the version number appears as soon as the help opens.

## 1.124.0

**Installer ffmpeg sur un Mac, enfin possible depuis PiBoard**

Windows proposait ffmpeg a l'installation, Linux avait un bouton, macOS n'avait rien du tout : la tuile Chaines TV signalait son absence sans dire comment y remedier. Un bouton l'installe desormais aussi sur Mac, par simple telechargement dans le dossier de PiBoard -- sans mot de passe, sans Homebrew et sans rien changer au systeme. Et partout, les messages disent maintenant ou aller pour regler le probleme.

---

**Installing ffmpeg on a Mac, at last, from PiBoard**

Windows offered ffmpeg at install time, Linux had a button, macOS had nothing at all: the TV channels tile reported its absence without saying how to fix it. A button now installs it on a Mac too, by a simple download into PiBoard's folder -- no password, no Homebrew, no system change. And everywhere, the messages now say where to go to fix it.

## 1.123.0

**L'analyse reseau voit enfin tout le reseau**

Sur un Mac, la tuile ne trouvait que la machine elle-meme : macOS jetait sans rien dire les paquets du balayage, parce qu'ils etaient emis par la commande ping et non par PiBoard. Le balayage sonde desormais le reseau depuis PiBoard lui-meme. Benefice pour tout le monde, Raspberry Pi compris : les appareils dont le pare-feu ignore le ping -- imprimantes, cameras, PC Windows en reseau public -- apparaissent maintenant eux aussi.

---

**The network scan finally sees the whole network**

On a Mac the tile found only the machine itself: macOS silently dropped the sweep's packets, because they came from the ping command rather than from PiBoard. The sweep now probes the network from PiBoard itself. Everyone gains, Raspberry Pi included: devices whose firewall ignores ping -- printers, cameras, Windows PCs on a public network -- now show up too.

## 1.122.0

**La jauge de memoire dit enfin la verite**

Sur un Mac, l'Etat systeme annoncait une memoire pleine a 99 % en permanence, meme sur une machine aux deux tiers libre : macOS garde volontairement tres peu de memoire « strictement libre », le reste servant de cache immediatement recuperable. PiBoard affiche desormais le meme chiffre que le Moniteur d'activite. Le Raspberry Pi beneficie de la meme correction, plus discrete : le cache fichier n'y est plus compte comme occupe.

---

**The memory gauge tells the truth at last**

On a Mac, System status announced 99% memory in use permanently, even on a machine two-thirds free: macOS deliberately keeps very little "strictly free" memory, the rest serving as immediately reclaimable cache. PiBoard now shows the same figure as Activity Monitor. The Raspberry Pi gets the same fix, more quietly: file cache no longer counts as occupied.

## 1.121.0

**PiBoard s'installe enfin sans mystere sur un Mac**

Au premier lancement, macOS annonce que PiBoard est « endommage ». Il ne l'est pas : il n'est pas notarise par Apple, ce qui suppose un compte payant. Sur les Mac Apple Silicon, ce refus ne laisse aucune porte de sortie visible, et l'on croit a un telechargement rate. Une nouvelle fiche d'aide « Application de bureau macOS » dit ce qui se passe et donne la commande a lancer une fois, le README aussi, et le message de mise a jour la rappelle -- parce que chaque nouvelle copie telechargee ramene le probleme. Au passage, la tuile Enregistrements TV rejoint sa famille, a cote des Chaines TV.

---

**PiBoard installs on a Mac without the mystery**

On first launch macOS announces that PiBoard is "damaged". It is not: it is not notarized by Apple, which requires a paid account. On Apple Silicon Macs that refusal leaves no visible way out, and one assumes a failed download. A new "macOS desktop app" help section explains what happens and gives the command to run once, the README too, and the update message repeats it -- because every newly downloaded copy brings the problem back. Along the way, the TV recordings tile joins its family, next to TV channels.

## 1.120.0

**L'heure juste meme quand un pays vient de changer d'heure**

Le Maroc est repasse a GMT le 20 septembre 2026. La base de fuseaux que PiBoard lit est celle de Chromium, figee a la construction de l'application : elle mettra des mois a le savoir, et aucune mise a jour de Windows ou du Raspberry Pi n'y changera quoi que ce soit. PiBoard corrige donc lui-meme les fuseaux concernes, les signale dans la liste de choix, et cesse de corriger tout seul le jour ou ce n'est plus necessaire. Le detail se lit dans Aide -> A propos.

---

**The right time even when a country has just changed its own**

Morocco moved back to GMT on 20 September 2026. The time zone database PiBoard reads is Chromium's, frozen when the application was built: it will take months to find out, and no Windows or Raspberry Pi update will change that. PiBoard therefore corrects the affected zones itself, flags them in the picker, and stops correcting on its own once it is no longer needed. The details are under Help -> About.

## 1.119.0

**Nouveautes : une page ecrite pour qui se sert de PiBoard**

La section ne deroule plus le journal technique, correctifs compris, mais uniquement ce que l'application sait faire de plus, version apres version. Elle s'ouvre sur les nouveautes recentes, le reste de l'historique tenant derriere un bouton, et chaque version peut porter son mois.

---

**What's new: a page written for whoever uses PiBoard**

The section no longer unrolls the technical log, fixes included, but only what the application can do that it could not before, release after release. It opens on the recent features, with the rest of the history behind a button, and each release can carry its month.

## 1.118.0 - 2026-09-21

**Clone complet**

Une archive qu'on emporte pour remonter le meme tableau de bord sur une autre machine, d'un Windows vers un Mac ou un Linux. Pages, tuiles, themes, fonds d'ecran et photos partent ensemble ; les cles de service et les identifiants personnels sont deux options distinctes, chiffrables par phrase de passe. Les dossiers sont retraduits pour le nouveau systeme, et l'import montre un apercu avant d'ecrire quoi que ce soit.

---

**Full clone**

An archive you carry to rebuild the same dashboard on another machine, from Windows to a Mac or a Linux box. Pages, tiles, themes, wallpapers and photos travel together; service keys and personal credentials are two separate options, encryptable with a passphrase. Folders are translated for the new system, and the import shows a preview before writing anything.

## 1.117.0 - 2026-09-21

**Declarer un bug, demander une fonctionnalite**

Deux boutons dans les reglages ouvrent un ticket GitHub deja rempli -- version, plateforme, ecran, langue -- dans la langue de l'interface. En mode kiosque, un appui long affiche le lien en QR code a viser avec son telephone.

---

**Report a bug, request a feature**

Two buttons in the settings open a pre-filled GitHub ticket -- version, platform, screen, language -- in the interface's language. In kiosk mode a long press shows the link as a QR code to scan with your phone.

## 1.116.0 - 2026-09-21

**Bandeau tactile deux fois plus grand**

En mode tactile, le bandeau du mode Tableau de bord double de taille, languette et zone sensible comprises.

---

**Touch bar twice as large**

In touch mode the Dashboard bar doubles in size, tab and hot zone included.

## 1.115.0 - 2026-09-20

**Nouvelle tuile : Imprimante 3D Bambu Lab**

Temperatures, etape en cours, avancement et fin d'impression, par le cloud ou en direct sur le reseau local. Lecture seule. Camera en option derriere un bouton, contenu et humidite des AMS, alertes de fin ou d'erreur, recherche automatique des imprimantes du reseau, et un affichage qui se simplifie a mesure que la tuile retrecit.

---

**New tile: Bambu Lab 3D printer**

Temperatures, current stage, progress and end of print, through the cloud or straight over the local network. Read-only. Optional camera behind a button, AMS contents and humidity, end-of-print and error alerts, automatic discovery of the printers on the network, and a display that simplifies itself as the tile shrinks.

## 1.114.0 - 2026-09-20

**Scores : le Top 14 et la Pro D2 lus chez la LNR**

Source officielle pour le rugby francais ; une tuile deja reglee bascule toute seule.

---

**Scores: Top 14 and Pro D2 read from the LNR**

The official source for French rugby; a tile already set up switches over by itself.

## 1.113.0 - 2026-09-19

**Enregistrer la television**

Enregistrement d'une chaine pendant qu'on la regarde, ou programme a l'avance, avec reprise apres coupure et nommage automatique. Une nouvelle tuile « Enregistrements TV » les retrouve.

---

**Recording television**

Record a channel while watching it, or schedule it ahead, with resume after a cut and automatic naming. A new "TV recordings" tile finds them again.

## 1.112.0 - 2026-09-17

**Citation : la collection multipliee par neuf**

Deux nouvelles sources combinables -- pensees de Jean-Claude Van Damme, blagues Chuck Norris -- avec frequence reglable, aucune repetition, favoris par appui long et vos propres citations.

---

**Quote: the collection multiplied by nine**

Two new sources you can combine -- Jean-Claude Van Damme thoughts, Chuck Norris jokes -- with an adjustable frequency, no repeats, favourites on a long press and your own quotes.

## 1.111.0 - 2026-09-16

**Themes de couleurs**

Un theme PiBoard, des themes assortis aux fonds de la bibliotheque, un editeur, un apercu avant d'appliquer, et la possibilite de tirer un theme d'une image.

---

**Colour themes**

A PiBoard theme, themes matched to the library's wallpapers, an editor, a preview before applying, and the ability to draw a theme from an image.

## 1.110.0

**Bibliotheque d'images**

Des fonds d'ecran prets a l'emploi, livres legers et completes en ligne.

---

**Image library**

Ready-made wallpapers, shipped light and completed online.

## 1.109.0 - 2026-09-15

**Guide de demarrage bilingue**

Bascule de langue en tete du guide de demarrage rapide.

---

**Bilingual quick start**

A language switch at the top of the quick start guide.

## 1.108.0 - 2026-09-14

**YouTube : recherche plein ecran**

---

**YouTube: full-screen search**

## 1.107.0 - 2026-09-14

**Une tuile peut couvrir la page entiere**

---

**A tile can cover the whole page**

## 1.106.0 - 2026-09-14

**Nouvelle tuile : YouTube**

Quatre sources -- chaine, playlist, recherche, video -- sous une seule forme, avec demarrage manuel.

---

**New tile: YouTube**

Four sources -- channel, playlist, search, video -- in a single shape, started by hand.

## 1.105.0 - 2026-09-14

**Nouvelle tuile : Veille reseau**

Trois sondes pour surveiller ce qui tourne a la maison, sans rien declarer.

---

**New tile: Network watch**

Three probes to watch what runs at home, with nothing to declare.

## 1.104.0 - 2026-09-13

**Eteindre l'ordinateur depuis le menu de sortie**

---

**Shut the computer down from the exit menu**

## 1.103.0 - 2026-09-13

**Licence en clair, et bouton « Offrir un cafe »**

---

**The licence stated plainly, and a "Buy me a coffee" button**

## 1.102.0 - 2026-09-13

**Analyse reseau : export et import CSV des noms d'appareils**

---

**Network scan: CSV export and import of device names**

## 1.101.0

**ffmpeg et VLC s'installent depuis les reglages**

---

**ffmpeg and VLC install from the settings**

## 1.100.0 - 2026-09-10

**Application de bureau pour Linux et macOS**

Avec mise a jour automatique sous Linux et demarrage automatique de la session.

---

**Desktop application for Linux and macOS**

With automatic updates on Linux and automatic start with the session.

## 1.99.0 - 2026-09-10

**Extinction de l'ecran fiabilisee**

Quatre methodes essayees dans l'ordre selon la machine, et un bouton de test dans les reglages.

---

**Screen blanking made reliable**

Four methods tried in order depending on the machine, and a test button in the settings.

## 1.98.0

**Defilement du contenu des tuiles au doigt**

Quatre reglages, barres larges, glisser pour defiler.

---

**Scrolling tile contents with a finger**

Four settings, wide bars, drag to scroll.

## 1.97.0 - 2026-09-07

**Classement : retour du Top 14, avec la LNR pour source**

---

**Standings: Top 14 is back, with the LNR as its source**

## 1.95.0

**Fine barre de fenetre a la place de la barre de titre**

---

**A thin window bar instead of the title bar**

## 1.94.0 - 2026-09-05

**Avions : le nom de la ville, pas seulement le code**

---

**Planes: the city name, not just the code**

## 1.93.0 - 2026-09-05

**Une image de fond par page**

Avec un voile reglable pour garder les tuiles lisibles.

---

**One background image per page**

With an adjustable veil to keep the tiles legible.

## 1.92.0 - 2026-09-05

**Bouton « Reinitialiser les reglages » d'une tuile**

---

**A "Reset settings" button on a tile**

## 1.91.0 - 2026-09-03

**Recadrage directement sur l'image**

Quatre poignees d'angle, glissement, petite barre d'outils -- l'affichage suit le geste.

---

**Cropping straight on the image**

Four corner handles, dragging, a small toolbar -- the display follows the gesture.

## 1.90.0 - 2026-09-03

**Tuile Logo/Image : recadrage**

Le fichier d'origine n'est jamais modifie.

---

**Logo/Image tile: cropping**

The original file is never modified.

## 1.89.0 - 2026-09-03

**Defilement automatique des pages**

Duree reglable par page, suspension automatique, remise a zero apres toute navigation manuelle.

---

**Automatic page cycling**

A duration set per page, automatic pausing, and a reset after any manual navigation.

## 1.88.0 - 2026-09-03

**Meteo : lever et coucher du soleil aussi pour demain**

Et le bouton « Rechercher des mises a jour » toujours accessible.

---

**Weather: sunrise and sunset for tomorrow too**

And the "Check for updates" button always reachable.

## 1.87.0 - 2026-09-03

**Mode tableau de bord**

Le plateau existant devient la page 1, le nombre de pages est libre, toutes tournent en meme temps. Deux tuiles de style arrivent avec lui -- Texte et Logo/Image -- et le fond des tuiles peut devenir transparent.

---

**Dashboard mode**

The existing board becomes page 1, the number of pages is free, and all of them run at the same time. Two styling tiles arrive with it -- Text and Logo/Image -- and tile backgrounds can become transparent.

## 1.86.0 - 2026-09-02

**Le canal de mise a jour vaut aussi pour l'application Windows**

Et la meteo peut afficher lever et coucher du soleil.

---

**The update channel applies to the Windows application too**

And the weather can show sunrise and sunset.

## 1.85.0 - 2026-09-02

**Choix du niveau des mises a jour**

Versions stables seules, ou pre-versions comprises -- annoncees comme telles.

---

**Choosing the update level**

Stable releases only, or pre-releases too -- announced as such.

## 1.84.0 - 2026-09-02

**Un axe du temps sur tous les graphiques**

---

**A time axis on every chart**

## 1.83.0 - 2026-09-02

**Etat systeme : charge du GPU**

---

**System state: GPU load**

## 1.82.0 - 2026-09-02

**Etat systeme : seuils et couleurs personnalisables**

Le rouge cesse d'etre la couleur d'un fonctionnement normal. L'adresse IP publique s'affiche.

---

**System state: custom thresholds and colours**

Red stops being the colour of normal operation. The public IP address is shown.

## 1.81.0 - 2026-09-02

**Mise a jour automatique sur Raspberry Pi et Linux**

---

**Automatic updates on Raspberry Pi and Linux**

## 1.80.0

**Classements Formule 1 et MotoGP**

Pilotes et equipes, et la colonne des points remise dans l'ordre conventionnel pour la Ligue 1 et le Top 14.

---

**Formula 1 and MotoGP standings**

Riders and teams, and the points column put back in the conventional order for Ligue 1 and the Top 14.

## 1.79.0 - 2026-08-28

**Analyse reseau : un appareil reste reconnu meme s'il change d'IP**

Les noms donnes survivent aussi a une reinstallation.

---

**Network scan: a device stays recognised even when its IP changes**

The names you give also survive a reinstall.

## 1.78.0 - 2026-08-27

**Nouvelle tuile : Sante Internet**

Latence et coupures mesurees par le serveur, debit teste rarement et doublement plafonne, coupures visibles comme des ruptures du trace. Rien n'est mesure tant qu'aucune tuile n'est posee.

---

**New tile: Internet health**

Latency and outages measured by the server, throughput tested rarely and doubly capped, outages visible as breaks in the line. Nothing is measured until a tile is placed.

## 1.75.0 - 2026-08-26

**Etat systeme : seules les vraies cartes reseau connectees**

---

**System state: only the real, connected network cards**

## 1.74.0 - 2026-08-26

**Nouvelle tuile : Home Assistant**

En lecture seule, sans aucun moyen de declencher quoi que ce soit ; le jeton est range dans le coffre chiffre.

---

**New tile: Home Assistant**

Read-only, with no way to trigger anything at all; the token is kept in the encrypted vault.

## 1.73.0 - 2026-08-25

**Bourse : bouton « Restaurer la liste par defaut »**

Indices et valeurs individuelles cohabitent, separes.

---

**Stocks: a "Restore the default list" button**

Indices and individual stocks live side by side, separated.

## 1.72.0 - 2026-08-25

**Nouvelle tuile : Bourse et indices**

Deux sources, cours differes, devise d'origine sans conversion, et une entree libre pour ce qui manque.

---

**New tile: Stocks and indices**

Two sources, delayed quotes, the native currency with no conversion, and a free entry for whatever is missing.

## 1.71.0 - 2026-08-25

**Nouvelle tuile : Couleur Tempo**

Avec les jours restants de chaque couleur.

---

**New tile: Tempo colour**

With the days left in each colour.

## 1.70.0 - 2026-08-25

**Nouvelle tuile : Quotas IA**

Autorisation depuis la tuile ; PiBoard ne voit jamais le mot de passe.

---

**New tile: AI quotas**

Authorisation from the tile itself; PiBoard never sees the password.

## 1.69.0 - 2026-08-25

**Guide de demarrage rapide au premier lancement**

Et les reglages generaux passent sur trois colonnes.

---

**A quick start guide on first launch**

And the general settings move to three columns.

## 1.68.0 - 2026-08-25

**Ascenseur dans le plateau**

Molette, deux doigts en tactile, et defilement automatique vers une tuile posee hors champ.

---

**A scrollbar on the board**

Wheel, two fingers on touch, and automatic scrolling to a tile placed out of sight.

## 1.67.0 - 2026-08-20

**L'aide d'une tuile s'ouvre depuis sa fenetre de configuration**

---

**A tile's help opens from its settings window**

## 1.66.0 - 2026-08-20

**Bloc-notes : plusieurs notes en onglets, avec une couleur par note**

---

**Notes: several notes as tabs, each with its own colour**

## 1.65.0

**Bloc-notes : barre de mise en forme**

---

**Notes: a formatting toolbar**

## 1.63.0 - 2026-08-16

**Agenda : navigation dans la vue semaine**

Et un choix de disposition pour la grille.

---

**Calendar: navigating the week view**

And a choice of layout for the grid.

## 1.62.0 - 2026-08-16

**Catalogue de tuiles regroupe par familles**

---

**The tile catalogue grouped into families**

## 1.61.0 - 2026-08-16

**Cryptos : fenetre de courbe amelioree**

Reperes sur l'axe, logo de la crypto, couleurs personnalisables.

---

**Crypto: an improved chart window**

Axis guides, the coin's logo, customisable colours.

## 1.60.0 - 2026-08-16

**Cryptos : Binance en source principale**

Cours plus frais pour les monnaies courantes, CoinGecko en repli pour les plus confidentielles.

---

**Crypto: Binance as the main source**

Fresher prices for the common coins, CoinGecko as a fallback for the more obscure ones.

## 1.58.0 - 2026-08-15

**Page web : jusqu'a 5 sites en onglets**

---

**Web page: up to 5 sites as tabs**

## 1.57.0 - 2026-08-15

**Page web : affichage natif dans l'application de bureau**

Les sites qui refusaient d'apparaitre s'affichent enfin.

---

**Web page: native display in the desktop application**

Sites that refused to appear finally show up.

## 1.54.0 - 2026-08-15

**Deux nouveaux tiroirs de tuiles, en haut et a droite**

---

**Two new tile drawers, at the top and on the right**

## 1.53.0 - 2026-08-15

**Programme TV : grille plein ecran facon magazine**

Une ligne par chaine, blocs proportionnels a la duree, ligne du temps, zoom et recherche.

---

**TV guide: a full-screen magazine-style grid**

One row per channel, blocks sized by duration, a timeline, zoom and search.

## 1.52.0 - 2026-08-11

**Programme TV : recherche, favoris, progression, rappels**

---

**TV guide: search, favourites, progress, reminders**

## 1.51.0 - 2026-08-10

**Chaines TV : precedent/suivant et curseur de volume**

---

**Live TV: previous/next and a volume slider**

## 1.50.0 - 2026-08-09

**Chaines TV : pause et plein ecran**

---

**Live TV: pause and full screen**

## 1.48.0 - 2026-08-09

**Chaines TV : VLC transcode lui-meme**

Les flux que le navigateur refusait deviennent lisibles.

---

**Live TV: VLC transcodes by itself**

Streams the browser refused become playable.

## 1.46.0 - 2026-08-08

**Commandes de lecture pour les films et series**

---

**Playback controls for films and series**

## 1.45.0 - 2026-08-08

**ffmpeg propose a l'installation Windows**

---

**ffmpeg offered during the Windows install**

## 1.44.0 - 2026-08-08

**Chaines TV : mode « Compatibilite totale »**

---

**Live TV: a "Full compatibility" mode**

## 1.42.0

**Chaines TV : une solution au son muet**

---

**Live TV: a solution for muted sound**

## 1.41.0 - 2026-08-06

**Flux RSS : jusqu'a 3 flux dans la meme tuile**

---

**RSS feeds: up to 3 feeds in the same tile**

## 1.40.0

**Chaines TV : support complet de Xtream Codes**

Navigation a plusieurs niveaux, et les series.

---

**Live TV: full Xtream Codes support**

Multi-level navigation, and series.

## 1.39.0 - 2026-08-05

**Nouvelle tuile : Chaines TV**

Liste navigable, lecture HLS, plafond de qualite reglable ; seule la liste des chaines passe par PiBoard.

---

**New tile: Live TV**

A navigable list, HLS playback, an adjustable quality cap; only the channel list goes through PiBoard.

## 1.37.0 - 2026-08-02

**Nouveau champ « fuseau horaire », et des groupes dans les listes**

---

**A new "time zone" field, and groups in the drop-down lists**

## 1.36.0 - 2026-08-02

**Horloge : fuseaux multiples, numero de semaine, 5 alarmes, prochain evenement**

---

**Clock: multiple time zones, week number, 5 alarms, next event**

## 1.35.0 - 2026-08-02

**Sauvegarde et restauration completes**

Instantanes horodates, export et import de fichier, restauration protegee par confirmation.

---

**Full backup and restore**

Time-stamped snapshots, file export and import, a restore guarded by an explicit confirmation.

## 1.33.0 - 2026-08-02

**Aide : section « A propos », recherche dans le sommaire, captures d'ecran**

---

**Help: an "About" section, search in the contents, screenshots**

## 1.32.0 - 2026-08-01

**Astronomie : prochaine eclipse**

---

**Astronomy: the next eclipse**

## 1.31.0 - 2026-08-01

**Nouvelle tuile : Astronomie**

Phase de lune, passages ISS, planetes visibles.

---

**New tile: Astronomy**

Moon phase, ISS passes, visible planets.

## 1.30.0 - 2026-08-01

**Avions : compas en surimpression**

Position et opacite reglables.

---

**Planes: a compass overlay**

Adjustable position and opacity.

## 1.29.0 - 2026-08-01

**Courriel : bouton « Recharger » et liens cliquables reglables**

---

**Mail: a "Reload" button and clickable links you can switch off**

## 1.28.0 - 2026-07-31

**Nouvelle tuile : Courriel**

Strictement en lecture seule, contenu desinfecte, rien n'est stocke sur le PiBoard. Les mots de passe entrent dans un coffre chiffre.

---

**New tile: Mail**

Strictly read-only, sanitised content, nothing stored on the PiBoard. Passwords go into an encrypted vault.

## 1.26.0 - 2026-07-30

**Planification par tuile**

Une tuile peut ne s'afficher qu'a certaines heures ou certains jours.

---

**Per-tile scheduling**

A tile can show only at certain hours or on certain days.

## 1.25.0 - 2026-07-30

**Agenda : diagnostic detaille des calendriers recalcitrants**

---

**Calendar: detailed diagnosis for stubborn calendars**

## 1.23.0 - 2026-07-26

**Radar meteo : couche vent**

Densite reglable, vitesse en km/h.

---

**Weather radar: a wind layer**

Adjustable density, speed in km/h.

## 1.22.0 - 2026-07-26

**Nouvelle tuile : Sports mecaniques**

---

**New tile: Motorsport**

## 1.21.0 - 2026-07-26

**Trajet : suggestions d'adresse cliquables**

---

**Commute: clickable address suggestions**

## 1.20.0 - 2026-07-26

**Trajet : validation d'adresse en direct**

---

**Commute: live address validation**

## 1.19.0 - 2026-07-26

**Flux RSS : veritable mode lecture**

Avec l'illustration fournie par le flux.

---

**RSS feeds: a proper reading mode**

With the illustration the feed provides.

## 1.18.0

**Trajet : trafic reel, comparaison au temps habituel, heure de depart conseillee**

---

**Commute: real traffic, comparison with the usual time, suggested departure**

## 1.17.0 - 2026-07-26

**Meteo : vue detaillee au clic, et « pluie dans ~X min »**

---

**Weather: a detailed view on click, and "rain in ~X min"**

## 1.16.0

**Qualite de l'air : reglages pollens independants par affichage**

---

**Air quality: pollen settings independent per display**

## 1.15.0 - 2026-07-25

**Avions : trajet au clic**

---

**Planes: the route on click**

## 1.14.0 - 2026-07-25

**Radar meteo : legende des couleurs**

Et la section « Nouveautes » apparait dans l'aide.

---

**Weather radar: a colour legend**

And the "What's new" section appears in the help.

## 1.13.0 - 2026-07-25

**Flux RSS : articles cliquables avec popup de lecture**

---

**RSS feeds: clickable articles with a reading popup**

## 1.12.0

**Nouvelle tuile : Avions en vue**

---

**New tile: Planes overhead**

## 1.11.0

**Nouvelle tuile : Radar meteo**

---

**New tile: Weather radar**

## 1.10.0

**Nouvelle tuile : Agenda**

---

**New tile: Calendar**

## 1.9.0

**Nouvelle tuile : Qualite de l'air**

En version compacte ou detaillee.

---

**New tile: Air quality**

In a compact or a detailed form.

## 1.8.0 - 2026-07-25

**« Saint du jour » dans les tuiles Horloge et Meteo**

---

**"Saint of the day" in the Clock and Weather tiles**

## 1.7.0 - 2026-07-23

**Application de bureau Windows**

Avec mise a jour automatique et lancement au demarrage de la session.

---

**Windows desktop application**

With automatic updates and launch at session start.

## 1.5.0

**Nouvelle tuile : Programme TV**

TNT francaise et Canal+.

---

**New tile: TV guide**

French digital terrestrial channels and Canal+.

## 1.4.0

**Bibliotheque de configurations de tuiles reutilisables**

---

**A library of reusable tile configurations**

## 1.3.0

**Menu de sortie a deux options**

Reinitialiser le tableau de bord, ou revenir au bureau.

---

**An exit menu with two options**

Reset the dashboard, or return to the desktop.

## 1.2.0

**Nouvelle tuile : Analyse reseau**

---

**New tile: Network scan**

## 1.1.0

**Ecran de veille avec retour automatique, et diaporama depuis une cle USB**

---

**A screen saver with automatic return, and a slideshow from a USB stick**

## 1.0.0

**Premiere version**

Horloge, Meteo, Carte de trafic, Trajet domicile-travail, Flux RSS, Diaporama, Classement, Citation du jour. Avec le mode tactile, le clavier virtuel, l'economiseur d'ecran et l'aide integree.

---

**First release**

Clock, Weather, Traffic map, Commute, RSS feeds, Slideshow, Standings, Quote of the day. With touch mode, the on-screen keyboard, the screen saver and the built-in help.
