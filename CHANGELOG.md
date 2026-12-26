# Historial de canvis

## 2026-12-26 · Bloc 2.1 · Disseny

- Documentada l’[arquitectura aprovada d’identitat i autoritzacions](docs/ARCHITECTURE.md#arquitectura-objectiu-aprovada) i definits els [criteris d’acceptació de 2.2.A i 2.2.B](docs/ROADMAP.md#bloc-22). Implementació pendent.

## 2026-12-25 · Bloc 1 en producció

- [PR #4](https://github.com/mseglla/classehub/pull/4) integrada a `d2349f7` a partir de `5ad2525`. El responsable confirma el desplegament i la verificació dins de l’[abast documentat](docs/PROJECT_STATUS.md). La fase 1 continua oberta.
- Revocat l’accés públic a `self_register_family`. Les rutes antigues d’alta mostren instruccions i la benvinguda retorna HTTP 410. Les sessions de les PWA d’Orenetes i Senglars persisteixen.
- Els recordatoris exigeixen permisos de classe. Els de votacions requereixen `targetPollId` i `mode`. Les proves d’autorització dels POST han utilitzat transport simulat.

## 2026-12-21 · Preparació local del Bloc 1

- Alta familiar gestionada per administradors i delegats de la classe. Ruta antiga informativa, benvinguda retirada i prova de recordatori sense PIN.
- Preparació de la [migració independent i del procediment de validació i reversió segura](sql/secure_family_registration_rollout.md).

## 2026-12-20 · Aïllament familiar en producció

- Retirats els permisos directes de navegador sobre les RPC familiars protegides i les taules antigues. En aquell moment l’alta pública continuava oberta. [Evidència i abast](docs/PROJECT_STATUS.md).
- Integrades les eines de còpia i restauració local de public i dependències.

- Documentació del producte, arquitectura, contribució i estat operatiu.

## Referència inicial · f2c87bc

- Integració del client i API d’aïllament familiar, scripts SQL i proves locals. Aplicació del SQL definitiu a producció pendent en aquest punt.

Aquest registre comença amb la referència indicada. Les versions anteriors no s’han reconstruït.
