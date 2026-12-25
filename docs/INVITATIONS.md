# Autorització de vinculacions · model B+C

## Pilot actual · Bloc 1 en producció

Des del 25/12/2026, les [altes administratives](../sql/secure_family_registration_rollout.md#incorporació-durant-el-pilot) requereixen la verificació manual d’un administrador o delegat de la classe. L’enllaç antic explica com contactar-hi sense desar cap sol·licitud. Les famílies existents conserven l’accés amb el PIN compartit. Les [17 famílies pendents de revisió](PROJECT_STATUS.md) continuen actives.

Actualment, qualsevol correu associat a la fitxa permet recuperar l’accés. Cal comprovar que pertany a una persona autoritzada abans de desar-lo.

## Model futur acordat · Què autoritzem

La identitat personal i les dues vies B+C continuen pendents d’implementació. El model següent exigeix autorització independent per a cada infant i cada vinculació.

Cada adult té un compte personal. ClasseHub registra quins infants pot gestionar, en quina classe i curs, i quines accions té permeses. No demana parentiu, convivència, estat civil ni relacions entre adults. Un contacte d’emergència no adquireix accés pel fet de constar a la fitxa.

Un adult pot tenir diversos infants vinculats i un infant pot tenir diversos adults autoritzats. Cada vinculació es resol per separat. Ni el cognom, ni un correu compartit, ni la pertinença a una altra classe autoritzen a consultar o gestionar un infant. No fusionar registres automàticament.

## Incorporació d’infants amb cens opcional

Decisió acordada. El delegat pot crear la classe i compartir l’enllaç sense conèixer els noms ni els cognoms dels infants. Pot indicar el nombre previst d’infants i modificar-lo més endavant. És una estimació per al seguiment de la classe, sense efectes sobre els permisos ni les places.

- **Sense cens, recorregut principal.** L’adult aporta les dades mínimes de l’infant en la sol·licitud. Durant la revisió, el delegat resol si cal crear la matrícula o vincular la petició a una d’existent.
- **Amb cens parcial o complet.** Si disposa de dades autoritzades, el responsable pot preparar fitxes individualment o importar-les. Els infants que falten segueixen el recorregut anterior. Una fitxa prèvia no concedeix accés a ningú.
- **Evitar repeticions.** Un cop acreditat el dret a veure la fitxa concreta, l’adult confirma la informació disponible i completa només els camps necessaris que falten. Pot indicar un error sense sobreescriure automàticament les dades compartides. Un enllaç genèric mai ofereix un selector de noms ni suggereix coincidències.

### Casos d’acceptació

- Dues sol·licituds pel mateix infant es poden resoldre en una matrícula i dos vincles independents. Dos infants homònims es poden mantenir separats. Revisar coincidències també quan arriba un cens després de les primeres altes.
- Per mesurar l’adopció, comptar una vegada cada matrícula activa amb almenys un adult autoritzat. Excloure fitxes sense vincle i sol·licituds pendents. Amb 14 infants vinculats, 23 adults i 17 infants previstos, mostrar 14 de 17 (82,4 %).
- Sense previsió, mostrar el recompte absolut. Si se supera la previsió, suggerir revisar-la sense bloquejar altes ni mostrar un percentatge enganyós.

L’alta es pot completar sense compartir l’aniversari. Els responsables habilitats poden [canviar la visibilitat](BIRTHDAYS.md) des de la classe o la fitxa de l’infant, independentment de la participació en festes.

## Dos recorreguts al mòbil

### B · Invitació d’un adult autoritzat

1. Des de la fitxa d’un infant, un adult amb permís per convidar tria «Convida un altre adult». Si en gestiona diversos, veu clarament quin infant ha seleccionat.
2. La persona convidada acredita el contacte destinatari i entra al seu compte o en crea un. Obrir l’enllaç no consumeix la invitació.
3. En confirmar, el servidor torna a comprovar el destinatari, la vigència, els permisos de qui convida i la política de la classe. Si cal aprovació, deixa la petició pendent. L’enllaç per si sol no concedeix accés.

### C · Sol·licitud independent

1. Un adult pot demanar accés des de l’enllaç de la classe sense dependre d’un altre adult. Acredita el contacte i aporta la informació mínima perquè el delegat pugui identificar la vinculació.
2. El delegat revisa les sol·licituds de la seva classe i pot aprovar, rebutjar o demanar aclariments. La persona sol·licitant no veu el cens ni rep confirmació de si hi consta un infant.
3. Si és el primer adult autoritzat, aquesta via permet començar sense una invitació prèvia. El delegat també pot iniciar una invitació individual dins del seu àmbit.

## Política inicial proposada, pendent d’acord

Exigir aprovació del delegat en totes dues vies durant el pilot. Si el delegat és part interessada, derivar la decisió a un altre responsable autoritzat. Cal definir com es resol el cas d’un únic delegat i com es verifica el primer responsable d’una classe independent.

## Criteris d’acceptació

- Mantenir tancat l’accés directe a `self_register_family` i impedir vies alternatives d’alta lliure. Sense vinculació activa, cap PIN nou, agenda privada ni accés a l’infant.
- El servidor determina l’escola, la classe i el curs. Una invitació caducada, revocada, substituïda, reenviada a un altre contacte o consumida no activa cap accés indegut.
- Dues peticions simultànies, fins i tot una per cada via, produeixen com a màxim un vincle actiu per adult, infant i matrícula. Consum i canvi d’estat són atòmics. No duplicar infants ni respostes per infant.
- Revocar un vincle deixa sense efecte aquell permís també en sessions obertes. La resta de vincles es mantenen. Un adult no pot revocar unilateralment l’accés d’un altre pel fet de compartir infant.
- Mantenir separats contactes, credencials i preferències personals. No incloure dades de menors ni secrets d’invitació en registres o analítica.
- Preservar els accessos actuals durant la transició. Provar amb dades sintètiques, transport simulat, dos infants a la mateixa classe, germans en escoles diferents, canvis de curs i intents entre classes. La reversió no ha de reobrir l’alta lliure.

## Decisions obertes

Acordar l’autoritat d’aprovació de B, la verificació del contacte, els terminis de caducitat, la gestió d’excepcions, la migració dels PIN i les excepcions a la [renovació automàtica sense canvis](SCHOOL_YEARS.md). L’inici de sessió persistent ha de respectar els permisos vigents en cada accés.
