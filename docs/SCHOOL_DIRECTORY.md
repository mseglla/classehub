# Directori híbrid de centres

Decisió de producte acceptada · Fase 4 · Implementació pendent

Una família pot començar amb una sola classe sense esperar l’AFA. Un catàleg tancat exclouria centres absents i l’entrada lliure com a única via multiplicaria els duplicats. Combinem cerca i alta manual.

## Recorregut mòbil

1. Qui té una invitació continua pel [flux d’accés](INVITATIONS.md) sense haver de buscar l’escola.
2. Qui tria «Crear una classe» busca el centre per nom i municipi. Els resultats mostren només dades públiques que permeten distingir centres homònims.
3. «No trobo el meu centre» permet introduir nom, municipi i territori. També funciona si falla el directori. La referència provisional queda dins la comunitat i no es publica al cercador.
4. L’adult indica curs escolar i nom de la classe, crea el grup i convida altres adults. Només administra el grup creat. No cal un cens previ.
5. Si més endavant l’AFA acredita la representació del centre, pot proposar la incorporació de cada grup. El responsable del grup revisa els permisos i accepta explícitament. Si declina, el grup segueix funcionant de forma independent.

## Límits d’accés

- Seleccionar un centre no acredita pertinença ni representació. El cercador no revela si hi ha grups actius, delegats, infants o famílies.
- Cada vinculació es valida per separat. Un germà en una altra classe requereix autorització pròpia.
- Coincidències de nom, municipi o codi no fusionen grups ni amplien permisos. Corregir una referència provisional conserva identitats, historial i invitacions amb el mateix abast.

## Proposta tècnica per al primer pilot

Font candidata per a Catalunya — Generalitat de Catalunya, [Directori de centres docents anual. Base 2020](https://analisi.transparenciacatalunya.cat/ca/Educaci-/Directori-de-centres-docents-anual-Base-2020/kvmv-ahh4/about_data).

Abans d’importar, verificar llicència, atribució, cobertura temporal, camps i unicitat amb una mostra. Mapar codi de centre com a text, nom, municipi i territori. Si hi ha diversos cursos, seleccionar l’edició vigent validada. Excloure contactes. Conservar font i edició.

Utilitzar un identificador intern estable independent del proveïdor. Actualitzar en segon pla i mantenir l’última versió vàlida si falla la càrrega. La baixa d’un centre al catàleg no elimina comunitats. Revisar la proposta en incorporar un segon territori.

## Criteris d’acceptació

- Dos centres homònims es poden distingir al mòbil sense revelar activitat privada.
- Amb el catàleg indisponible, una família crea la classe i pot convidar altres adults.
- Dos creadors independents del mateix centre no veuen dades de l’altre grup.
- Una AFA verificada incorpora un grup que ho accepta i no obté accés al que ho rebutja.
- Una actualització del directori no canvia cap permís ni duplica classes.
