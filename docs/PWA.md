# Una sola PWA de ClasseHub

Decisió de producte acordada. Implementació pendent. Cada adult accedeix a totes les seves classes autoritzades des d’una sola instal·lació. Els accessos directes opcionals per classe queden per a una fase posterior.

## Què s’obre

Després de recuperar la [sessió personal](AUTHENTICATION.md), comprovar els permisos vigents. Si l’entrada prové d’una invitació, seguir el [flux de vinculació](INVITATIONS.md). Un enllaç o una notificació amb destinació concreta obre el contingut si el compte hi té accés. Si l’ha perdut, mostrar un avís genèric i tornar a l’inici sense exposar dades de la destinació.

| Entrada des de la icona | Pantalla inicial |
| --- | --- |
| Cap classe familiar | Invitacions, sol·licituds i opció de crear una comunitat. Si només té permisos de gestió, obrir el seu espai de gestió |
| Una classe | Agenda de la classe sense selector inicial, encara que hi tingui dos infants |
| Dues classes o més | Agenda familiar cronològica amb filtres per infant i classe, també quan pertanyen a escoles diferents |

Els adults amb funcions de gestió disposen d’un accés separat a l’administració del seu àmbit. Les classes que només gestionen no s’afegeixen a l’agenda familiar.

## Agenda i respostes

- Identificar amb text la classe i els infants afectats. Si coincideixen noms de classe, mostrar també el centre. Conservar la identitat visual de cada grup sense dependre només del color.
- Mostrar una sola vegada un avís general amb el mateix identificador d’escola i de publicació que arriba per dues classes. No agrupar activitats diferents només perquè coincideixen títol i data.
- Per a una acció per infant, conservar l’estat individual. Si dos germans comparteixen una sortida i un ja ha confirmat, mostrar qui falta i comptar una sola acció pendent. Confirmar per un infant no ha de respondre per l’altre.
- Verificar els permisos al servidor per a cada lectura i resposta. Després de canviar de compte o retirar un vincle, descartar-ne les dades locals i revisar les subscripcions de notificacions.

## Transició i proves d’acceptació

1. Mantenir les PWA del pilot i les rutes existents durant la transició. Oferir instruccions per obrir la nova app i verificar el compte. No donar per transferides la sessió ni les subscripcions.
2. Provar a iPhone i Android l’obertura des de la icona, WhatsApp i notificacions simulades. Comprovar que una mateixa notificació no es duplica durant la coexistència. Utilitzar dades sintètiques i enviaments simulats.
3. Verificar que afegir una classe o canviar de curs actualitza l’agenda sense reinstal·lar, modificar el codi ni reconstruir l’aplicació.
4. Abans de retirar els accessos antics, comprovar la continuïtat d’accés de les famílies i documentar la reversió. Si falla la transició, conservar els accessos autoritzats existents.
