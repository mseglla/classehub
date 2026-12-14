# Com contribuir

Partir de main actualitzada i una branca curta per objectiu. Descriure el problema, l’abast exclòs i el resultat observable a la issue o a la PR. Fer commits petits amb prefix feat, fix, refactor, test o docs. Revisar el diff abans d’integrar.

## Comprovacions segons l’impacte

- Documentació: comprovar enllaços, ordres i coherència amb el codi. Distingir resultats anteriors de proves noves.
- Client o API: en un entorn aïllat amb dependències instal·lades, executar les ordres següents i registrar els resultats.

```bash
npm run build
node --test tests/*.test.cjs
```

- Interfície: validar en mòbil dues classes, estat buit, càrrega, èxit, error, persistència i canvi de context.
- Permisos: provar també accés denegat entre classes i escoles amb dades sintètiques. Revisar el [validador local](tests/supabase/validate.py) i el [procediment](sql/class_family_isolation_rollout.md). El validador requereix un catàleg privat, accepta la ruta com a primer argument i elimina els volums del projecte Docker en acabar. Utilitzar un projecte de proves exclusiu. Pendent eliminar la dependència d’una ruta personal i preparar una entrada reproduïble per a CI.
- Migracions: documentar prerequisits, impacte, restauració, ordre, comprovacions posteriors i criteris de reversió.

## Tancament

La PR ha d’explicar què s’ha comprovat i què queda pendent. Actualitzar documentació i historial si escau. Per als canvis desplegables, registrar la verificació de producció abans de tancar la tasca. Una compilació correcta només acredita la compilació.

Abans d’obrir el servei, revisar titularitat del codi i actius, llicències de dependències, accessos als proveïdors, recuperació i tractament de dades. Conservar evidències sensibles fora del repositori.
