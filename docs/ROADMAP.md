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

## Fase 1 · Oberta

El 25/12/2026 es va desplegar i verificar el Bloc 1 dins de l’[abast acreditat](PROJECT_STATUS.md). L’alta pública ha quedat tancada. Les [altes administratives per classe](../sql/secure_family_registration_rollout.md) requereixen verificació manual i el PIN familiar compartit és transitori.

Queden pendents la revisió de les 17 famílies, la identitat personal, les invitacions i sol·licituds B+C amb autorització independent per infant i vinculació, i la separació de Preview de la base de dades de producció. També cal resoldre la incidència visual preexistent de les votacions en mòbil.

## Fase 7 · Inspira’t

Hipòtesi de producte pendent de validar. Es manté la prioritat de la fase 1.

Una família que prepara els aniversaris del trimestre pot aprofitar idees que altres classes han provat. Podria filtrar per franja d’edat, pressupost i mida del grup, comparar activitats gratuïtes o de pagament i triar «Reutilitzar aquesta proposta». Obtindria un esborrany editable amb material, tasques, cost orientatiu i opcions per votar.

En acabar l’activitat, oferir als organitzadors una valoració breu i un consell opcional. Mostrar exactament què es compartiria i demanar autorització explícita, desmarcada per defecte. Publicar només una fitxa independent revisada per evitar identificacions. Excloure noms, contactes, fotografies, participants, respostes, converses i enllaços a l’esdeveniment original. Permetre retirar la fitxa. L’històric privat continua reservat als delegats.

Primer experiment amb exemples sintètics. Comparar el temps que necessiten dues classes per preparar una votació des de zero i a partir d’una proposta reutilitzable. Comprovar que una classe pot aprofitar la idea sense accedir a l’arxiu de l’altra. Valorar més endavant les reserves i comissions, amb transparència comercial i sense condicionar les recomanacions.
