# Autorització de vinculacions · model B+C

## Pilot actual · Bloc 1 en producció

Des del 25/12/2026, les [altes administratives](../sql/secure_family_registration_rollout.md#incorporació-durant-el-pilot) requereixen la verificació manual d’un administrador o delegat de la classe. L’enllaç antic explica com contactar-hi sense desar cap sol·licitud. Les famílies existents conserven l’accés amb el PIN compartit. Les [17 famílies pendents de revisió](PROJECT_STATUS.md) continuen actives.

Actualment, qualsevol correu associat a la fitxa permet recuperar l’accés. Cal comprovar que pertany a una persona autoritzada abans de desar-lo.

## Model futur acordat · Què autoritzem

La identitat personal i les dues vies B+C continuen pendents d’implementació. El servidor comprovarà per separat l’autorització de cada adult per a cada infant i matrícula.

Cada adult té un compte personal. ClasseHub registra quins infants pot gestionar, en quina classe i curs, i quines accions té permeses. No demana parentiu, convivència, estat civil ni relacions entre adults. Un contacte d’emergència no adquireix accés pel fet de constar a la fitxa.

Un adult pot tenir diversos infants vinculats i un infant pot tenir diversos adults autoritzats. Cada vinculació es resol per separat. Ni el cognom, ni un correu compartit, ni la pertinença a una altra classe autoritzen a consultar o gestionar un infant. No fusionar registres automàticament.

### Procedència i perfil

- **Independent.** Té vigència pròpia. Cap altre adult pot retirar-la unilateralment pel fet de compartir la gestió de l’infant.
- **Delegada.** Depèn de l’autorització de qui convida per a la mateixa matrícula. No pot superar els permisos delegables vigents. Si l’origen perd vigència, la delegació deixa de donar accés.

Els tres perfils inicials modificables són **gestió completa**, **participació** i **consulta**. El perfil determina les accions permeses. La procedència determina de quina autorització depenen. Un perfil de gestió completa per a un infant no atorga un càrrec de classe.

Registrar qui concedeix, modifica o revoca un vincle, quan, en quin àmbit i amb quin resultat. Evitar dades identificatives dels infants i secrets d’invitació al registre.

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

1. En triar «Convida un altre adult», qui convida pot seleccionar un o diversos infants en una mateixa operació. Per a cada infant i matrícula, tria un perfil i pot modificar-lo o revocar la vinculació per separat dins dels seus permisos.
2. La persona convidada acredita el contacte destinatari i entra al seu compte o en crea un. Obrir l’enllaç no consumeix la invitació.
3. En crear i en confirmar la invitació, el servidor valida per separat cada autorització, inclosos el destinatari, la vigència, els permisos de qui convida, el perfil triat i la política de la classe. Una invitació delegada ordinària vàlida s’accepta sense aprovació rutinària del delegat. Si cal revisió excepcional, la petició queda pendent. L’enllaç per si sol no concedeix accés.

### C · Sol·licitud independent

1. Un adult pot demanar accés des de l’enllaç de la classe sense dependre d’un altre adult. Acredita el contacte i aporta la informació mínima perquè el delegat pugui identificar la vinculació.
2. La via C requereix revisió. El recorregut proposat preveu que el delegat de la classe pugui aprovar, rebutjar o demanar aclariments. La persona sol·licitant no veu el cens ni rep confirmació de si hi consta un infant.
3. Si és el primer adult autoritzat, aquesta via permet començar sense una invitació prèvia. El delegat també pot iniciar una invitació individual dins del seu àmbit.

## Criteris d’acceptació

- Mantenir tancat l’accés directe a `self_register_family` i impedir vies alternatives d’alta lliure. Sense vinculació activa, cap PIN nou, agenda privada ni accés a l’infant.
- El servidor determina l’escola, la classe i el curs. Una invitació caducada, revocada, substituïda, reenviada a un altre contacte o consumida no activa cap accés indegut.
- En una mateixa invitació, modificar el perfil o revocar el vincle d’una matrícula deixa intactes els altres. Ni el selector ni les respostes del servidor revelen l’existència d’infants fora de l’àmbit autoritzat de cada persona.
- Dues peticions simultànies, fins i tot una per cada via, produeixen com a màxim un vincle actiu per adult, infant i matrícula. Consum i canvi d’estat són atòmics. No duplicar infants ni respostes per infant.
- Revocar un vincle deixa sense efecte aquell permís i les delegacions que en depenen, també en sessions obertes. Els vincles independents es mantenen. Provar que retirar una delegació no anul·la una autorització independent obtinguda per la via C.
- Mantenir separats contactes, credencials i preferències personals. No incloure dades de menors ni secrets d’invitació en registres o analítica.
- Preservar els accessos actuals durant la transició. Provar amb dades sintètiques, transport simulat, dos infants a la mateixa classe, germans en escoles diferents, canvis de curs i intents entre classes. La reversió no ha de reobrir l’alta lliure.

## Decisions obertes

- Definir les capacitats inicials i modificables de cada perfil, qui pot convidar, si s’admet subdelegació i com es resolen invitacions coincidents o el pas a un vincle independent.
- Concretar com s’acredita el contacte, els terminis de caducitat i les excepcions de B. Decidir qui concedeix el primer vincle independent i qui resol les peticions quan el delegat és part interessada o l’únic responsable.
- Acordar com es verifica el primer responsable d’una comunitat i quines excepcions requereixen revisió en la [renovació automàtica sense canvis](SCHOOL_YEARS.md).
