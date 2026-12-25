# Estat del projecte · 21 de desembre de 2026

**Fase 2 d’aïllament familiar desplegada a producció.** La fase 1 del [full de ruta](ROADMAP.md) continua oberta. Prioritat P0 — [autoritzar les noves vinculacions](INVITATIONS.md). Preview encara comparteix la base de producció.

## Bloc 1 · Desenvolupament local

Branca `feature/secure-family-registration` sobre `ef7edc5`. El [tancament de l’alta pública](../sql/secure_family_registration_rollout.md) està preparat per a revisió local. Pendent d’integrar, desplegar i verificar a producció. La fase 2 desplegada per si sola encara permet l’autoregistre.

Assaig amb dades sintètiques en Docker, Auth i PostgREST locals. S’han conservat les 17 fitxes pendents de prova, denegat l’alta lliure i comprovat les altes autoritzades, la recuperació simulada i la compatibilitat de les operacions familiars. La prova de la ruta informativa cobreix el marcatge amb React. Queden pendents la revisió visual mòbil i les PWA físiques amb aquest canvi. Cap enviament real.

## Registre del desplegament de fase 2

Referència [19a264f](https://github.com/mseglla/classehub/commit/19a264fa369d1fb450b57ea713fc3bdfbec5d729), amb la PR #2 integrada. El responsable del pilot ha executat la [migració](../sql/20261211_class_family_isolation_enforce.sql) al SQL Editor i ha comunicat que ha acabat sense errors. Les comprovacions següents provenen dels resultats aportats pel responsable.

- Abans del canvi, HTTP 200 a la ruta familiar en les dues classes, prevalidació sense inconsistències i 17 famílies actives pendents de revisió. Històric local de 19/19 proves JavaScript, migració, reversió i reaplicació. Auditoria de dependències internes i revisió estàtica de credencials superades dins l’abast local.
- [Recuperació](BACKUP_AND_RECOVERY.md) del conjunt de les 20.34 UTC verificada a les 20.35 UTC. PostgreSQL 17.12, 28 taules, 647 files, integritat i neteja correctes, codi 0. Abast limitat a public i dependències necessàries. La primera exportació de public sola era insuficient. Conservar les evidències en privat.
- Després del canvi, presents l’esquema intern de reversió i l’índex de PIN. Es mantenen els recomptes de 17 actives i 17 pendents. No modificar aquest col·lectiu automàticament.
- Sense SELECT de taula per a anon i authenticated sobre families i category_limits. De 13 funcions consultades, 12 sense EXECUTE per als dos rols i amb EXECUTE per a service_role. L’excepció és self_register_family, encara accessible públicament.
- El responsable confirma la prova funcional de les dues PWA a iPhone després de la migració, incloses sessió, agenda i consulta d’esdeveniments. No s’han provat escriptures ni esgotament de quota a producció.

## Límits i seguiment

Cap consumidor extern conegut. Els dos escanejos de cada taula antiga i l’absència d’escriptures registrades són compatibles amb les exportacions. Les estadístiques no atribueixen l’origen dels accessos. No s’han obtingut registres de la passarel·la ni s’ha acreditat l’actualització de tots els clients antics.

No repetir la migració. Conservar `ch_phase2_backup`. En cas de regressió, consultar el [procediment de desplegament i reversió](../sql/class_family_isolation_rollout.md). Una reversió completa reobre permisos anteriors.
