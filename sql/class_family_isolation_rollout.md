# Desplegament de l’aïllament entre classes

## Abans del canvi

Executa `check_class_family_isolation.sql` en un clon aïllat de Supabase i conserva les definicions i els permisos. Revisa els cossos i les dependències de les RPC d’accés, alta, canvi de PIN, vot i inscripció. En particular, comprova si alguna invoca `get_public_families_for_class` i amb quin rol efectiu. Compara els permisos de taula i de seqüència necessaris dels propietaris de les RPC abans i després dels REVOKE, així com RLS, els rols heretats i el SQL dinàmic. Els catàlegs i les cerques textuals orienten aquesta revisió, i les proves del clon confirmen el comportament. Comprova també que les polítiques permissives de gestió existents permetin la feina dels delegats de cada classe. Les polítiques restrictives noves només acoten aquests permisos.

Amb dades fictícies, prova les dues classes i un compte delegat per classe. Comprova el PIN vàlid i el de l’altra classe, l’alta, el canvi de PIN, l’agenda i la llista, el vot i el canvi de vot, la inscripció i la modificació o anul·lació. Prova que el delegat pugui llegir i editar la seva classe i que els avisos compartits es puguin llegir a la seva escola. Comprova la recuperació i els enllaços push amb els enviaments simulats.

## Validació del limitador

El servidor reutilitza `check_push_rate_limit` i el hash d’IP amb `PUSH_RATE_LIMIT_SECRET`. L’acció dedicada `class_family_data` evita compartir quota amb la recuperació per correu o les notificacions. El repositori no conté la definició del limitador de producció. A la sortida de l’auditoria, comprova la signatura, el permís de `service_role`, les accions admeses, la clau del comptador, la finestra, la quota i què passa amb una acció desconeguda. Executa també `check_class_family_rate_limit.sql` per comprovar les columnes, restriccions, índexs i triggers. Les consultes són de només lectura i no criden el limitador.

Després de la fase 1 SQL i abans de desplegar l’API i el client, aplica `20261211_class_family_data_rate_limit.sql`. Afegeix 120 peticions per IP durant una finestra mòbil de 10 minuts, com a quota inicial a validar. La migració conserva el cos existent per a totes les altres accions i avorta si detecta restriccions de taula inesperades. Comprova al clon que les tasques de neteja no eliminen intents de la nova acció dins la finestra i que hi ha un índex adequat per a l’acció, el hash i la data. En un Vercel aïllat, confirma que la capçalera d’IP de plataforma arriba al servidor i que una capçalera aportada pel client no pot substituir-la. Amb el clon, comprova que les peticions admeses arriben a la RPC, que les limitades retornen 429 i que qualsevol fallada del limitador impedeix la lectura. Cada càrrega o refresc consumeix quota, també amb un PIN correcte. Prova diverses famílies darrere d’una IP compartida, les dues classes i una seqüència d’inscripcions i vots. Ajusta la quota dedicada amb el comportament observat abans de desplegar l’aplicació.

## Fase 1

Aplica `20261211_class_family_isolation.sql`. Afegeix la RPC nova amb accés exclusiu de servidor i conserva les lectures i els permisos anteriors. Confirma que el client antic i el nou funcionen sobre el mateix esquema. Al client nou, comprova que `/api/class-family-data` respon mitjançant la RPC sense activar les lectures de transició. Verifica que els aniversaris retornin mes i dia, que els comentaris d’inscripció només es mostrin a la família autora i que el JSON no contingui PINs ni contactes.

Aplica la migració independent del limitador i supera les comprovacions anteriors. Tot seguit, desplega l’API i el client nou i valida el flux amb els dos comptes de prova del clon. Mantén la fase 1 mentre hi hagi clients antics en ús. Les lectures públiques anteriors i les RPC de PIN existents continuen disponibles durant aquest interval. El límit de la ruta nova no cobreix les RPC antigues. Si cal tornar al client antic durant la fase 1, ho pots fer amb la RPC nova encara instal·lada.

## Fase 2

Aplica `20261211_class_family_isolation_enforce.sql` després de confirmar l’actualització dels clients i superar les comprovacions del clon. La transacció comprova que es manté el permís efectiu d’execució de les RPC familiars existents per a `anon` i `authenticated`. Retira la lectura pública directa i l’execució pública de `get_public_families_for_class`. Una pestanya antiga que continuï oberta haurà de recarregar.

Repeteix les comprovacions de les dues classes després de la fase 2. Confirma que la lectura directa anònima queda denegada, que les RPC noves i existents continuen funcionant i que un delegat només pot fer les operacions autoritzades. Verifica els permisos i les definicions amb el mateix script de catàleg. Si hi ha una regressió després d’aquesta fase, mantenir el client nou permet corregir-la sense reobrir les lectures públiques. Tornar al client antic exigiria restaurar els permisos previs i reobriria aquesta exposició.

`tests/sql/class-family-isolation.sql` reprodueix les dues fases en una base PostgreSQL buida amb dades fictícies. Les RPC existents hi són simulades i la prova comprova que els permisos de crida es mantenen. Els cossos reals es validen amb les proves del clon.
