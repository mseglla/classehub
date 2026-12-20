# Còpia i recuperació local de ClasseHub

**20 de desembre de 2026.** El responsable ha comprovat la instantània i generat
el conjunt coherent via Session pooler. Restauració local del conjunt real
de PostgreSQL 17.11 amb eines 17.12 superada, codi 0 i neteja confirmada.
La còpia històrica només de public continua incompleta.

El verificador inicialitza el clúster amb el superusuari propietari original
de pg_catalog i plpgsql registrat al catàleg, sense importar contrasenyes.
Crea postgres abans dels rols d’aplicació per reproduir l’ordre dels
destinataris de les ACL per defecte en pg_dump. La comparació del DDL continua
sent estricta. L’ordre alfabètic anterior canviava tres blocs del conjunt real.

En cas d’error, consultar stage, subphase, error_type, description i exit_code.
command_exit_code correspon al procés fill i sqlstate al diagnòstic estructurat
quan existeix. Un valor nul indica que el codi no està disponible. Per exemple,
schema-only amb default_acl_order indica una discrepància d’ordre detectada
per Python després d’extreure correctament els dos esquemes. No publicar
stderr, SQL, contingut dels fitxers ni traces de depuració.

## Què es recupera

| Destinació | Requisits i límits |
| --- | --- |
| Supabase compatible | Verificar prèviament les versions, els rols i pertinences, ACL, extensions, funcions Auth i l’existència dels mateixos UUID amb la identitat correcta. Només amb aquestes garanties es pot plantejar carregar `public` en un destí buit autoritzat. No importar rols globals ni inserir UUID a l’Auth gestionat. L’executor no escriu en aquest destí. |
| PostgreSQL 17 buit | El verificador local crea el clúster temporal, els rols sense contrasenyes, els objectes d’Auth imprescindibles, les claus referenciades i les extensions compatibles. Restaura `public` i el compara. No permet iniciar sessió com aquelles identitats. |
| Supabase complet | Caldrien, entre altres, Auth complet, altres esquemes, objectes de Storage, configuració de serveis, secrets i funcions desplegades. Fora de l’abast. |

La imatge Supabase 17.6.1.147 de les proves aporta el DDL original per a la
prova sintètica. El seu estat inicial no acredita que coincideixi amb Auth
gestionat, que pot tenir migracions posteriors. Per això la recuperació
reprodueix el DDL de l’origen sobre PostgreSQL oficial, sense arrencar GoTrue,
PostgREST ni processos de la pila Supabase.

## Abans d’exportar

- Autorització explícita, màquina privada, captura de terminal desactivada,
  macOS, Python 3.10+, Docker Desktop local de confiança amb context
  `desktop-linux` i socket de l’usuari, imatge oficial `postgres:17` local per exportar.
  Conservar l’ID d’imatge, revisió del codi i operador en privat. Usar la
  mateixa versió d’eines per verificar. La prova sintètica necessita també
  la imatge Supabase local de `tests/supabase/compose.yaml`.
- Muntar la imatge xifrada a `/Volumes/ClasseHubSecure` amb `backups/`.
  Instal·lar el certificat arrel PEM verificat independentment del servidor
  a `/Volumes/ClasseHubSecure/root.crt`. No hi ha d’haver cap clau privada.
  Cal que Docker Desktop pugui muntar aquests fitxers i escriure al directori
  nou. No es modifica el directori `*_pre_security_phase2`.
- Triar la connexió directa o **Session pooler** amb TLS i certificat coincident.
  Per al Session pooler, copiar l’host i l’usuari complet amb el sufix del
  projecte que indica Supabase per a aquest mode, port 5432. Per a la
  connexió directa, usar l’host i el rol directes. No usar Transaction pooler.
  No hi ha canvi automàtic de ruta. Calen connexions simultànies a la mateixa
  instància i base. Usar un rol autoritzat de només lectura amb visibilitat
  completa de public, seqüències, catàlegs i UUID d’Auth, i permisos per als
  bloquejos ACCESS SHARE de pg_dump. Comprovar que RLS no oculta files.
  No concedir permisos automàticament. Si és insuficient, aturar.
- Coordinar una finestra sense DDL ni escriptures, incloses tasques que
  consumeixin seqüències. Els comptadors no estan subjectes a MVCC.
  El catàleg i els tres pg_dump comparteixen la instantània exportada
  per una transacció REPEATABLE READ READ ONLY. La connexió es manté oberta
  fins al darrer dump. Una sola exportació amb dades d’Auth inclouria
  columnes que no necessitem.

## Conservar i recuperar la imatge PostgreSQL

L’exportació resol l’etiqueta local una vegada i executa tant la consulta de
versió com l’exportació amb el mateix ID immutable. El camp opcional `image`
del manifest conté `id`, `platform` i `digest` (referència de repositori o
null). La recuperació selecciona el digest registrat, comprova plataforma
i identitat local i executa per ID amb `--pull=never`. Si el manifest només
té ID, cal conservar aquella imatge exacta. La versió de pg_restore i pg_dump
ha de coincidir exactament amb `tools` abans d’inicialitzar PostgreSQL.

Per als manifests antics sense `image`, la versió 17.12 té una referència
compatible provada a linux/arm64. El manifest antic no permet establir quin
digest es va usar en l’exportació original. Per a altres versions antigues,
indicar explícitament un digest verificat si l’etiqueta local ja ha canviat.
L’opció `--image` només accepta `postgres@sha256:` i 64 dígits hexadecimals.
No pot substituir un digest diferent registrat al manifest.

Si falta la imatge, preparar-la **fora de la restauració**, abans de muntar
dades, en un entorn amb accés autoritzat al registre. Fer servir el digest
del manifest verificat o, per al conjunt històric 17.12, el següent.

```sh
image=postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9
docker --context desktop-linux pull --platform linux/arm64 "$image"
docker --context desktop-linux image inspect "$image" --format '{{.Id}} {{.RepoDigests}} {{.Os}}/{{.Architecture}}'
```

Per a altres plataformes, respectar la del manifest. Si el registre deixa
de servir la imatge, cal una còpia pròpia prèvia. Conservar-la separadament
amb `docker image save` i una suma SHA-256 independent. Verificar la suma
abans de `docker image load` i comprovar que Docker pot resoldre el digest
registrat o l’ID si el manifest no tenia digest. Alguns formats de transport
poden perdre la referència de repositori. Provar la recuperació de la imatge
abans de retirar l’original. Si falta la identitat exigida, aturar-se.

Amb la imatge local verificada, aquesta ordre demana el nom del conjunt i
el SHA-256 del manifest. També es pot ometre `--image` i el seu valor per
usar la selecció automàtica local.

```sh
python3 -B scripts/backup/recover.py --image "$image" --bundle
```

## Ordres des de l’arrel del repositori

Proves locals sense producció ni muntatges reals.

```sh
python3 -B tests/recovery/smoke.py
python3 -B tests/recovery/bundle.py
```

Amb autorització, comprovar primer la ruta escollida en una terminal interactiva.

```sh
python3 -B scripts/backup/backup.py --check
```

La prova obre dues connexions de només lectura amb la mateixa configuració TLS.
La primera manté la transacció oberta mentre la segona importa la instantània
amb SET TRANSACTION SNAPSHOT. Comprova processos PostgreSQL diferents i que
l’exportador continua actiu. Acaba amb ROLLBACK, sense consultar taules de
l’aplicació ni crear fitxers. Exigir codi 0 i el missatge d’importació correcta.
Si falla, aturar-se. El resultat local sintètic no acredita la ruta real,
els permisos de pg_dump ni els límits de temps d’una còpia completa.

Després de superar la prova, repetir els mateixos paràmetres per generar la
còpia dins de la finestra acordada. L’exportador espera síncronament cada
pg_dump i només tanca la transacció quan acaben els tres.

```sh
python3 -B scripts/backup/backup.py
```

Introduir en ordre host DNS, port, base, rol de lectura i contrasenya.
Tots els camps s’oculten. El client rep les dades per stdin i passa la
contrasenya a libpq per entorn transitori dins del contenidor. No s’escriu
en fitxers, arguments ni logs. Cal confiar en els administradors de Docker
i del Mac. SSL verify-full, CA explícita, GSS alternatiu desactivat,
default_transaction_read_only activat i pg_dump sense peticions interactives.
Només el client d’exportació té xarxa. Sense reintents amb TLS relaxat.

La sortida correcta és una ordre completa per copiar i executar, amb el nom
únic i el SHA-256 del manifest. Conservar-la independentment del volum.
També es pot executar l’ordre interactiva següent i introduir els dos valors en línies separades.

```sh
python3 -B scripts/backup/recover.py --bundle
```

No recalcular el digest des d’un conjunt sospitós. La suma comprova integritat,
no autoria. No executar dumps o SQL de procedència dubtosa. Un directori
parcial sense ordre de verificació no és una còpia acceptada. Conservar-lo
en privat i revisar la causa. Cada intent crea una carpeta diferent.

Per inspeccionar exclusivament la còpia històrica es pot executar
`python3 -B scripts/backup/recover.py`. S’atura a dependencies amb codi 1.
No hi ha opció de completar-la amb dades d’un instant diferent.

## Inventari privat i minimització

Tot s’escriu directament a una carpeta nova `backups/application-…/` del volum.

| Fitxer | Contingut i necessitat |
| --- | --- |
| classehub_public.dump | Format custom amb dades i DDL complets de l’aplicació. Inclou informació familiar, PIN i possibles identificadors de notificació imprescindibles per comprovar fidelitat. Tractar tot l’arxiu com a secret. |
| catalog.json | Definició original d’auth.uid(), propietaris, ACL, rols sense contrasenyes, opcions de pertinença, FK, versions i dependències. Els UUID pseudònims corresponen només a auth.users.id referenciats per ch_admin_class_permissions.user_id. Calen per conservar la FK sense canviar vinculacions. |
| users-pre.sql i users-post.sql | Només DDL d’auth.users, inclosos índexs, restriccions i permisos. Es carreguen abans i després dels UUID. |
| manifest.json | Format, data de captura, versions, imatge Docker en conjunts nous, recompte d’objectes del catàleg, abast, exclusions i sumes SHA-256 dels quatre fitxers. El digest extern protegeix el manifest. |

No es copien files de sessions, refresh tokens, secrets MFA, correus,
metadades ni hashes de contrasenya d’Auth. Els noms de columnes poden
aparèixer al DDL. Les files locals d’Auth contenen els UUID originals i els
valors per defecte del DDL. Si falta un camp obligatori sense valor per
defecte, aturar i justificar-lo abans d’ampliar l’exportació. No inventar-lo.

## Criteris d’acceptació

El verificador comprova el manifest i els fitxers, munta el dump en lectura,
en torna a verificar el digest en tmpfs i llegeix els complements verificats
per stdin. Crea un contenidor exclusiu sense xarxa, ports ni logs Docker,
amb arrel de lectura, PGDATA i /tmp en tmpfs i límit de memòria de 768 MiB.
El controlador compara dades també en RAM del Mac. Protegir disc i memòria
virtual. PostgreSQL escolta només al socket privat. La prova TLS sintètica
usa loopback dins de la xarxa desconnectada del contenidor d’origen.

El clúster local retira únicament l’esquema buit inicial amb RESTRICT.
pg_restore aplica public en una transacció estricta. Es reprodueix USAGE
de PUBLIC només si consta a l’origen, perquè pg_dump pot ometre el privilegi
inicial del clúster. Es comparen DDL reexportat, ACL, ACL per defecte,
propietaris, funcions, RLS, polítiques, triggers, índexs i restriccions,
blocs COPY amb multiplicitat, seqüències, DDL d’Auth, UUID i catàleg de
dependències. S’exigeixen índexs vàlids, restriccions validades i triggers
actius. Diferències d’ordre del DDL poden causar un rebuig conservador.

Exigir codi 0, stage verified, public_verified i cleanup certs, sense error.
Conservar el JSON agregat en privat. supabase_verified continua fals.
La neteja només elimina l’ID creat i en comprova l’absència. El contenidor
de recuperació caduca als 900 segons. Si s’interromp, comprovar nom, etiqueta
i ID abans de retirar únicament aquell contenidor. Mai fer prune.
Desmuntar el volum després de conservar les evidències.

### Límits de la prova

La consulta segueix pg_depend i pg_shdepend, inclosos auxiliars registrats,
i les pertinences ascendents dels rols seleccionats. Les funcions de public
viatgen dins del dump. Només s’automatitza el contracte extern conegut
d’Auth. Altres FK, extensions no admeses, triggers d’Auth amb cicles,
atorgants no reproduïbles o divergències requereixen revisió. Les extensions
admeses són plpgsql i, dins d’extensions, citext, pgcrypto, uuid-ossp,
unaccent i pg_trgm si la imatge ofereix la versió i el propietari pot crear-la.
No es reprodueixen ajustos globals de connexió ni l’historial dels atorgants
de pertinences. SQL dinàmic, referències textuals i search_path poden escapar
del catàleg. Revisar els auxiliars en privat i assajar els fluxos amb dades
sintètiques segons el [procediment de fase 2](../sql/class_family_isolation_rollout.md).
La fidelitat de l’arxiu no acredita per si sola una sessió real ni autoritza
la migració.
