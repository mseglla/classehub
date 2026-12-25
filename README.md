# ClasseHub

Agenda compartida per a famílies i delegats. Permet consultar activitats, respondre, votar, gestionar inscripcions i rebre recordatoris des del mòbil.

**Bloc 1 desplegat el 25/12/2026 i verificat dins de l’[abast acreditat](docs/PROJECT_STATUS.md).** L’alta familiar pública està tancada. La fase 1 continua oberta.

## Per on començar

- [Estat i pròxima operació](docs/PROJECT_STATUS.md) · [Visió](docs/VISION.md) · [Full de ruta](docs/ROADMAP.md)
- [Arquitectura](docs/ARCHITECTURE.md) · [Com contribuir](CONTRIBUTING.md) · [Instruccions per a agents](AGENTS.md)
- [Historial](CHANGELOG.md) · [Procediment d’aïllament familiar](sql/class_family_isolation_rollout.md)

## Desenvolupament local

Calen Node.js i npm compatibles amb la versió de Vite del fitxer de bloqueig. Des de l’arrel del repositori en una còpia nova, executa

```bash
npm ci
test -e .env || cp .env.example .env
```

Revisa les variables locals, incloses les de l’entorn del terminal. Configura `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY` exclusivament per a una instància aïllada amb dades sintètiques. Mantén desactivats els enviaments. Preview comparteix actualment la base de producció.

```bash
npm run dev
```

Vite serveix el client. Per provar les funcions de Vercel cal un entorn que també serveixi `/api`. Consulta les [proves i limitacions](CONTRIBUTING.md) abans de validar fluxos familiars.

## Rutes

La ruta de classe és `/classe/<slug>`. Exemples del pilot actual: `/classe/orenetes` i `/classe/senglars`.

A producció, `/classe/<slug>/alta` explica com contactar amb el delegat. Els administradors i delegats de la classe [verifiquen manualment les noves altes](sql/secure_family_registration_rollout.md#incorporació-durant-el-pilot). Les famílies existents mantenen l’accés amb el PIN familiar compartit mentre es prepara la transició als comptes personals.

## Procediments històrics de notificacions

Les instruccions següents corresponen al desplegament inicial del pilot. No les tornis a executar en instal·lar el client o incorporar una classe. La fase 2 de push és independent de l’aïllament familiar. Qualsevol prova amb enviament requereix autorització explícita.

## Notificacions push automàtiques

1. Mantén `PUSH_AUTOMATIC_ENABLED=false` a producció. Revisa l’esquema amb
   `sql/check_automatic_push_schema.sql` i contrasta els avisos existents amb
   l’inventari de només lectura `sql/review_legacy_school_notices.sql`.
2. Aplica la fase compatible `sql/20261210_automatic_push.sql`. Afegeix
   l’esquema i assigna exclusivament els 32 IDs confirmats a l’Escola Costa
   i Llobera. Si l’inventari inicial ha canviat, atura’t i reconcilia’l amb
   les fonts de l’escola. Després de la fase 1, el codi antic encara pot
   crear avisos generals sense escola. La base de dades bloqueja la creació
   i la reserva de treballs push fins que s’hagi aplicat la fase 2.
3. Desplega el frontend i les APIs noves. Verifica una publicació d’escola
   amb l’enviament global desactivat i comprova que queda vinculada a
   l’escola de la classe de publicació. Revisa l’inventari abans i després
   del canvi de versió. Si el codi antic ha creat avisos durant l’interval,
   confirma i assigna l’escola per ID amb un compte autoritzat. Els avisos
   pendents d’assignar queden fora de l’agenda nova i dels enviaments.
4. Quan el codi antic ja no publiqui, aplica
   `sql/20261211_automatic_push_hardening.sql`. S’atura si queden avisos
   generals sense escola. Afegeix la restricció i els triggers en una sola
   transacció. Les edicions de contingut i les altes de classe amb les
   preferències desactivades continuen permeses segons les polítiques RLS
   existents. Canviar l’escola d’una classe existent requereix un rol
   privilegiat. Qualsevol reversió posterior al codi antic requereix
   desactivar l’enviament global i revertir la fase 2 abans del canvi de codi.
5. Verifica els permisos, l’aïllament per escola i el Schedule. Només
   després activa l’enviament global i els interruptors de les classes
   desitjades. L’assignació dels 32 avisos antics no envia notificacions de
   publicació. Els futurs poden aparèixer als recordatoris de la seva data.

A Hobby, Vercel Schedules té una finestra d'execució de 15 minuts. El
recordatori està programat a les 21.00 h de `Europe/Madrid` i determina
la data de l'agenda a partir de l'hora programada. Si s'executa després de
mitjanit, el missatge indica «Avui». El resum caduca al final del dia dels
esdeveniments. El Schedule de recuperació processa lliuraments pendents cada
30 minuts. Ambdues programacions consumeixen unes 1.500 execucions en un mes
de 31 dies sobre les 5.000 incloses a Hobby. No s'ha contractat cap servei.

Vercel no reintenta les invocacions a funcions privades. Si l'execució diària
falla abans de crear els treballs, comprova'n l'historial a Schedules. Els
lliuraments amb un resultat indeterminat queden registrats i no es reenvien.
Els errors explícits de límit `429` es poden reintentar fins a tres intents
totals abans de la caducitat. Els detalls dels lliuraments es conserven 30
dies. L'enviament admet els serveis push de Google, Mozilla, Apple i Windows.

### Prova amb un dispositiu

1. Configura l’entorn local amb un Supabase de proves i dades fictícies.
   Exclou Preview mentre comparteixi la base de dades de producció.
   Declara els orígens reals dels dos projectes a `PUSH_PRODUCTION_SUPABASE_URL`
   i `PUSH_SANDBOX_SUPABASE_URL`. L'API exigeix que el Supabase de l'aplicació
   coincideixi amb el de proves i sigui diferent del de producció.
   Configura `PUSH_TEST_VAPID_PUBLIC_KEY` i `PUSH_TEST_VAPID_PRIVATE_KEY`
   amb un parell dedicat, `VITE_VAPID_PUBLIC_KEY` amb la clau pública de proves
   i `VITE_PUSH_TEST_ENABLED=true`. En local, usa `vercel dev`.
2. Registra el dispositiu autoritzat des de la PWA de proves i assigna
   l'identificador de la seva fila de `ch_push_subscriptions` a
   `PUSH_TEST_SUBSCRIPTION_ID` en aquell entorn.
3. Amb el PIN de la família fictícia, fes servir la prova de notificació de
   la PWA. L'API comprova que la subscripció activa pertanyi a aquella
   família i coincideixi amb l'identificador autoritzat. Els enviaments
   automàtics només s'executen a producció.
4. Executa `node --test tests/automatic-push.test.cjs` per provar el
   processament amb un transport simulat.
