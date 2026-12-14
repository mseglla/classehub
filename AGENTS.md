# Treball a ClasseHub

Abans de canviar fitxers, llegeix [l’estat](docs/PROJECT_STATUS.md), el [full de ruta](docs/ROADMAP.md) i les [regles de contribució](CONTRIBUTING.md). Comprova la branca i el diff local. Conserva els canvis aliens.

- Treballa per blocs amb criteris d’acceptació observables. Separa documentació, funcionalitats i migracions quan tinguin riscos o reversions diferents.
- Inspecciona els components, contenidors, tokens i classes existents. Dissenya primer per a mòbil. Corregeix l’origen dels problemes i evita sobreescriptures puntuals.
- Expressa les variants d’escola i classe amb configuració. Verifica una segona classe i els casos sense configuració.
- Revisa l’autorització al servidor i a la base de dades. Un slug o un identificador enviat pel client no acredita pertinença.
- Tracta Preview com a producció mentre comparteixin dades. Utilitza dades sintètiques en entorns aïllats. Cap alta fictícia a producció ni enviament real de prova sense autorització.
- No publiquis secrets, PIN, dades de menors, exportacions privades ni captures identificables. No contractis serveis sense valorar el cost amb el responsable.
- Tanca cada canvi indicant proves executades, resultats, omissions i riscos. Actualitza els documents afectats. Distingeix codi integrat, desplegament i verificació efectiva.
