# Bloc 1 · Tancament de l’alta familiar pública

**Desplegat i verificat dins de l’abast acreditat el 25/12/2026.** El responsable confirma la promoció de `d2349f7` (PR #4, revisió original `5ad2525`) i l’aplicació de la migració a producció. No cal tornar-la a executar. Preview comparteix dades amb producció i queda exclosa de les proves.

## Resultat comunicat pel responsable

- S’han conservat els prerequisits de fase 2. Després de la migració, `anon`, `authenticated`, `service_role` i `PUBLIC` han perdut `EXECUTE` sobre `self_register_family`. Tots els comptadors de concessions a rols diferents del propietari han quedat a zero. Els [deu recomptes del control SQL](../docs/PROJECT_STATUS.md#migració-a-producció) coincideixen abans i després de la migració.
- S’ha preparat el desplegament de contingència. Els tres dominis comprovats servien la versió nova i l’URL anterior verificada redirigia a Vercel SSO.
- El responsable confirma la reactivació d’**Auto-assign Custom Production Domains** després del desplegament. Es manté la configuració existent de **Vercel Authentication** amb **Standard Protection**.
- Els resultats HTTP posteriors indiquen que la regla temporal del tallafoc va quedar desactivada. No se n’ha acreditat l’eliminació definitiva.
- Les rutes antigues han retornat HTTP 200 amb la pantalla informativa sense formulari. La benvinguda ha retornat HTTP 410. Els GET als dos endpoints de recordatoris han retornat HTTP 405. Aquests resultats no acrediten l’autorització dels POST, provada en local amb transport simulat.
- El responsable ha verificat físicament les sessions persistents de les dues PWA. El [registre del Bloc 1](../docs/PROJECT_STATUS.md) separa les comprovacions de producció de les proves locals i delimita l’abast de la restauració.

### Ordre real de la intervenció del 25/12/2026

Segons el responsable, la intervenció va seguir aquesta seqüència específica. El procediment general de referència es descriu més avall.

1. Amb la reserva de contingència ja preparada, es va desactivar l’assignació automàtica de dominis i es va activar la regla temporal del tallafoc.
2. Es va actualitzar la còpia coherent, se’n va verificar la restauració i es va obtenir una prevalidació SQL favorable.
3. Es va integrar la PR #4 i es va preparar el candidat de Production. Es van verificar els dominis i el commit del candidat.
4. Es va aplicar la migració SQL **abans de la promoció**. En el moment de revocar els permisos, les barreres temporals continuaven actives i les versions protegides de producció i de contingència ja estaven preparades.
5. Es van validar els permisos i els recomptes posteriors a la migració. Tot seguit es va promoure el candidat a producció.
6. Es van verificar els dominis, la persistència de les sessions de les PWA i la redirecció a Vercel SSO de l’URL anterior comprovada.
7. Es va desactivar la regla temporal del tallafoc, es va completar la validació HTTP i visual final i es va reactivar l’assignació automàtica de dominis.

## Canvi i dependències

L’RPC històrica `self_register_family` amb `SECURITY DEFINER` creava una família activa i lliurava el PIN abans de revisar-la. Abans del Bloc 1, el catàleg de referència contenia una signatura de nou arguments, amb permisos de PUBLIC, anon, authenticated i service_role. El formulari guardava el PIN i cridava la benvinguda amb l’identificador i el PIN, sense acreditar un rol administratiu.

La [migració](20261221_secure_family_registration.sql) retira EXECUTE de totes les signatures de la rutina a public, també dels grups que transmeten permisos i de service_role. Conserva el propietari i la definició. Comprova els permisos efectius abans de confirmar la transacció i demana la recàrrega de PostgREST. Només modifica permisos d’aquesta rutina. La funció de descoberta de classes i la normalització de noms no creen accessos. El client nou prescindeix de totes dues en aquesta ruta.

L’[administració](../src/pages/AdminPage.jsx) escriu amb la sessió personal i les polítiques RLS de fase 2. La política restrictiva de famílies exigeix que el compte tingui `admin` o `delegate` per a la classe. La dels contactes exigeix visibilitat de la fitxa. Es mantenen les polítiques permissives existents, la identitat de la família, la seqüència dels contactes i l’índex únic de PIN actiu per classe. Cap canvi de permisos administratius ni cap reclassificació de les 17 fitxes pendents.

## Incorporació durant el pilot

1. Un responsable assignat comprova fora de l’aplicació la identitat, la pertinença a la classe i a qui pot lliurar l’accés. Si hi ha dubtes, atura l’alta. Comprova la classe seleccionada i si ja hi ha fitxa.
2. A Famílies, crea la fitxa només si cal. La fitxa queda activa amb el PIN pendent. A Gestionar família, afegeix un correu verificat si es vol recuperació i genera el PIN individual. Si hi ha col·lisió, torna a generar-lo per a aquesta fitxa. Evita la generació massiva per completar una alta.
3. Utilitza «Copiar accés» i comparteix-lo per un canal privat amb la persona autoritzada. Verifica abans el domini de l’enllaç del pilot. La benvinguda automàtica queda retirada. Qualsevol correu associat pot recuperar l’accés, inclosos els contactes que no reben recordatoris. No afegeixis adreces d’emergència sense autorització.
4. Si ja hi ha fitxa, conserva’n el PIN, els contactes i les respostes. «No recordo el PIN» manté la resposta genèrica i envia només als contactes coincidents de famílies actives de la classe. Sense contacte disponible, deriva el cas al responsable per verificar-lo en privat.

## Procediment de referència per a assajos i intervencions autoritzades

Els passos següents descriuen els controls previstos. El registre anterior recull els resultats acreditats de la intervenció del 25/12/2026.

### Preparació

- Revisa el diff, la revisió exacta a integrar i el mecanisme de recuperació vigent. No incloguis exportacions, secrets, PIN ni dades identificables en evidències. Confirma la disponibilitat de l’artefacte de reversió amb els bloquejos de l’API.
- En local, amb imatges disponibles, un catàleg privat de confiança anterior a la fase 2 i variables Vite exclusivament de proves, executa des de l’arrel

```sh
python3 -B tests/supabase/validate.py "$CATALOG_PHASE2"
node --test tests/*.test.cjs
npm run build
git diff --check
```

- El validador utilitza un projecte Docker aleatori, sense ports i amb xarxa interna, i en retira els volums en acabar. La prova d’alta amb èxit i la reversió completa de fase 2 són **històriques** i exclusives del clon. Després prova el tancament, l’herència, una sobrecàrrega, els clients antics, la reaplicació, la integritat de files sintètiques, les denegacions, l’administració, la recuperació simulada i les operacions familiars. La suite nativa de [fase 2](class_family_isolation_rollout.md) és complementària.
- Comprova en mòbil aïllat Orenetes i Senglars, la PWA ja instal·lada, la persistència en reobrir, els errors i el canvi de classe. Revisa la ruta antiga amb i sense barra final i el retorn. Una classe sense configuració PWA continua sense pàgina generada. El component informatiu no necessita dades de classe.

### Controls automatitzats de lectura

A la finestra autoritzada, sense canvis concurrents, executa el [control SQL](check_secure_family_registration.sql) amb el mateix rol que aplicarà la migració. Conserva els dos resultats en privat. Una consulta fallida, un objecte absent o recomptes parcials per RLS impedeixen validar el canvi. El control desactiva el filtratge silenciós de files dins de la transacció de lectura. No concedeix permisos.

- `registration_count` ha de ser positiu. Per a cada signatura de public, exigeix `owner_is_executor` cert i `browser_in_owner` fals. El nom del propietari es limita a `postgres` o `other`. Una diferència respecte del catàleg de referència requereix revisió.
- `anon`, `authenticated` i `service_role` indiquen EXECUTE efectiu. Els comptadors separen concessions directes, PUBLIC inclòs el valor per defecte, i concessions heretades per rols amb privilegis disponibles. Poden solapar-se. `other_grants` compta totes les concessions alienes al propietari. Revisa qualsevol grup afectat i atura el canvi si `delegated_or_grantable` és positiu fins que s’hagi revisat la cadena de concessions.
- Tots els indicadors de `phase2` han de ser certs. Comproven la funció de gestió de classe i els seus permisos, l’índex únic parcial vàlid sobre famílies, la protecció de les assignacions administratives, els rols de navegador, l’ús de la seqüència de contactes i l’estructura dels permisos familiars.
- `tables` detalla RLS, la política restrictiva per a authenticated, els recomptes de polítiques aplicables, la cobertura permissiva de lectura, alta i actualització i els permisos de taula. A famílies i contactes exigeix `anon_access` fals i els altres indicadors booleans certs.
- Compara abans i després els recomptes de signatures, polítiques, famílies, actives, actives pendents, PIN presents, contactes, assignacions, vots, respostes, inscripcions i estats de checklist. La igualtat de recomptes no acredita la identitat de cada fila.

### Revisió manual

Confirma les 17 actives pendents amb el responsable i revisa la integritat al clon. Contrasta els predicats reals de l’índex i les polítiques, els cossos de les funcions, els consumidors i la cadena de permisos amb el catàleg revisat. Revisa vistes, triggers, RPC i altres esquemes exposats a la passarel·la. Confirma que public és l’únic esquema d’aplicació exposat. `review_rpcs` busca coincidències textuals en rutines accessibles i només serveix per orientar la inspecció. Una llista buida no descarta SQL dinàmic, crides indirectes ni altres vies d’alta.

**GO** quan el clon, la revisió mòbil, els permisos, les dependències i la reversió segura estiguin validats. **NO-GO** davant deriva sense explicar, consumidors necessaris de l’RPC, permisos amplis, manca de proves o qualsevol accés entre classes. Mantén bloquejat el trànsit d’alta durant la intervenció, inclosos els clients antics i les URL anteriors accessibles.

### Ordre de desplegament i comprovació de referència

1. Valida el backend protegit en un entorn aïllat. La benvinguda retorna 410 sense accedir a SMTP ni a la BD. Els recordatoris comproven classe i rol. El client de votacions envia exclusivament `targetPollId` i `mode`. Amb `test`, el servidor usa el correu confirmat del compte i exclou el PIN. Amb `bulk`, envia als contactes habilitats de famílies pendents de votar. Sense mode o amb `pollId` o `testEmail`, fins i tot buit, retorna 400 i demana actualitzar el client. Els modes desconeguts i les combinacions contradictòries també fallen sense enviar. El client nou omet sempre `pollId` perquè el backend anterior rebutgi les seves peticions abans de qualsevol enviament. No reintentis mai amb el format antic. Comprova amb transport simulat que el client nou contra el backend anterior rep 400 tant en prova com en enviament general, sense destinataris. Restringeix també les versions antigues que comparteixin credencials o dades.
2. Vercel publica conjuntament el client i les API. Per a una primera implantació, mantén l’alta bloquejada, promou la versió protegida i aplica tot seguit [20261221_secure_family_registration.sql](20261221_secure_family_registration.sql) com a propietari. Fins al COMMIT, retirar el formulari o la benvinguda deixa l’RPC directa oberta.
3. Verifica la pantalla informativa. Les pestanyes antigues poden mostrar el formulari fins a recarregar. Les crides antigues han de fallar sense crear cap fila ni retornar un PIN. Es conserven els manifestos, els workers i les claus de sessió.
4. Repeteix els controls automatitzats i la revisió manual. Mateixes signatures, propietari i recomptes de dades i polítiques. Per signatura exigeix `anon`, `authenticated` i `service_role` falsos i tots els comptadors de concessions a zero. Investiga qualsevol entrada de `review_rpcs`. Revisa la recàrrega de l’esquema i els errors del servei. Comprova els enllaços antics i la continuïtat d’una sessió autoritzada per classe, sense mostrar dades en captures ni logs.
5. Registra revisió integrada, versió desplegada, hora del SQL i resultats efectivament observats per separat. No facis altes fictícies, proves d’escriptura ni enviaments de prova a producció. Davant qualsevol discrepància, **NO-GO** i contenció immediata.

## Reversió sense reobrir l’alta

- Si falla abans de confirmar, fes `ROLLBACK` si la transacció continua oberta. El permís anterior pot seguir vigent. Mantén el bloqueig extern de l’RPC, la benvinguda i l’alta, revisa l’error i aplica la migració corregida abans de reprendre el servei.
- Després del COMMIT, conserva la revocació. És l’únic canvi SQL persistent del bloc. Si cal revertir el client, comprova abans que el desplegament de contingència conserva l’alta tancada, l’accés de les famílies existents, el 410 de benvinguda, els permisos dels recordatoris i el contracte `targetPollId` + `mode`. Promou només una versió que mantingui aquestes proteccions. Recuperar una versió antiga completa a Vercel també recuperaria les API vulnerables.
- Torna a executar el control. La migració és reaplicable si el catàleg és l’esperat. Si falla l’administració, pausa les noves altes i corregeix l’RLS o el client per separat. No restauris ACL anteriors, no executis la reversió de fase 2 ni modifiquis `ch_phase2_backup`. L’assaig local reprodueix peticions antigues sobre la BD protegida i avorta una reaplicació. No simula la infraestructura de desplegament.
