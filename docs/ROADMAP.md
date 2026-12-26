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

El Bloc 2.1 fixa la [direcció arquitectònica aprovada](ARCHITECTURE.md#arquitectura-objectiu-aprovada). La implementació familiar amb comptes personals i la separació de Preview continuen pendents. L’[estat del projecte](PROJECT_STATUS.md#riscos-i-treball-pendent-de-la-fase-1) recull els riscos vigents.

### Bloc 2.2

Dos lliuraments amb revisions independents, encara sense implementar. Els criteris següents descriuen proves futures en local, amb dades sintètiques, serveis aïllats i enviaments simulats. Preview comparteix la base de producció i en queda exclosa.

#### 2.2.A · Validació i recuperabilitat

El [catàleg de recuperació](../scripts/backup/catalog.sql) només admet la referència externa a `auth.users` dels permisos administratius i recull els identificadors d’aquests comptes. El [verificador](../scripts/backup/backup.py) rebutja claus foranes externes no admeses. Cal cobrir les noves dependències abans d’introduir-les.

**Criteris d’acceptació**

- Reproduir el catàleg estructural en un entorn net amb una entrada explícita al [validador](../tests/supabase/validate.py), sense rutes personals ni dades reals.
- Assajar la [restauració de `public` i dependències](BACKUP_AND_RECOVERY.md) amb l’esquema actual i un cas sintètic amb una nova referència a un compte familiar sense rol administratiu. Comprovar que es recuperen totes les claus referenciades i que coincideixen estructura, integritat, permisos i polítiques RLS.
- Demostrar que una dependència desconeguda o una identitat necessària absent impedeix donar la restauració per bona. Documentar resultats i límits. La recuperació integral de Supabase queda fora de l’abast.

#### 2.2.B · Estructura educativa mínima

Després de revisar 2.2.A, assajar l’ampliació compatible per a comunitats, cursos, edicions i infants. Queden fora d’aquest lliurament l’inici de sessió familiar, les invitacions, l’assignació automàtica de vincles i la retirada de PIN.

**Criteris d’acceptació**

- Representar dues escoles, dues comunitats independents del mateix centre i dues edicions d’una comunitat. Provar noms repetits, homònims i classes sense subgrups. Una correspondència dubtosa queda pendent de revisió, sense fusionar ni moure fitxes.
- Reproduir les condicions del pilot amb 17 fitxes sintètiques pendents de revisió. Comparar abans i després els identificadors, els continguts i totes les relacions de `family_id`, a més dels recomptes. Conservar els PIN, els estats de revisió i els permisos. Distingir les opcions votades dels participants.
- Amb Auth i PostgREST, comprovar l’accés legítim per PIN i la gestió dels administradors i delegats actuals. Rebutjar matrícules que barregin infant i edició d’escoles diferents. Comprovar que una comunitat no pot consultar les noves dades privades d’una altra del mateix centre. Verificar permisos efectius i heretats, RLS i tancament de l’alta pública.
- Assajar migració, reversió i reaplicació sense perdre activitat ni reobrir permisos. Repetir la validació de recuperabilitat de 2.2.A sobre l’esquema ampliat.

#### Seqüència posterior proposada

Primer, validar el compte personal i el seu context de classes. Després, activar els vincles verificats i els fluxos B+C. Adaptar per separat la participació compartida, les preferències i els dispositius abans de [retirar el PIN de cada fitxa](AUTHENTICATION.md#transició-del-pilot). La PWA única, el canvi de curs i l’adhesió institucional mantenen les seves fases de producte.

## Fase 7 · Inspira’t

Hipòtesi de producte pendent de validar. Es manté la prioritat de la fase 1.

Una família que prepara els aniversaris del trimestre pot aprofitar idees que altres classes han provat. Podria filtrar per franja d’edat, pressupost i mida del grup, comparar activitats gratuïtes o de pagament i triar «Reutilitzar aquesta proposta». Obtindria un esborrany editable amb material, tasques, cost orientatiu i opcions per votar.

En acabar l’activitat, oferir als organitzadors una valoració breu i un consell opcional. Mostrar exactament què es compartiria i demanar autorització explícita, desmarcada per defecte. Publicar només una fitxa independent revisada per evitar identificacions. Excloure noms, contactes, fotografies, participants, respostes, converses i enllaços a l’esdeveniment original. Permetre retirar la fitxa. L’històric privat continua reservat als delegats.

Primer experiment amb exemples sintètics. Comparar el temps que necessiten dues classes per preparar una votació des de zero i a partir d’una proposta reutilitzable. Comprovar que una classe pot aprofitar la idea sense accedir a l’arxiu de l’altra. Valorar més endavant les reserves i comissions, amb transparència comercial i sense condicionar les recomanacions.
