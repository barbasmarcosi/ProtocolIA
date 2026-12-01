# ProtocolIA — candidata developer-grade, 2026-12-01

**Estado:** alcance técnico documentado; no es una nueva etiqueta publicada.
No sustituye ni modifica `v1.0.0`. No certifica producción ni aceptación cotidiana.

## Obtener exactamente la fuente probada

La revisión de código elegida es
`be478658fcba2153690b0bb1841b40ab112a2966` (PR #193). Su integración en main fue
`53f9387c5d8da006d587a3218d2087d54ef3c3bb`. Los cambios de documentación posteriores
no forman parte del código de esta candidata. No usar el main móvil como si
fuera una versión fijada.

Desde un directorio nuevo, con acceso al repositorio:

```sh
git clone https://github.com/barbasmarcosi/ProtocolIA.git protocolia-candidate
cd protocolia-candidate
git checkout --detach be478658fcba2153690b0bb1841b40ab112a2966
npm run app:doctor -- --target nestjs
npm ci
npm run check:vnext
npm run app:build -- examples/vnext/workshop-itemized-guard --target nestjs --out /tmp/protocolia-candidate-nest --passport
npm run app:test -- /tmp/protocolia-candidate-nest
```

Elegir un directorio de salida nuevo y vacío. Para Spring, usar
`modular-spring` tanto en doctor como en build, con otro directorio de salida.
Requiere Node 24, npm y Docker Compose; Spring además Java 21 y Maven.
`app:test` usa una base desechable, no comprueba ni modifica datos de producción.

No hace falta descargar un artifact de Actions. El ZIP de CI es otra vía:
contiene fuentes, manifiesto y checksum, requiere acceso autenticado y caduca.
En PRs su manifiesto identifica el merge ref probado por GitHub, que puede diferir
del commit de código indicado arriba. Consultar ese manifiesto para la identidad
exacta del archivo; no intercambiar sus hashes.

## Alcance y evidencia

| Capacidad de esta candidata | Evidencia y límite |
| --- | --- |
| Contrato TypeSpec a IR/OpenAPI y aplicación | Perfil de taller con cargos inmutables, NestJS o modular Spring, React y PostgreSQL. No genera cualquier regla de negocio. |
| Passport y continuación por un agente | Fuentes portables, hashes, AGENTS.md y comandos de verificación. Los hashes no prueban aprobación comercial. |
| Cobros y conciliación exactos | Escenarios HTTP, concurrencia y auditoría del contrato de referencia. Cobro registrado no equivale a acreditación bancaria. |
| Evolución verificada | Checkpoint, preflight aislado y adición nullable de campo de cliente con conservación de filas y auditoría. No es una garantía para toda migración. |
| UI y accesibilidad automatizada | Navegación móvil/teclado, contraste, grupos accesibles y validación con nombre estable. No es certificación ni revisión completa con lector de pantalla. |
| Preparación del entorno | app:doctor identifica herramientas faltantes; no instala ni valida toda la red o las dependencias. |

La suite del taller pasó en ambos destinos en
[CI 46641447968](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46641447968),
con fuentes Passport, PostgreSQL, navegador y evolución.
[Quality 46641448046](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46641448046)
también pasó. Son resultados observados de esa revisión, no una ejecución nueva
por publicar este documento. Las pruebas no demuestran compatibilidad con todos
los contratos o entornos.

## Actualización y límites de entrega

Seguir la [guía de evolución](../vnext/WORKSHOP_GUIDE.md), con checkpoint e informe
ligados a la fuente, SQL y archivo exactos. Conservar extensiones y credenciales
fuera de archivos generados. Un output antiguo cuyo sello omita SQL operacional
requiere revisión y reconstrucción/migración; no reescribir el sello para aceptarlo.
La candidata no proporciona una migración universal desde outputs de v1.0.0.

Quedan pendientes:

- Aceptación cotidiana del dueño con tareas reales y datos de prueba.
- Revisión manual de accesibilidad, incluido lector de pantalla.
- Procedimiento revisado para los outputs antiguos con sellos incompletos.
- Selección y publicación de una etiqueta de versión con el alcance aprobado.

Usar el [recorrido de aceptación](../vnext/WORKSHOP_GUIDE.md#recorrido-de-aceptación-de-uso-real)
y la [lista de cierre](../vnext/PRODUCT_COMPLETION.md) de la documentación actual.
Esos documentos pueden haber avanzado respecto del checkout fijado arriba.
Facturación, políticas tributarias, devoluciones externas, liquidaciones y backups
operativos necesitan requisitos y evidencia propios; no están autorizados por
esta ficha. R4 no condiciona esta entrega técnica.
