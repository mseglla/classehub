# Aniversaris i celebracions de classe

Decisió de producte acordada. Implementació i migració de les dades existents pendents. Vegeu el [model de vinculacions](INVITATIONS.md).

## Dues decisions independents

La visibilitat s’aplica a un infant en una classe i un curs. La participació és una resposta per infant i celebració. Canviar una preferència no modifica l’altra. Un infant pot participar en una festa sense publicar el seu aniversari o compartir la data sense assistir-hi.

## Alta i edició des del mòbil

Durant l’alta, mostrar «Què vols compartir amb les famílies d’aquesta classe?» i «Ho pots canviar quan vulguis». Permetre ometre el pas. Sense una decisió expressa, no compartir res. L’omissió no impedeix completar l’alta ni genera cap avís públic.

| Opció | Què es demana | Què veu la classe |
| --- | --- | --- |
| No compartir | Res | Cap entrada ni llista d’infants pendents |
| Només el període | Triar el trimestre o període configurat | Nom visible i període, sense cap data exacta |
| Dia i mes | Dia i mes, sense any | Nom visible, dia i mes dins del període corresponent |

El nivell acadèmic es gestiona separadament. La classe configura els períodes, però només un responsable habilitat pot autoritzar la publicació. Conservar com a configuració inicial setembre–desembre, gener–març i abril–agost. Si canvien els períodes i només es coneix el trimestre anterior, demanar confirmació en privat abans de reassignar-lo.

### Si he premut «No compartir» per error

1. A «Aniversaris», la persona habilitada veu una targeta privada de l’infant amb l’acció «Afegir aniversari». També hi pot arribar des de «Configuració → Els meus infants → Infant → Aniversari».
2. Les dues vies obren el mateix formulari. Mostrar infant i classe, fins i tot si hi ha germans a la mateixa classe. Permetre triar període o dia i mes i mostrar una previsualització del que veurà el grup.
3. En desar correctament, tancar el formulari, confirmar el canvi i actualitzar la llista. Si falla, conservar l’edició i oferir «Torna-ho a provar». No mostrar èxit abans de la confirmació del servidor.

Amb dades compartides, oferir «Modificar», «Deixar de compartir» i «Eliminar les dades de l’aniversari». Explicar què es conserva en deixar de compartir. Demanar confirmació per eliminar les dades. Tornar a compartir després d’eliminar-les requereix introduir-les de nou.

## Permisos i desacords

- Comprovar al servidor la vinculació, la classe, el curs i el permís específic. Ser delegat o contacte d’emergència no habilita per si sol a publicar la data.
- En retirar o reduir la visibilitat, aplicar el canvi des de la confirmació del servidor. Excloure els camps retirats de les respostes de l’API, invalidar les còpies de l’aplicació i cancel·lar recordatoris de divulgació pendents. No es pot recuperar informació ja vista o copiada.
- La visibilitat per període tampoc ha de revelar la data per l’ordre de la llista, el calendari o les notificacions. Ordenar alfabèticament les entrades sense dia compartit.
- Davant d’un desacord explícit entre responsables habilitats, aplicar l’opció més restrictiva i impedir ampliacions fins a la resolució. Un «No» propi per error es pot rectificar directament si no hi ha cap desacord. Evitar que una edició antiga sobreescrigui una retirada posterior.
- Registrar actor, moment, àmbit i canvi de preferència en un registre restringit, sense copiar la data de naixement als logs.

## Criteris d’acceptació

- Provar totes les transicions entre les tres opcions des de les dues entrades, incloses correcció, eliminació i nova alta. Comprovar el 29 de febrer, dates impossibles i límits dels períodes.
- Amb dos adults i dos infants, verificar que el canvi afecta només l’infant i la classe seleccionats. Comprovar el resultat amb una altra sessió autoritzada i una altra classe.
- Provar una retirada amb una segona sessió oberta, un conflicte simultani i una reconnexió de la PWA. No mostrar dates privades des de la memòria cau.
- Confirmar que retirar la data manté la resposta a la festa i que cancel·lar l’assistència no canvia la visibilitat.

## Abans de desplegar

Definir qui pot acreditar el permís de publicació, com resoldre desacords i quines dades privades es conserven en deixar de compartir. Revisar l’ús actual de la data completa per al nivell acadèmic. No eliminar dades existents automàticament ni interpretar una data prèvia com a autorització per publicar-la en altres classes o cursos.
