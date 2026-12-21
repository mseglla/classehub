# Canvi de curs escolar

Fase 3. Model de continuïtat, nivells de gestió, renovació automàtica sense canvis i consulta de l’històric reservada als delegats acordats. Detalls de l’assistent i de la coordinació pendents de validació. Implementació pendent.

## Com decidim si continua la comunitat

| Decisió | Què passa amb la comunitat |
| --- | --- |
| El grup avança junt | 1r A passa a 2n A i 1r B a 2n B. Cada línia conserva el seu identificador. Els grups que ja feien 2n continuen cap a 3r amb els seus propis identificadors. |
| Mantenim la classe | La comunitat estable conserva la identitat mentre es renoven parcialment els infants i evolucionen els subgrups. |
| Reorganitzem els grups | Si es refan les dues línies, es creen dues comunitats noves. Cada destinació autoritza les vinculacions sense heretar permisos ni historial. |
| Finalitzem l’etapa | Es tanca l’edició sense crear-ne una de nova. Les famílies conserven els comptes. |

El responsable tria el recorregut. Un canvi puntual d’infant no obliga a reorganitzar tot el grup. La coincidència de nom, nivell o lletra mai determina la identitat.

## Qui prepara el canvi

El delegat pot gestionar la seva classe sense intervenció de l’AFA. Una escola o AFA verificada pot preparar diverses classes en un mateix assistent, exclusivament dins l’àmbit de gestió que li hagin autoritzat. Tots dos recorreguts apliquen les mateixes regles per classe. La verificació institucional per si sola no permet consultar censos ni incorporar grups independents.

Proposta de coordinació per al pilot. Compartir un únic esborrany per comunitat d’origen i curs de destí. Si el delegat ja ha començat, l’assistent de l’escola recupera la feina feta. Si dues persones editen alhora, mostrar els canvis abans de desar sobre una versió més recent. En una redistribució, enllaçar els esborranys a les mateixes destinacions per crear cada grup una sola vegada. Revisar conjuntament les destinacions compartides i permetre que les classes independents avancin.

## Què es conserva

La comunitat té un identificador estable. Cada curs té una edició de la classe amb nom, dates, subgrups i responsables propis. El nom pot canviar i repetir-se. El nivell educatiu de l’infant i el seu subgrup són independents. Cap dels dos exigeix una data de naixement.

El compte de l’adult es conserva. Cada [autorització](INVITATIONS.md) concreta adult, infant, edició i permisos. Una proposta de continuïtat no dona accés. Els rols de gestió tenen abast i vigència propis. Administrar una edició no acredita cap relació amb un infant.

## Assistent del delegat al mòbil

1. **Preparar el curs següent.** Un responsable vigent pot iniciar l’esborrany sense AFA. Proposar el curs següent, deixar editar dates i zona horària i mostrar quan acabarà l’accés actual. Un segon responsable obre el mateix esborrany. El curs actual continua operatiu.
2. **Triar com evoluciona la classe.** Oferir «El grup avança junt», «Mantenim la classe», «Reorganitzem els grups» i «Finalitzem l’etapa». En finalitzar, passar directament a la revisió del tancament sense demanar nous responsables. Copiar només la configuració seleccionada. Proposar canvis amb regles editables. Mostrar excepcions i permetre corregir cada infant.
3. **Revisar continuïtats.** Classificar cada infant com a «Continua», «Marxa» o «Pendent». Per a qui continua, revisar per separat els adults i permisos vigents. Permetre aprovar en bloc les files revisades amb un resum previ. Afegir incorporacions amb invitació o sol·licitud, amb cens opcional.
4. **Renovar responsables.** Permetre renovar el rol propi explícitament o proposar un relleu amb acceptació del destinatari. Cal almenys un responsable confirmat per activar l’edició. Recomanar-ne dos. Si falta relleu, conservar l’esborrany i aplicar les [regles de continuïtat](SCHOOL_DIRECTORY.md#continuïtat-i-relleu). No allargar privilegis caducats.
5. **Revisar i programar.** Mostrar les dates, responsables, altes, baixes, pendents i avisos afectats. Permetre desar sense enviar res. Confirmar per separat l’enviament de peticions i la programació. Els pendents individuals no bloquegen la resta del grup.

## Exemples de configuració

| Situació | Proposta de l’assistent | Revisió necessària |
| --- | --- | --- |
| Grup que passa d’I3 a I4 | Conservar la comunitat i proposar I4 | Excepcions i canvis de nom |
| Orenetes amb tres edats | Menuts passen a mitjans, mitjans a grans i grans surten del grup | Confirmar cada excepció i convidar els nous menuts |
| Grup sense subgrups | Ometre el pas de subgrups | Revisar continuïtat i responsables |
| Dues classes es redistribueixen | Preparar destinacions independents | Cada destinació autoritza les seves altes sense veure censos aliens |

Les regles les configura cada comunitat. Sortir d’una classe no implica sortir de l’escola. Si canvia la comunitat o l’escola, seguir una nova invitació o sol·licitud sense traspassar fitxes entre centres. Una baixa a mig curs revoca l’accés afectat des de la data efectiva i invalida les continuïtats que en depenien.

## Què veu cada adult

**Sense canvis, la continuïtat és automàtica.** Quan el responsable valida la continuïtat i s’activa l’edició, la [PWA](PWA.md) mostra la nova agenda sense exigir cap confirmació anual a l’adult. Si la sessió continua vigent, no cal identificar-se de nou.

El criteri proposat és comprovar cada vinculació per separat. Han de continuar el mateix adult autoritzat i el mateix infant, dins la mateixa escola i comunitat i amb els mateixos permisos. Una promoció ordinària de nivell, nom o subgrup és compatible amb la continuïtat si no modifica l’abast d’accés. No es renoven automàticament els càrrecs de delegat.

**Amb canvis, revisar només la vinculació afectada.** Si un germà canvia de comunitat, seguir el flux d’autorització de destinació sense aturar la renovació de l’altre. Les propostes pendents no donen accés. Una baixa o revocació no es pot revertir mitjançant la renovació. Permetre comunicar errors sense bloquejar la resta de l’agenda.

La visibilitat dels [aniversaris](BIRTHDAYS.md) comença desactivada per a la nova edició. Es pot modificar més endavant. La decisió no bloqueja la continuïtat.

## Activació i tancament

- Cada edició passa d’esborrany a programada, activa i tancada. Les dates són pròpies de la comunitat. Permetre un interval d’estiu sense edició activa. Evitar solapaments en la mateixa comunitat. No imposar una data global.
- En activar, tornar a validar responsables, permisos d’origen i aprovacions. Una revocació posterior a la proposta preval. Si falta responsable, suspendre l’activació i avisar sense reobrir l’edició anterior. El servidor aplica la vigència encara que el procés programat es retardi.
- Tancar l’edició anterior a la data prevista. Caducar les seves invitacions i aturar recordatoris i notificacions pendents. Revalidar destinataris abans de cada enviament. Revisar els esdeveniments que travessen el canvi de curs abans de programar-lo.
- L’agenda mostra només edicions autoritzades. Actualitzar la memòria cau i els accessos directes sense reinstal·lar. No copiar respostes, vots, assistència, missatges ni esdeveniments. En tancar, retirar el contingut de l’edició de l’agenda familiar i de la memòria cau.
- Permetre cancel·lar abans d’activar. Si es modifica el destí o l’abast, invalidar les confirmacions afectades. Després d’activar, corregir les vinculacions amb traçabilitat. Registrar actor, moment, àmbit i resultat. Evitar duplicats amb operacions transaccionals i idempotents.

## Històric dels cursos tancats

Només els delegats poden consultar l’històric. Les famílies no hi accedeixen, encara que haguessin participat en aquell curs. Ser administrador d’escola o de l’AFA no atorga aquest permís.

Per al pilot proposem que els delegats vigents puguin consultar en mode de lectura els cursos anteriors de la seva comunitat des de l’administració. Comprovar rol i àmbit al servidor i a la base de dades en cada consulta. En acabar el càrrec, retirar l’accés també per enllaços antics i sessions obertes. Una classe de nova creació no hereta l’arxiu d’una altra amb el mateix nom. Abans del desplegament cal delimitar continguts consultables, finalitat, terminis i eliminació.

## Proves d’acceptació previstes

Comprovar que una promoció ordinària no demana confirmació i que un germà amb canvi de comunitat queda pendent per separat. Verificar la lectura de l’arxiu pel delegat vigent i la denegació a familiars, antics delegats, delegats d’una altra comunitat i administradors sense delegació, també per API i amb la sessió anterior al tancament.

Amb dades sintètiques i enviaments simulats, provar els quatre exemples i comprovar que un segon intent no duplica edicions, permisos ni avisos. Provar també dos germans en escoles amb calendaris diferents, dos adults amb respostes diferents, una revocació entre revisió i activació, un delegat que deixa el càrrec però continua com a familiar, un enllaç antic i una baixa a mig curs. Verificar que una classe pendent no interromp les altres.

Simular 1r A, 1r B, 2n A i 2n B alhora. Comprovar que el nou 2n A conserva la identitat de l’antic 1r A i no rep dades de l’antic 2n A. Repetir amb una redistribució i comprovar que només es creen dues destinacions. Provar l’edició simultània del delegat i l’escola, una classe fora de l’àmbit institucional i un tancament sense successor.

Abans del pilot, assignar les classes actuals a una edició inicial sense canviar els accessos vigents. Assajar la migració i la reversió en local. Mesurar temps de preparació, rectificacions, propostes pendents i intervencions tècniques.
