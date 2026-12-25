# Arquitectura actual

React i Vite serveixen la interfície mòbil. Vercel allotja l’aplicació i les funcions HTTP. Supabase proporciona PostgreSQL, Auth i PostgREST. El pilot admet diverses classes. La incorporació autònoma d’escoles encara està pendent.

## Recorregut familiar

1. La ruta identifica la classe sol·licitada. Les PWA instal·lades tenen context propi per classe. Afegir-ne una encara requereix configuració al codi i reconstrucció. L’arquitectura acordada evoluciona cap a [una sola PWA](PWA.md) amb les classes autoritzades de cada compte.
2. El [client familiar](../src/utils/classFamilyData.js) envia classe, PIN, acció i entrada per POST a [class-family-data](../api/class-family-data.js). El cos conté informació confidencial. Evitar enregistrar-lo.
3. L’API limita peticions, valida l’acció i l’àmbit dels recursos i invoca les operacions previstes amb privilegis de servidor. Els errors no han d’activar accessos alternatius.
4. La [migració aplicada](PROJECT_STATUS.md) restringeix les RPC familiars amb PIN. El [bloc 1 local](../sql/secure_family_registration_rollout.md) retira l’autoregistre i la benvinguda. Les altes passen per AdminPage amb Supabase Auth i RLS per classe. La ruta antiga és informativa. La recuperació continua separada i només utilitza fitxes actives i contactes existents. Consultar el [procediment SQL](../sql/class_family_isolation_rollout.md) per a les polítiques i la compatibilitat.

## Límits de responsabilitat

- La classe delimita les accions familiars. Els avisos generals es comparteixen dins de l’escola. Cal validar la unicitat de la identitat d’escola abans d’ampliar el pilot.
- El PIN identifica l’accés familiar actual. La [transició a comptes personals](AUTHENTICATION.md) preveu Google, correu amb contrasenya i sessió persistent. El [model B+C acordat](INVITATIONS.md), pendent d’implementar, separa el compte personal de cada adult dels permisos per gestionar un infant sense registrar relacions de parentiu. Una segona classe ha de requerir una autorització pròpia.
- Correu SMTP i notificacions push produeixen efectes externs. Les proves han d’utilitzar transports simulats o desactivats.
- Docker permet assajar amb Auth i PostgREST locals. Preview encara comparteix dades amb producció.

Per a decisions difícils de revertir, documentar context, opcions, decisió, conseqüències i criteri de revisió al costat del canvi. Distingir les propostes de les decisions acceptades.

## Alta autònoma prevista

El [directori híbrid de centres](SCHOOL_DIRECTORY.md) separa la referència pública del centre, les comunitats privades i la representació institucional verificada.

## Continuïtat entre cursos

El [model de canvi de curs](SCHOOL_YEARS.md) separa la identitat de la comunitat del nom i el nivell de cada edició anual. El delegat i l’administració escolar comparteixen el mateix procés de promoció amb permisos per classe. Les vinculacions i els rols tenen vigència pròpia. Les vinculacions familiars sense canvis es renoven automàticament. La consulta de l’històric queda reservada als delegats. El model encara no està implementat.
