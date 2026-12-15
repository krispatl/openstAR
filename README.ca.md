[English](README.md) · **Català**

[![Laboratori Constel·lació · Espronceda Institute of Art & Culture · Generalitat de Catalunya, Departament de Cultura](docs/media/institutions.png)](https://www.espronceda.net/ca/constellation-lab/)

# openstAR

**Un estudi de realitat augmentada al web (WebAR) de codi obert per a artistes i creadors, desenvolupat pel Laboratori Constel·lació a [Espronceda](https://www.espronceda.net/ca/).**

Col·loca una escultura damunt d’un cartell, anima una làmina o dona vida a la invitació d’una exposició. Quick Studio processa les obres al teu dispositiu. Advanced Studio puja els recursos del projecte al teu servidor.

![La làmina de Solar Knot i dues vistes de l’escultura en rotació, de front i de costat](docs/media/solar-knot.gif)

**Solar Knot** · La vista lateral mostra a quina distància de la làmina flota l’escultura. [Mira la prova amb una càmera simulada](docs/tracking.jpg).

**[Informe i resultats de l’R+D experimental](docs/research.md)** · **[Format de les escenes](advanced/docs/manifest.md)** · **[Llicència MIT](LICENSE)**

## Com posar en marxa els dos estudis

Fes servir Node 24. Des de l’arrel d’una còpia acabada de clonar del repositori, executa les ordres següents.

```sh
npm ci
cd advanced
npm ci
npm run build
npm start
```

Obre http://127.0.0.1:8787/studio/ i introdueix la clau que trobaràs a `advanced/data/admin-token`. Si vols treballar sense iniciar sessió, tria **Quick Studio** a la pantalla d’accés. Exporta el projecte en format ZIP i, a Advanced Studio, tria **Import ZIP or manifest** per afegir-hi capes, text, vídeo, àudio, partícules, gestos i animació. La transferència només funciona en aquest sentit. Conserva el ZIP original.

![Advanced Studio amb una escultura importada](docs/advanced.jpg)

Per a 8th Wall, fes servir una làmina vertical de proporció 3∶4. Deixa en blanc els camps del motor i de les dades de la imatge de referència per utilitzar el sistema de seguiment integrat. Per a MindAR, selecciona el proveïdor i compila les imatges de referència. Prova l’escena, publica’n una versió i fes clic al codi QR per descarregar-lo. El codi obre el visor. Mantén la làmina dins del camp de visió de la càmera perquè el sistema pugui seguir l’obra.

Advanced Studio utilitza una sola clau d’operador. Serveix l’aplicació per HTTPS, configura `PUBLIC_URL` i `ADMIN_TOKEN` i conserva les dades de `DATA_DIR` en un directori persistent fora de l’arrel pública del web. Els fitxers que hi pugis seran accessibles per URL fins i tot abans de publicar l’escena. Quan actualitzis recursos publicats, fes servir noms de fitxer nous. Mantén la clau d’operador en secret. Per defecte, el servidor només accepta connexions locals. Els paquets interns `@tether` conserven els noms originals.

## Quick Studio

![L’exemple Solar Knot obert a openstAR](studio.jpg)

## Crea la primera peça

1. Comença amb Solar Knot o tria **Replace print**. Fes servir un JPG o PNG amb detall, formes ben diferenciades i contrast, de com a mínim 480 × 640 píxels. L’editor retalla la part central de la imatge en format vertical 3∶4.
2. Fes clic a la miniatura de l’obra per carregar un GLB autònom, sense compressió i amb les textures incorporades. Arrossega l’obra per moure-la. Per canviar-ne l’escala, ajunta o separa dos dits o fes servir la roda del ratolí. Passa a **Side view** per ajustar la profunditat. Una unitat equival a l’alçada de la làmina. **Play animation** reprodueix el primer clip.
3. Tria **Save print**. Imprimeix exactament el retall que has desat o mostra’l en una segona pantalla.
4. Tria **Export site**. Conserva el ZIP com a projecte editable. Amb **Open ZIP** el podràs recuperar. Si tornes a carregar l’editor, perdràs els canvis que no hagis desat.
5. Descomprimeix el ZIP i puja la carpeta a un servei d’allotjament de llocs estàtics amb HTTPS, com ara Cloudflare Pages. Deixa `index.html` a l’arrel del lloc i conserva la carpeta `engine`. El lloc exportat no necessita cap ordre de compilació, clau de compte ni base de dades.
6. Obre l’URL publicada al mòbil, toca **Start AR**, permet l’accés a la càmera i enquadra tota la làmina. Mantén-la a la vista. Abans d’imprimir tot el tiratge, fes una prova des de la distància prevista a la instal·lació.

## Com executar o allotjar l’editor

Fes servir Node.js 22 o 24 i npm.

```sh
npm ci
npm start
```

Obre http://127.0.0.1:4173. Reinicia el servidor si edites els fitxers HTML o CSS estàtics. Per allotjar l’editor pel teu compte, executa `npm run build` i serveix el contingut de `dist/` per HTTPS. L’editor no funciona si obres l’HTML directament des del disc.

## Abast i proves

Quick Studio admet una imatge plana de referència i una obra per escena. Utilitza el motor de 8th Wall amb llicència MIT per al seguiment d’imatges, Three.js per a la renderització i fflate per als fitxers ZIP. El component binari de seguiment de l’entorn té una llicència independent i no s’hi inclou. Quan es perd el seguiment, l’obra s’amaga. Les làmines amb molts reflexos, patrons repetitius o pocs detalls poden dificultar el seguiment. Per als mòbils, tria models lleugers. No s’admeten Draco, KTX2 ni les sol·licituds de recursos externs.

Per fer una prova ràpida, canvia el títol i la mida, exporta el projecte, torna a obrir l’arxiu i comprova que es conserven tots dos valors. Allotja el lloc exportat de manera independent, enfoca la làmina desada, treu-la de l’enquadrament i torna-la a enfocar. Als dispositius que vulguis utilitzar, comprova que es reprodueix la primera animació i que pots recuperar l’accés a la càmera si es denega el permís.

L’editor i l’exemple es distribueixen amb llicència MIT. Els avisos de tercers són a `licenses.txt`. Conserves els drets sobre les teves obres. Aquest projecte independent no té cap vinculació amb Niantic Spatial.

## Publicació independent amb Quick Studio (opcional)

Executa `npm run publish-site` i obre http://127.0.0.1:4180. Cada vegada que s’inicia, el servei de publicació local escriu una clau de sessió nova a `data/session-key`, llevat que hagis definit `ADMIN_TOKEN`. A **Publish & share**, introdueix la clau i el tram final de l’URL. Si tornes a publicar amb el mateix identificador, substituiràs la versió en línia. **Unpublish** retira l’enllaç i conserva els fitxers de les revisions al disc. Desa a part un ZIP editable.

Per a l’ús públic, situa el servei darrere d’un servidor intermediari invers HTTPS, amb un directori `DATA_DIR` persistent i una clau `ADMIN_TOKEN` robusta. Defineix explícitament `HOST` i `PORT` per al teu entorn. El servei admet un sol operador. Qualsevol persona que tingui la clau pot substituir qualsevol projecte. Els recursos publicats són públics. El servidor utilitza el seu propi reproductor i ignora els scripts que hi pugis. L’editor estàtic també genera codis QR descarregables a partir de l’URL que li indiquis.

Els ZIP inclouen `manifest.json`, `print.json` i `art.glb` per intercanviar dades amb Advanced Studio. El fitxer `project.json` original continua sent editable a Quick Studio. Una transformació del node pare converteix les unitats d’alçada en unitats d’amplada. La transformació del node fill conserva l’origen del model un cop ajustat. Per actualitzar un ZIP antic, obre’l i torna’l a exportar.
