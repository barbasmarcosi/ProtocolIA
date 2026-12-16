# ProtocolIA — versión consolidada de la etapa, 2026-12-16

**Estado:** candidata consolidada para seguir evolucionando el producto. No es una
etiqueta nueva, no sustituye ni modifica `v1.0.0` y no certifica producción, uso
cotidiano ni aceptación del dueño. Publicar una etiqueta es una decisión del dueño
sobre el alcance descripto acá.

## Obtener exactamente la fuente probada

El commit de esta versión es `0a8045e156d8eb6dc0f95a9de2984fb2ac20f53b` en `main` (PR #426). Los cambios de
documentación posteriores no cambian su código. No usar el `main` móvil como si
fuera una versión fijada.

Desde un directorio nuevo, con acceso al repositorio:

```sh
git clone https://github.com/barbasmarcosi/ProtocolIA.git protocolia
cd protocolia
git checkout --detach 0a8045e156d8eb6dc0f95a9de2984fb2ac20f53b
npm run app:doctor -- --target nestjs
npm ci
npm run check:vnext
npm run app:build -- examples/vnext/workshop-itemized-guard --target nestjs --out /tmp/protocolia-nest --passport
npm run app:test -- /tmp/protocolia-nest
```

Elegir un directorio de salida nuevo y vacío. Para Spring, usar `modular-spring`
en doctor y en build, con otro directorio de salida. Requiere Node 24, npm y
Docker Compose; Spring además Java 21 y Maven. `app:test` usa una base
desechable y no toca datos de producción.

## Alcance y evidencia

La aplicación de referencia es el taller (examples/vnext/workshop-itemized-guard):
clientes, vehículos, órdenes con cargos itemizados inmutables, cobros exactos,
reversiones, conciliación y ajustes, generada para NestJS y para modular Spring
Boot, con PostgreSQL y UI React.

| Capacidad | Evidencia y límite |
| --- | --- |
| Contrato TypeSpec a IR, OpenAPI y aplicación | Ambos destinos, sellados y con Passport. No genera cualquier regla de negocio. |
| Recorrido del dueño | Cada etapa, desde el mapa de requisitos hasta la recuperación, con su comprobación automática: [PRODUCT_JOURNEY.md](../vnext/PRODUCT_JOURNEY.md). Las etapas humanas siguen NOT_RUN. |
| Diagnóstico de errores | Un contrato roto se detiene con archivo, línea, columna y regla, y no deja aplicación. |
| Passport y continuación por un agente | Fuentes portables, hashes, AGENTS.md y los comandos de PROJECT_HANDOFF.md, que pasan antes y después de evolucionar. Los hashes no prueban aprobación comercial. |
| Cobros y conciliación exactos | Escenarios HTTP, concurrencia y auditoría del contrato de referencia. Un cobro registrado no es una acreditación bancaria. |
| Evolución verificada | Checkpoint, preflight aislado, evolución verificada y db:stage, con el esquema evolucionado igual a uno nuevo y las filas, el diario y la auditoría conservados. Tipos de cambio cubiertos y rechazados: [WORKSHOP_GUIDE.md](../vnext/WORKSHOP_GUIDE.md). Las extensiones humanas en `extensions/` se conservan byte a byte. No es una garantía para toda migración. |
| Recuperación | La imagen anterior se recupera de una caída inyectada sobre una copia restaurada, sin tocar la base viva. No hay comando de corte ni de reversión en producción. |
| UI y accesibilidad automatizada | Flujos móviles, teclado, contraste, nombres accesibles estables y axe. No es certificación ni revisión con lector de pantalla. |

### Corridas

- Integration del PR #425 (fase I y recorrido J), ambos destinos:
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49721846335.
  Imprime, entre otras, `PROTOCOLIA_WORKSHOP_DELIVERY_JOURNEY_PASS`,
  `PROTOCOLIA_WORKSHOP_RECOVERY_DRILL_PASS`,
  `PROTOCOLIA_WORKSHOP_VERIFIED_COMPUTED_RULE_EVOLUTION_PASS`,
  `PROTOCOLIA_WORKSHOP_VERIFIED_MONEY_MAXIMUM_EVOLUTION_PASS`,
  `PROTOCOLIA_WORKSHOP_HUMAN_EXTENSIONS_PRESERVED_PASS` y
  `PROTOCOLIA_WORKSHOP_DELIVERY_AFTER_EVOLUTION_PASS`.
- Regresión completa sobre `ed5248d` (después del PR #425):
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49725888383.
  88 de 100 trabajos pasaron. Los 12
  restantes mostraron dos garantías existentes rotas por cambios anteriores de
  la etapa:
  - Un nombre de entidad libre ya no se rechazaba en la guarda de doble control
    cuando la entidad no tenía transiciones (10 trabajos r2-state-only).
  - El contrato de prueba "incompatible" de la evolución por versiones había
    pasado a ser compatible cuando se admitió acortar textos (2 trabajos).
  El PR #426 restaura ambas: la guarda valida el nombre antes que nada, y el
  contrato de prueba vuelve a pedir un cambio que el planificador rechaza
  (acortar una identidad pública).
- PR #426: Integration
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49731404720, con
  quality y research, 94 de 94 comprobaciones verdes.
- Regresión completa sobre `0a8045e`:
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49736613014.
  Sus 107 trabajos pasaron, el paquete de fuentes del taller incluido. En el
  primer intento, dos trabajos se cayeron antes de probar nada, por fallas de
  descarga del runner (Maven Central devolvió 429 y un repositorio apt devolvió
  403); el único reintento de esos dos trabajos pasó.

## Reproducibilidad

Desde un clon nuevo de `0a8045e`, en un directorio sin dependencias previas, `npm ci`, `npm run check:vnext` (773 de 773 pruebas y el gauge de
TypeSpec), `app:doctor` y `app:build` pasaron en ambos destinos. Dos builds
seguidos del taller dieron, en cada destino, fuentes generadas idénticas byte a
byte (sin contar `target/` ni `node_modules/`), con el mismo hash de IR
(`64642e18…`). La misma comprobación ya había pasado sobre `ed5248d`. El jar que Maven compila para Spring no es idéntico entre builds
porque lleva marcas de tiempo; la reproducibilidad vale para las fuentes
selladas, no para el binario compilado.

## Seguridad

- `npm audit` sobre el workspace informa 7 avisos (3 altos y 4 moderados), todos
  en dependencias de desarrollo del toolchain TypeSpec fijado en 1.17.0 (`tar`,
  `undici`, `semver`, `fast-uri` y paquetes de `@scalar`). Ese toolchain corre en
  la máquina de quien genera, con contratos propios; no viaja en las aplicaciones
  generadas. La corrección pide pasar a `@typespec/compiler` 1.19.0, un cambio de
  toolchain que queda en el [backlog](../vnext/BACKLOG.md).
- Las dependencias de las aplicaciones generadas no se auditaron en esta etapa.
- Los controles de seguridad, integridad y persistencia de la CI siguen como
  estaban: ninguna suite se quitó ni se debilitó en esta etapa. No hay prueba de
  penetración ni revisión de seguridad independiente.

## Limitaciones

- Alcance acotado al taller. Facturación, impuestos, devoluciones externas,
  liquidaciones y backups operativos necesitan requisitos y evidencia propios.
- No hay corte, reversión ni alta disponibilidad de producción.
- Las etapas humanas siguen pendientes: confirmación de requisitos por el dueño,
  recorrido de uso real, revisión con lector de pantalla, aceptación de uso
  cotidiano y autorización de despliegue. Ninguna corrida de CI las reemplaza.
- **La generalización a sistemas que el motor no vio no está resuelta.** S31 no
  llegó a 5/5 y S32 quedó PARTIAL en sus dos corridas, con 0 de 85 escenarios
  comparables coincidentes. Ambos resultados se conservan como evidencia y son
  el trabajo prioritario de la etapa siguiente; toda mejora posterior se informa
  como evolución posterior a la prueba holdout.
- Lo que quedó fuera de esta etapa está en el [backlog](../vnext/BACKLOG.md).

## Próximo desarrollo

Priorizar la generalización (S31 y S32) y, sobre esta versión, el backlog de
evolución. La etiqueta `v1.0.0` permanece inmutable.
