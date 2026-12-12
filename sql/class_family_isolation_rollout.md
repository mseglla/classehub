# Fase 2 de l’aïllament familiar

La fase 1 i el limitador ja estan aplicats. El client desplegat abans d’aquesta revisió encara necessita RPC directes. **Aplicar primer el SQL de fase 2 interrompria la identificació i les accions familiars.**

## Ordre de desplegament

1. Obté la prevalidació amb `sql/check_class_family_isolation.sql`. És una única transacció de lectura amb un resultat JSON. Conserva’l en privat perquè inclou definicions de funcions. Compara les signatures i els cossos amb l’exportació revisada. Confirma la versió de PostgreSQL, els esquemes exposats a la Data API i els permisos de l’usuari que farà la migració.
2. Assaja tots els passos en un clon amb dades sintètiques, sense sortida de correu o push real i sense tasques de producció. Conserva una còpia independent de l’esquema, propietaris, polítiques i ACL abans de migrar.
3. Desplega les API d’aquesta branca. `/api/class-family-data` continua acceptant la lectura anterior sense acció. El client nou requereix `session`, `changePin`, `vote`, `checklist`, `register` i `respond`. També s’han d’actualitzar el mòdul compartit del limitador, el registre PWA, la subscripció push, el push de prova i el correu de benvinguda. Verifica la clau del servidor, el secret HMAC i que la plataforma proporciona una IP fiable. Cap clau privilegiada pot arribar al navegador.
4. Desplega el client actualitzat i comprova les dues classes, incloses les PWA existents. Una publicació conjunta d’API i client és possible si es commuten alhora. Confirma que les pestanyes antigues s’han recarregat i que el client ja no necessita les RPC amb PIN. Fins a la revocació SQL les crides directes antigues segueixen obertes.
5. Després de superar les comprovacions del clon, aplica només `20261211_class_family_isolation_enforce.sql` amb el propietari de les funcions. Planifica una finestra curta sense canvis d’esquema ni escriptures concurrents. La migració crea un índex únic i necessita bloquejos. Si falla, reverteix la transacció i revisa la causa abans de repetir. No repeteixis la fase 1 ni el limitador.
6. Verifica permisos efectius, lectures, escriptures i quota amb els rols reals. Comprova que els intents invàlids donen 403, l’esgotament 429 i una indisponibilitat 503. Una RPC absent pot retornar 501 per compatibilitat. Cap error permet lectures alternatives. Revisa l’impacte de les IP compartides i la latència de les consultes de l’API.

## Dependències i controls

- No hi ha cap consumidor necessari de `get_public_class_data_with_pin`, `get_public_families_for_class` o `vote_poll_with_pin` al client revisat ni als cossos de les 12 RPC. Es retiren totes les sobrecàrregues públiques d’aquestes tres funcions. La votació vigent usa `vote_poll_with_pin_options`.
- Les RPC amb PIN en ús i el limitador s’executen amb `service_role` des de l’API. Les operacions no accepten un nom de funció arbitrari ni un identificador de família imposat pel navegador. L’API valida els recursos contra la projecció protegida de la classe. Les notificacions, l’ús de la PWA i la benvinguda mantenen la quota pròpia i consumeixen també la comuna de 120 peticions per IP en 10 minuts. La recuperació per correu conserva la quota independent i no valida PINs.
- Les polítiques restrictives exigeixen polítiques permissives existents. Un delegat administra la classe assignada i llegeix els avisos de la seva escola. Només un administrador de la mateixa escola pot modificar els avisos generals i els seus elements. Els estats personals del checklist s’escriuen per RPC. Els canvis de classe dels registres principals i els trasllats d’elements entre activitats necessiten una migració revisada.
- La unitat d’accés és la classe. Els avisos generals es comparteixen per `school_id`. Cal verificar que cada escola té un identificador inequívoc entre comunitats. L’exportació no defineix cap rol global de comunitat. No s’ha concedit cap dret global.

## Resultat de la validació amb Docker

El catàleg inicial reproduït coincideix amb les 28 taules, 24 seqüències, 264 columnes, 32 funcions, 60 polítiques, 89 restriccions, 71 índexs, 3 triggers i 500 permisos efectius enumerats a l’exportació. Es comparen els permisos i les definicions abans de la migració i després de la reversió, sense comparar OID locals. També es comproven els sis conjunts d’ACL per defecte de l’esquema públic. L’exportació no conté l’ordre físic de les columnes, els valors actuals dels comptadors ni les dades originals.

El fitxer antic indicava tres incidències. La comprovació posterior comunicada pel responsable dona `invalid_events = 0`. La prova genera els esdeveniments 1, 3 i 5 amb `event_type = 'classe'`, vinculacions sintètiques i 17 famílies actives pendents. Compara les files abans i després de cada etapa. La migració no actualitza aquestes dades. L’alta de prova addicional es retira pel seu propi identificador.

S’han utilitzat PostgreSQL 17.6 de la imatge local de Supabase, Auth 2.195.0 i PostgREST 14.5. Producció declara PostgreSQL 17.11. Les sessions s’obtenen iniciant sessió amb usuaris de prova i passen per PostgREST. El controlador familiar utilitza el client Supabase JS amb el transport HTTP redirigit exclusivament a la xarxa Docker interna. No s’han reproduït la passarel·la del projecte allotjat, Vercel, el volum de dades, SMTP ni els proveïdors push.

### Permisos revisats

- `families` permetia lectura i actualització pública. `category_limits` permetia lectura pública. La funció `enforce_category_limit` i el seu trigger pertanyen a aquest conjunt antic. Cap consumidor de ClasseHub en depèn. Es conserven taules, polítiques, dades i trigger i es retiren els permisos de navegador. Abans del canvi confirma que no hi ha clients externs que encara depenguin d’aquests accessos.
- `ch_tasks` permetia lectura general i les contribucions i objectius necessitaven controls equivalents als de les activitats. Les dues funcions auxiliars d’accés a esdeveniments ara comproven també l’escola. Es comprova que les subscripcions i els registres PWA corresponen a la classe de la família.
- L’exportació concedia `TRUNCATE` a tots dos rols de navegador en 23 taules. En la prova final no conserven `TRUNCATE` ni `MAINTAIN` en cap taula pública. De les 24 seqüències, 23 tenien permisos de navegador. Després només es manté `USAGE` per al rol autenticat a la seqüència serial dels contactes per permetre les altes de contactes dels delegats. La seqüència dels treballs push ja era privada.
- Els valors per defecte de `postgres` i `supabase_admin` a `public` donen permisos amplis a objectes futurs. No s’han canviat globalment perquè afectarien també objectes aliens a ClasseHub. Cada nova migració ha de revocar explícitament els drets de navegador sobre taules i seqüències noves i `EXECUTE` de `PUBLIC`, `anon` i `authenticated` en funcions noves abans d’atorgar el mínim necessari. Revisa també els permisos heretats. La migració actual restringeix els seus objectes i la còpia privada dins la mateixa transacció.

### Comprovacions de desplegament

Executa la prevalidació actualitzada per comprovar l’absència de deriva en el catàleg, les vinculacions de dispositius i les contribucions, no incloses als recomptes originals. No cal repetir les correccions històriques. El valor de `active_pending` no és una condició de bloqueig. `ch_push_security_attempts.succeeded` consta com a `NOT NULL DEFAULT false`.

La validació cobreix accés familiar, administració per rol, dues classes amb el mateix PIN, una altra escola, inscripcions, cancel·lacions i avisos. S’han verificat la creació de les cues, els destinataris, la idempotència, la reserva dels lliuraments i els recordatoris amb destinacions fictícies. La recepció física i el rendiment sota càrrega real queden fora de la prova. En el canvi, verifica els secrets de servidor, l’origen fiable de la IP, la recàrrega dels clients i els temps de bloqueig. No activis enviaments de prova cap a famílies reals.

## Decisions pendents sobre l’accés

`self_register_family` crea una família activa amb `needs_review=true` i retorna un PIN. La revisió posterior no impedeix l’accés inicial. El flux es conserva. Cal acordar amb els centres si prefereixen una invitació d’un sol ús vinculada a la classe i amb caducitat, o sol·licitud pendent amb aprovació del delegat. En aquest últim cas cal separar l’estat d’admissió de la revisió administrativa, ajornar l’emissió del PIN i validar l’admissió també en recuperació, push i totes les lectures i escriptures. Cal acordar la transició de les altes ja actives.

Un PIN de quatre dígits i una quota per IP no garanteixen identitat davant intents distribuïts. Com a millora posterior, concentra la identificació en un intercanvi de PIN per una sessió opaca revocable vinculada a classe i família. Aplica pressupostos d’errors per classe i origen amb retard progressiu i caducitat, invalida sessions quan es canviï el PIN i substitueix els PIN persistents als enllaços per tokens breus d’un sol ús. Mantén les comprovacions de permisos al servidor i a la base de dades.

## Reversió

Si la transacció falla abans del commit, executa `ROLLBACK` si la sessió ha quedat oberta. Si ja s’ha aplicat, prioritza corregir l’API mantenint les revocacions. **La reversió completa torna a obrir els accessos originals.** En cas de necessitat, limita primer l’accés públic, comprova que no hi ha canvis posteriors de permisos ni DDL i executa `20261211_class_family_isolation_rollback.sql` amb el mateix propietari. Conserva el client nou fins que s’hagi verificat la reversió.

L’esquema privat `ch_phase2_backup` desa les ACL de taula, columna i seqüència, l’estat RLS i les definicions i permisos de les funcions afectades. La reversió elimina només els objectes creats, restaura les dues definicions del checklist, les dues funcions auxiliars dels esdeveniments i els permisos, recarrega l’esquema i retira la còpia privada dins la mateixa transacció. No desfà les altes o altres canvis de dades posteriors. Compara el resultat amb l’exportació prèvia. Si hi ha divergències, atura el procediment i revisa-les.

## Regressió local

```sh
python3 -B tests/supabase/validate.py "$HOME/Downloads/Texto pegado(2).txt"
python3 -B tests/sql/run-isolation.py "$HOME/Downloads/classehub_rpc_produccio.csv" "$HOME/Downloads/Texto pegado(2).txt"
node --test tests/*.test.cjs
npm run build
```

La primera prova utilitza Docker Desktop local amb les imatges declarades a `tests/supabase/compose.yaml` ja disponibles. L’executor genera secrets temporals i un projecte independent sense ports publicats, impedeix la sortida de xarxa i elimina els contenidors i volums en acabar. La segona prova és complementària i empra PostgreSQL natiu, un esquema reduït i la mateixa funció real `normalize_family_name`. Utilitza només exportacions de confiança. Cap fitxer de producció forma part del repositori.
