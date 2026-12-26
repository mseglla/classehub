# Arquitectura de ClasseHub

## Estat implementat al pilot

React i Vite serveixen la interfície mòbil. Vercel allotja l’aplicació i les funcions HTTP. Supabase proporciona PostgreSQL, Auth i PostgREST. El pilot admet diverses classes. La incorporació autònoma d’escoles encara està pendent.

### Recorregut familiar

1. La ruta identifica la classe sol·licitada. Les PWA instal·lades tenen context propi per classe. Afegir-ne una encara requereix configuració al codi i reconstrucció.
2. El [client familiar](../src/utils/classFamilyData.js) envia classe, PIN, acció i entrada per POST a [class-family-data](../api/class-family-data.js). El cos conté informació confidencial. Evitar enregistrar-lo.
3. L’API limita peticions, valida l’acció i l’àmbit dels recursos i invoca les operacions previstes amb privilegis de servidor. Els errors no han d’activar accessos alternatius.
4. La [fase 2 d’aïllament](../sql/class_family_isolation_rollout.md) restringeix les RPC familiars amb PIN. La recuperació continua separada i només utilitza fitxes actives i contactes existents de la classe.

### Alta i recordatoris en producció

El [Bloc 1](PROJECT_STATUS.md) tanca l’autoregistre també a la base de dades. S’ha revocat `EXECUTE` sobre `self_register_family` per a `PUBLIC`, `anon`, `authenticated` i `service_role`. La ruta antiga és informativa i l’API de benvinguda retorna HTTP 410. Després de la [verificació manual](../sql/secure_family_registration_rollout.md#incorporació-durant-el-pilot), un administrador o delegat de la classe fa l’alta des d’AdminPage amb Supabase Auth i RLS per classe. Qualsevol correu associat pot recuperar l’accés encara que no rebi recordatoris.

Les dues API de recordatoris comproven els permisos sobre la classe del recurs. Els [recordatoris d’organització](../api/send-reminders.js) consulten els contactes de les famílies actives validades de la classe. Els [de votacions](../api/send-poll-reminders.js) exigeixen `targetPollId` i `mode`. El mode `test` només utilitza el correu confirmat del compte autenticat i omet el PIN. El mode `bulk` s’adreça als contactes habilitats de famílies pendents de votar. Les peticions antigues o mixtes es rebutgen sense enviar.

### Dependències actuals

- `ch_families` concentra la fitxa de classe i el PIN compartit. El catàleg local de referència conté onze taules amb `family_id` que cobreixen participació, contactes, comunicacions, recordatoris, subscripcions i ús de la PWA. La unicitat de classe i nom impedeix representar homònims. Algunes claus foranes eliminen dades en cascada.
- `ch_admin_class_permissions` vincula comptes d’Auth amb rols de gestió per classe. Els avisos generals es distribueixen per `school_id`.
- Preview comparteix la base de producció. Les proves amb Auth i PostgREST s’han de fer en entorns aïllats, amb dades sintètiques i transports simulats o desactivats.

## Arquitectura objectiu aprovada

Bloc 2.1 aprovat el 26/12/2026. Implementació pendent.

**Simplicitat mobile-first.** A la [PWA única](PWA.md), obrir directament l’agenda si hi ha una classe i combinar les activitats si n’hi ha diverses. Identificar l’infant i la classe a cada acció, sense selectors repetits. Separar l’espai de gestió de l’agenda familiar.

| Concepte | Decisió i límit d’accés |
| --- | --- |
| Adult | Un [compte personal global](AUTHENTICATION.md) amb Supabase Auth pot gestionar diversos infants, també en escoles diferents. |
| Escola i infant | L’infant té identitat pròpia dins de cada escola. Un canvi de centre requereix una nova identificació i autorització. |
| Comunitat | `ch_class_communities` identificarà el grup estable. Pot començar sense AFA. Una [AFA verificada](SCHOOL_DIRECTORY.md) necessita l’adhesió explícita de cada comunitat i els permisos corresponents. |
| Curs i edició | El curs escolar defineix el marc temporal. Cada fila de `ch_classes` representarà una edició anual de la comunitat, amb nom, dates i responsables propis. |
| Matrícula | Uneix un infant amb una edició. S’aprova evolucionar gradualment `ch_families` cap a aquesta funció si les proves acrediten la correspondència, la integritat dels identificadors i la conservació de les dependències. |
| Vinculació | Cada adult rep permisos específics per infant i matrícula segons el [model B+C](INVITATIONS.md). Un càrrec administratiu no habilita per respondre en nom de l’infant. |

En el [canvi de curs](SCHOOL_YEARS.md), les vinculacions sense canvis es renoven automàticament un cop validada la continuïtat. Cada edició conserva les seves respostes. L’històric queda reservat als delegats autoritzats. La visibilitat dels [aniversaris](BIRTHDAYS.md) és opcional, reversible i independent de l’assistència.

Per defecte, els adults autoritzats comparteixen una resposta per matrícula. Una activitat pot admetre participació individual per adult. En una votació múltiple, dues opcions marcades per a una matrícula compten com dues seleccions i una sola participació.

Quan un adult autoritzat substitueix una resposta compartida, cal demanar confirmació, detectar canvis concurrents i registrar qui ha fet el canvi. Un cop desat, cal avisar els altres adults afectats que continuïn autoritzats, respectant les seves preferències de notificació. Els canals concrets i els detalls d’implementació queden pendents.

## Propostes tècniques condicionades a validació

Els [criteris del Bloc 2.2](ROADMAP.md#bloc-22) delimiten els primers lliuraments. Per a cada decisió difícil de revertir, documentar al costat del canvi les alternatives, les conseqüències i el criteri de revisió.

| Risc | Proposta a contrastar |
| --- | --- |
| Identificacions errònies o pèrdua d’activitat | Provar taules d’infants i cursos, referències inicialment opcionals i claus compostes d’escola. Substituir la unicitat per nom quan es pugui garantir una matrícula per infant i edició. Separar la baixa de l’eliminació física. |
| Accés entre comunitats del mateix centre | Delimitar els destinataris de cada publicació i revalidar-los abans de cada lliurament. Compartir `school_id` no acredita el dret a rebre l’avís. |
| Permisos excessius o denegacions als comptes familiars | Contrastar les [polítiques restrictives administratives](../sql/20261211_class_family_isolation_enforce.sql) amb consultes personals de camps mínims. Verificar al servidor i a la BD el compte, la matrícula, la vigència del vincle, la capacitat i l’àmbit del recurs en cada operació. |
| Escriptures simultànies per PIN i compte | Mantenir una sola resposta vigent i comprovar-ne la versió en desar. Valorar una papereta per participant que agrupi les opcions. Preservar l’autoria desconeguda de les respostes antigues. |
| Avisos duplicats o enviats després d’una baixa | Separar preferències personals, dispositius i permisos. Revisar la vinculació del dispositiu en canviar de compte i deduplicar els avisos comuns a germans. |

## Decisions de producte pendents

- Concretar la unitat de participació individual quan hi ha germans, el còmput d’acompanyants, si es fixa el cens en publicar i qui pot consultar resultats nominals.
- Delimitar les excepcions de [vinculació i delegació](INVITATIONS.md#decisions-obertes), la [retirada del PIN](AUTHENTICATION.md#transició-del-pilot) i la resolució de desacords sobre [aniversaris](BIRTHDAYS.md).
- Definir l’abast dels avisos institucionals, el [relleu de responsables](SCHOOL_DIRECTORY.md#continuïtat-i-relleu), els continguts consultables de l’[històric](SCHOOL_YEARS.md#històric-dels-cursos-tancats) i els terminis de conservació de dades i registres.
