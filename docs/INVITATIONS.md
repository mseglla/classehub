# Autorització de vinculacions familiars

Proposta P0 per revisar abans d’implementar. L’alta actual encara pot emetre un PIN sense validar la pertinença. La primera versió proposada utilitza invitacions individuals. L’aprovació de sol·licituds pel delegat queda com a alternativa posterior.

## Recorregut al mòbil

1. El delegat selecciona una classe que administra i convida un contacte. Pot consultar l’estat, revocar o substituir una invitació pendent.
2. La família veu l’escola, el curs i la classe fixats per la invitació. Obrir l’enllaç no consumeix la invitació. Si el grup és incorrecte, pot demanar que el delegat el corregeixi.
3. En confirmar, el servidor comprova el destinatari, la vigència i l’autorització existent del delegat. Consumeix la invitació i activa la vinculació en una sola transacció. Només després permet accedir a la classe.
4. Si la família ja existeix, ha d’acreditar la seva identitat abans d’afegir una vinculació. Cada classe requereix autorització independent. No fusionar registres per coincidència de nom o correu.

## Criteris d’acceptació

- Tancar la via directa de self_register_family i qualsevol ruta alternativa d’alta sense autorització. L’enllaç públic de classe permet iniciar sessió. No permet obtenir un PIN nou per si sol.
- El servidor determina l’escola, la classe i el curs. Una invitació reenviada no permet activar l’accés a un destinatari que no acrediti el contacte convidat.
- Una invitació caducada, revocada, substituïda o consumida no activa cap vincle. Dues confirmacions simultànies creen com a màxim una vinculació. Un error transaccional no deixa altes parcials.
- Conservar els accessos actuals. Provar sessions existents, canvi de classe i intents entre escoles. Cap invitació ni dada de menors als logs o a l’analítica.
- Provar en local amb dades sintètiques i transport simulat. Coordinar client, API i SQL perquè la reversió no reobri l’alta lliure.

## Decisions obertes

Definir com acreditar el contacte convidat, la caducitat, el tractament dels contactes addicionals i el model d’identitat familiar entre classes abans del canvi d’esquema.
