# Accés personal i sessió persistent

Decisió de producte acordada. Implementació pendent. El pilot actual continua amb PIN familiar.

## Primera versió

Cada adult té un compte personal global gestionat amb Supabase Auth per a totes les escoles. La pantalla mòbil ofereix «Continua amb Google» i «Continua amb el correu». La segona via permet crear un compte amb correu verificat i contrasenya, entrar i recuperar la contrasenya. Incloure «Tanca la sessió» a Configuració i permetre revocar sessions d’altres dispositius.

Apple i els codis temporals per correu queden per a una fase posterior. Les passkeys són una opció de futur. El PIN familiar es manté durant la transició.

## Recorregut des de la invitació

1. Obrir l’enllaç des de WhatsApp. Si la sessió és vàlida, recuperar el compte i comprovar que correspon al destinatari. Oferir canviar de compte si cal.
2. Si cal identificar-se, tornar a la invitació després de Google o de verificar el correu. Si es cancel·la el procés, permetre reprendre’l sense consumir l’enllaç.
3. Aplicar les [regles de vinculació B+C](INVITATIONS.md). La identificació no activa per si sola cap permís sobre un infant. Mentre s’espera aprovació, mostrar només l’estat de la sol·licitud.
4. Si el vincle és actiu, obrir la classe de destinació. Sense destinació, obrir l’única classe autoritzada o l’[agenda familiar conjunta](PWA.md) si hi ha diverses classes. Un compte sense vincles conserva l’accés a les invitacions i sol·licituds pròpies.

## Criteris d’acceptació

| Escenari | Resultat esperat |
| --- | --- |
| Tornar a obrir la PWA o reiniciar el dispositiu | Recuperar la sessió si continua vigent i el dispositiu la conserva. Si cal tornar a entrar, preservar la destinació autoritzada |
| Canviar de classe o afegir un infant | Reutilitzar la sessió i comprovar el permís de cada vinculació al servidor |
| Canviar de mòbil | Identificar-se i recuperar els vincles actius sense repetir les altes |
| Combinar Google i correu | Conservar el mateix perfil quan s’acrediti la titularitat. No crear duplicats ni fusionar perfils per una coincidència de text |
| Sortir o revocar una sessió | Comprovar que no es pugui reobrir informació privada des de la memòria cau. Mesurar i documentar el temps efectiu de revocació |
| Retirar un vincle amb la sessió oberta | Bloquejar l’accés corresponent i conservar els altres vincles vigents |

Provar físicament a iPhone i Android el recorregut WhatsApp → navegador → identificació → instal·lació → primera obertura. Registrar si cal identificar-se de nou en passar a la PWA. No donar per feta la transferència de sessió. Provar també recuperació de contrasenya i canvi de compte en un dispositiu compartit.

## Transició del pilot

Conservar les 17 fitxes existents i les seves respostes. Una fitxa familiar no equival necessàriament a un adult. Verificar cada vinculació abans d’associar-la al compte personal. No convertir automàticament el coneixement del PIN compartit en control exclusiu de la fitxa. Mantenir una via de recuperació per a qui no tingui accés al contacte anterior.

**Proposta a validar per fitxa.** Distingir un PIN retirat d’un PIN pendent de generar. Mentre convisquin els dos accessos, limitar les operacions antigues que permetrien eludir un perfil personal o sobreescriure una resposta compartida sense confirmació. Un contacte històric no acredita una identitat personal.

Abans de retirar un PIN, assajar amb dades sintètiques la continuïtat d’accés i recuperació dels adults autoritzats. Comprovar que els enllaços antics, la recuperació per contacte i la generació massiva no puguin restablir-lo. Revisar els recordatoris i les subscripcions. La reversió ha de preservar les revocacions i els accessos legítims.

**Pendent de decisió.** Acordar les condicions exactes de retirada, l’assistència als adults amb correu compartit o inaccessible, els terminis de sessió i les operacions que exigiran una nova verificació.
