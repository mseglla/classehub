# Estat del projecte · 20 de desembre de 2026

Referència d’aplicació [f2c87bc](https://github.com/mseglla/classehub/commit/f2c87bce6decdac922b44a8fbb811fd08b95964e). Fase 1 del producte. **La migració definitiva d’aïllament familiar continua pendent a producció.**

## Evidència disponible

- 20 de desembre, branca `feature/backup-recovery`. [Còpia i recuperació](BACKUP_AND_RECOVERY.md) provades amb PostgreSQL 17.12 i dades sintètiques, incloses instantània compartida amb canvi concurrent, TLS, FK d’Auth, rols i ACL. El responsable ha generat un conjunt coherent real via Session pooler. Restauració local verificada sobre PostgreSQL 17.12 amb comparació de public i dependències, codi 0 i neteja confirmada. La còpia anterior limitada a public continua incompleta. La PR #2 continua pendent d’integració. S’ha repetit la restauració amb el manifest anterior i la imatge local seleccionada per digest. Conservar les evidències en privat i confirmar vigència abans de migrar.

- El responsable comunica que la prova de l’API familiar a producció ha donat HTTP 200 i respostes de sessió correctes a les dues classes. L’auditoria interna de dependències i l’auditoria estàtica local de credencials han estat satisfactòries dins dels àmbits revisats.
- Segons el responsable, no hi ha consumidors externs coneguts de `families` ni de `category_limits`. Falta contrastar-ho amb els registres disponibles.
- GitHub registra Vercel en estat satisfactori per al commit. El responsable ha confirmat el funcionament de les dues PWA a iPhone. Això no acredita el recorregut intern de cada petició.
- Resultats comunicats de la sessió anterior: 19/19 proves JavaScript, migració, reversió i reaplicació locals, tres incidències històriques corregides i prevalidació sense inconsistències. Conservar les 17 famílies actives pendents de revisió.
- Preview comparteix la base de producció. L’alta pública encara permet obtenir un PIN sense acreditar la vinculació. Resoldre aquesta via abans d’ampliar el pilot.

## Pròxima operació

Seguir el [procediment de desplegament](../sql/class_family_isolation_rollout.md). Aturar el canvi si falta evidència d’algun prerequisit.

- [x] Validar les respostes de sessió de l’API familiar a les dues classes en producció.
- [ ] Completar la verificació de lectura per API i la revisió de clients antics i configuració del servidor.
- [x] Completar l’auditoria interna de dependències i l’anàlisi estàtica local de credencials dins de l’abast revisat.
- [ ] Contrastar els possibles consumidors externs amb els registres disponibles. Confirmar la cobertura de l’historial en la revisió de credencials.
- [x] Acreditar [còpia recuperable](BACKUP_AND_RECOVERY.md) de public i dependències en entorn aïllat, inclosos esquema, dades, propietaris i permisos.
- [ ] Confirmar que la còpia i la prevalidació continuen vigents per a la finestra de migració.
- [ ] Coordinar la finestra sense escriptures i aplicar només la [migració definitiva](../sql/20261211_class_family_isolation_enforce.sql) amb el rol previst.
- [ ] Verificar permisos efectius, sessions, aïllament, conservació de dades i funcionament de les dues PWA. Validar escriptures i límits en entorn aïllat. Davant regressions, aturar el desplegament i seguir el procediment de [reversió](../sql/20261211_class_family_isolation_rollback.sql).

Registrar data, entorn, commit, responsable, resultat i referència privada de les evidències. Actualitzar aquest document quan canviï l’estat operatiu. Següent bloc funcional: autorització de cada alta i vinculació addicional.
