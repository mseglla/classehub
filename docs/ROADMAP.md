# Full de ruta

L’[estat operatiu](PROJECT_STATUS.md) recull l’execució. Cada fase té un resultat observable. Els números són del producte, independents dels de les migracions.

| Fase | Abast | Criteri de sortida |
| --- | --- | --- |
| 1 · Seguretat i estabilitat | [Autoritzar altes i vinculacions](INVITATIONS.md) per invitació o sol·licitud independent (B+C), [accés personal i autologin](AUTHENTICATION.md), separar Preview | Cada vinculació requereix autorització, les proves entre classes i escoles passen i QA no toca producció |
| 2 · Configuració universal | Investigar subgrups absents, configurar grups, [aniversaris reversibles](BIRTHDAYS.md), noms, colors, icones, sessió i [PWA única amb agenda familiar](PWA.md) | Una classe nova té les mateixes funcions sense reconstruir el client. Sortir explícitament és possible i la sessió habitual persisteix |
| 3 · Administració | Plataforma, escola, delegats, [relleu](SCHOOL_DIRECTORY.md#continuïtat-i-relleu), classes i [canvi de curs](SCHOOL_YEARS.md) | Cada rol pot gestionar només el seu àmbit, amb proves positives i negatives |
| 4 · Alta autònoma | Web pública, [directori híbrid](SCHOOL_DIRECTORY.md), verificació, assistent, invitacions i [cens opcional](INVITATIONS.md) | Una escola completa el recorregut de la [visió](VISION.md) sense ajuda tècnica |
| 5 · Experiència | Administració mòbil, benvinguda i guia animada d’instal·lació | Famílies i delegats completen els fluxos principals en iOS i Android |
| 6 · Validació comercial | Segona escola independent, adopció, costos i preu | Pilot documentat i decisió comercial fonamentada. Revisar privacitat, compliment i seguretat abans de l’obertura pública |
| 7 · Comunitats | Barris, clubs, associacions i motor d’intencions amb IA | Validar un cas voluntari fora de l’escola amb dades sintètiques abans d’ampliar l’abast |

La privacitat, l’accessibilitat i l’experiència mòbil s’apliquen des del primer canvi.
