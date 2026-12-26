# Estat del projecte · 26 de desembre de 2026

**Bloc 1 desplegat i verificat a producció dins de l’abast acreditat.** L’alta pública està tancada. La [fase 1 del producte](ROADMAP.md) continua oberta.

## Bloc 2.1 · Disseny aprovat

El 26/12/2026 s’ha aprovat la [direcció arquitectònica d’identitat i autoritzacions](ARCHITECTURE.md#arquitectura-objectiu-aprovada). El pilot continua amb PIN familiar. Els [blocs 2.2.A i 2.2.B](ROADMAP.md#bloc-22) tenen criteris d’acceptació i revisions independents. Cap dels dos s’ha implementat ni desplegat.

## Bloc 1 · Evidències comunicades pel responsable el 25/12/2026

El responsable confirma la integració de la [PR #4](https://github.com/mseglla/classehub/pull/4) i la promoció satisfactòria de [`d2349f7`](https://github.com/mseglla/classehub/commit/d2349f7d147ff1914146f36e55f6ad954cb39756) a producció. La revisió original correspon a [`5ad2525`](https://github.com/mseglla/classehub/commit/5ad2525475f45818e8b629981d1042ff65b2611d).

### Validació i recuperació

- Proves JavaScript superades (27/27), integració amb Docker, Auth i PostgREST superada i compilació correcta.
- S’ha [restaurat satisfactòriament una còpia coherent real](BACKUP_AND_RECOVERY.md) amb 651 registres en 28 taules sobre PostgreSQL 17.12. La recuperabilitat acreditada cobreix l’esquema `public` i les dependències necessàries. La recuperació integral de Supabase queda fora de l’abast.
- S’ha preparat un desplegament de contingència. No consta cap reversió a producció en aquestes evidències.

### Migració a producció

S’ha aplicat correctament [`20261221_secure_family_registration.sql`](../sql/20261221_secure_family_registration.sql). S’ha revocat `EXECUTE` sobre `self_register_family` per a `anon`, `authenticated`, `service_role` i `PUBLIC`. Tots els comptadors de concessions a rols diferents del propietari han quedat a zero. Es conserven els prerequisits de la fase 2 d’aïllament familiar.

| Camp del [control SQL](../sql/check_secure_family_registration.sql) | Recompte | Abans | Després |
| --- | --- | ---: | ---: |
| `families` | Total de famílies | 17 | 17 |
| `active` | Famílies actives | 17 | 17 |
| `active_pending` | Actives pendents de revisió | 17 | 17 |
| `contacts` | Contactes | 28 | 28 |
| `pins` | PIN presents | 17 | 17 |
| `class_permissions` | Permisos administratius de classe | 4 | 4 |
| `votes` | Vots | 97 | 97 |
| `responses` | Respostes | 29 | 29 |
| `registrations` | Inscripcions | 20 | 20 |
| `checklist_status` | Estats de checklist | 13 | 13 |

El responsable ha confirmat als dos JSON de producció que, tant abans com després de la migració, hi havia 17 famílies en total, 17 actives, 17 actives pendents de revisió i 0 inactives. La coincidència dels recomptes no acredita la identitat de cada fila.

### Comprovacions del responsable a producció

- Ha verificat el desplegament nou en tres dominis. L’URL anterior comprovada redirigia a Vercel SSO.
- El responsable confirma que s’ha reactivat **Auto-assign Custom Production Domains** després del desplegament. Es manté la configuració existent de **Vercel Authentication** amb **Standard Protection**.
- Els resultats HTTP posteriors indiquen que la regla temporal del tallafoc va quedar desactivada. No se n’ha acreditat l’eliminació definitiva.
- Les rutes antigues d’alta han retornat HTTP 200. La inspecció visual ha confirmat la pantalla informativa sense formulari públic.
- `/api/send-welcome-email` ha retornat HTTP 410. Les peticions GET a `/api/send-reminders` i `/api/send-poll-reminders` han retornat HTTP 405. Aquests 405 només acrediten el rebuig del mètode GET. L’autorització dels POST s’ha provat localment amb transport simulat.
- El responsable ha comprovat en dispositius físics la persistència de les sessions de les PWA d’Orenetes i Senglars.

## Comprovacions directes de Codex

- **Durant el desenvolupament, en local.** L’assaig amb dades sintètiques en Docker, Auth i PostgREST va cobrir la denegació de l’alta lliure, les altes autoritzades, la conservació de les fitxes pendents de prova, la recuperació simulada i les operacions familiars. Les [proves dels recordatoris](../tests/family-registration.test.cjs) van comprovar els permisos per classe dels POST i els destinataris amb transport simulat.
- **En el tancament documental.** Git confirma que `d2349f7` integra la PR #4 i que el contingut versionat coincideix amb `5ad2525`. Codex ha comprovat els enllaços locals, els deu camps del control SQL, la transcripció dels deu parells de valors comunicats i el resultat de `git diff --check`. No ha repetit les proves funcionals, accedit a producció o Preview ni fet enviaments durant aquest tancament.

## Riscos i treball pendent de la fase 1

- El PIN familiar compartit és transitori. Els administradors i delegats han de [verificar manualment les noves altes](../sql/secure_family_registration_rollout.md#incorporació-durant-el-pilot). Cal revisar les 17 famílies pendents sense reclassificar-les automàticament.
- Queda pendent implementar la [identitat personal](AUTHENTICATION.md) i el [model B+C](INVITATIONS.md). Caldrà validar cada combinació d’adult, infant i matrícula per separat.
- Preview comparteix la base de dades de producció. Cal separar els entorns i mantenir les proves amb dades sintètiques en entorns aïllats.
- Continua oberta la incidència visual preexistent de les votacions en mòbil.

## Històric anterior al Bloc 1 · Fase 2 d’aïllament familiar

Referència [19a264f](https://github.com/mseglla/classehub/commit/19a264fa369d1fb450b57ea713fc3bdfbec5d729), amb la PR #2 integrada. El responsable del pilot ha executat la [migració](../sql/20261211_class_family_isolation_enforce.sql) al SQL Editor i ha comunicat que ha acabat sense errors. Les comprovacions següents provenen dels resultats aportats pel responsable.

- Abans del canvi, HTTP 200 a la ruta familiar en les dues classes, prevalidació sense inconsistències i 17 famílies actives pendents de revisió. Històric local de 19/19 proves JavaScript, migració, reversió i reaplicació. Auditoria de dependències internes i revisió estàtica de credencials superades dins l’abast local.
- [Recuperació](BACKUP_AND_RECOVERY.md) del conjunt de les 20.34 UTC verificada a les 20.35 UTC. PostgreSQL 17.12, 28 taules, 647 files, integritat i neteja correctes, codi 0. Abast limitat a public i dependències necessàries. La primera exportació de public sola era insuficient. Conservar les evidències en privat.
- Després del canvi, presents l’esquema intern de reversió i l’índex de PIN. Es mantenen els recomptes de 17 actives i 17 pendents. No modificar aquest col·lectiu automàticament.
- Sense SELECT de taula per a anon i authenticated sobre families i category_limits. De 13 funcions consultades, 12 sense EXECUTE per als dos rols i amb EXECUTE per a service_role. En aquell moment, `self_register_family` encara era pública. El Bloc 1 ha revocat aquest accés.
- El responsable confirma la prova funcional de les dues PWA a iPhone després de la migració, incloses sessió, agenda i consulta d’esdeveniments. No s’han provat escriptures ni esgotament de quota a producció.

### Límits de la verificació de fase 2

Cap consumidor extern conegut. Els dos escanejos de cada taula antiga i l’absència d’escriptures registrades són compatibles amb les exportacions. Les estadístiques no atribueixen l’origen dels accessos. No s’han obtingut registres de la passarel·la ni s’ha acreditat l’actualització de tots els clients antics.

No repetir la migració de fase 2. Conservar `ch_phase2_backup`. La [reversió completa de fase 2](../sql/class_family_isolation_rollout.md) reobriria permisos anteriors. Per a incidències del Bloc 1, seguir la [reversió sense reobrir l’alta](../sql/secure_family_registration_rollout.md#reversió-sense-reobrir-lalta).
