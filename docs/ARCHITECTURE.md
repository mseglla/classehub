# Arquitectura actual

React i Vite serveixen la interfície mòbil. Vercel allotja l’aplicació i les funcions HTTP. Supabase proporciona PostgreSQL, Auth i PostgREST. El pilot admet diverses classes. La incorporació autònoma d’escoles encara està pendent.

## Recorregut familiar

1. La ruta identifica la classe sol·licitada. Les PWA instal·lades tenen context propi per classe. Afegir-ne una encara requereix configuració al codi i reconstrucció. L’arquitectura acordada evoluciona cap a [una sola PWA](PWA.md) amb les classes autoritzades de cada compte.
2. El [client familiar](../src/utils/classFamilyData.js) envia classe, PIN, acció i entrada per POST a [class-family-data](../api/class-family-data.js). El cos conté informació confidencial. Evitar enregistrar-lo.
3. L’API limita peticions, valida l’acció i l’àmbit dels recursos i invoca les operacions previstes amb privilegis de servidor. Els errors no han d’activar accessos alternatius.
4. La [fase 2 d’aïllament](../sql/class_family_isolation_rollout.md) restringeix les RPC familiars amb PIN. La recuperació continua separada i només utilitza fitxes actives i contactes existents de la classe.

## Alta i recordatoris en producció

El [Bloc 1](PROJECT_STATUS.md) tanca l’autoregistre també a la base de dades. S’ha revocat `EXECUTE` sobre `self_register_family` per a `PUBLIC`, `anon`, `authenticated` i `service_role`. La ruta antiga és informativa i l’API de benvinguda retorna HTTP 410. Després de la [verificació manual](../sql/secure_family_registration_rollout.md#incorporació-durant-el-pilot), un administrador o delegat de la classe fa l’alta des d’AdminPage amb Supabase Auth i RLS per classe. Qualsevol correu associat pot recuperar l’accés encara que no rebi recordatoris.

Les dues API de recordatoris comproven els permisos sobre la classe del recurs. Els [recordatoris d’organització](../api/send-reminders.js) consulten els contactes de les famílies actives validades de la classe. Els [de votacions](../api/send-poll-reminders.js) exigeixen `targetPollId` i `mode`. El mode `test` només utilitza el correu confirmat del compte autenticat i omet el PIN. El mode `bulk` s’adreça als contactes habilitats de famílies pendents de votar. Les peticions antigues o mixtes es rebutgen sense enviar.

## Límits de responsabilitat

- La classe delimita les accions familiars. Els avisos generals es comparteixen dins de l’escola. Cal validar la unicitat de la identitat d’escola abans d’ampliar el pilot.
- El PIN familiar compartit és transitori. La [transició a comptes personals](AUTHENTICATION.md) preveu Google, correu amb contrasenya i sessió persistent. El [model B+C acordat](INVITATIONS.md), pendent d’implementar, separa el compte personal de cada adult dels permisos per gestionar un infant sense registrar relacions de parentiu. Cada vinculació requereix autorització independent per infant i classe.
- Correu SMTP i notificacions push produeixen efectes externs. Les proves han d’utilitzar transports simulats o desactivats.
- Docker permet assajar amb Auth i PostgREST locals. Preview encara comparteix dades amb producció.

Per a decisions difícils de revertir, documentar context, opcions, decisió, conseqüències i criteri de revisió al costat del canvi. Distingir les propostes de les decisions acceptades.

## Alta autònoma prevista

El [directori híbrid de centres](SCHOOL_DIRECTORY.md) separa la referència pública del centre, les comunitats privades i la representació institucional verificada.

## Continuïtat entre cursos

El [model de canvi de curs](SCHOOL_YEARS.md) separa la identitat de la comunitat del nom i el nivell de cada edició anual. El delegat i l’administració escolar comparteixen el mateix procés de promoció amb permisos per classe. Les vinculacions i els rols tenen vigència pròpia. Les vinculacions familiars sense canvis es renoven automàticament. La consulta de l’històric queda reservada als delegats. El model encara no està implementat.
