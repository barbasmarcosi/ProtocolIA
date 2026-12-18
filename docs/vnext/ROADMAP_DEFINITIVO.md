# ProtocolIA — Roadmap definitivo F1–F4

**Decisión de producto: 2026-12-18. Estado: aprobado para ejecución; gates pendientes de evidencia.**
Este documento sustituye la secuencia GEN como mandato operativo. No reinicia hitos históricos ni modifica resultados congelados.

## 1. Objetivo y límite

ProtocolIA debe ser una fábrica personal de aplicaciones transaccionales: requisitos revisados → TypeSpec → IR semántico → OpenAPI y aplicaciones NestJS o Spring modular + React/PostgreSQL → verificación independiente → Passport → evolución segura. La meta es generar aplicaciones útiles mayoritariamente desde contratos, sin adaptar el motor a cada negocio. No es un compilador universal de software ni un clonador de cualquier API. Lo que no sea expresable debe diagnosticarse y, cuando corresponda, resolverse mediante una extensión explícita y controlada, nunca mediante código manual oculto en la salida generada.

**Estrategia:** consolidar mecanismos existentes; separar semántica, transporte y almacenamiento; componer reglas; habilitar puntos de extensión declarados; construir una aplicación propia y cerrar. No hay GEN-10, S34 ni nuevo holdout como puerta de salida.

## 2. Línea de partida (inmutable)

- Main `0469cedb2e4cc59eb3ae337b65fea4892966c70b` (GEN-8): código común `1d97548`, árbol packages `8986b9f`. [Regresión 50316202950](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/50316202950): 107/107 jobs, no certificación universal. Los testigos S31 pasan en ambos targets, no cinco sistemas completos aceptados. Blog S32 post-holdout: 41/85 escenarios comparables por target, 24/54 operaciones estrictas; S061 permite agregar una foto a un álbum ajeno.
- GEN-9/S33 Vikunja, fuente fijada `3ba5192b1bd0607998bdaf9259d795fb14530384`: [resultado congelado](https://github.com/barbasmarcosi/ProtocolIA/blob/0a961a6815887896b5fe7417c365ea9f9553bc84/experiments/s33-vikunja/results/RESULTS.md), [requisitos](https://github.com/barbasmarcosi/ProtocolIA/blob/0a961a6815887896b5fe7417c365ea9f9553bc84/experiments/s33-vikunja/REQUIREMENTS.md), [análisis](https://github.com/barbasmarcosi/ProtocolIA/blob/0a961a6815887896b5fe7417c365ea9f9553bc84/experiments/s33-vikunja/ANALYSIS.md). FAIL: M1 2/145 operaciones estrictas (2/134 locales); 0/106 requisitos completos. El compilador acepta el contrato oficial y ambos generadores lo rechazan; no arrancan los targets, por tanto los escenarios no estuvieron disponibles (no son 135 fallos de runtime). Diagnóstico alternativo: 23/26 checks en ambos targets al modificar perfil/wire y omitir FK; tres fallos de integridad/seguridad, no solución. No alterar fuente, denominadores ni resultado de S33. El oráculo original tiene defectos: no replicar vulnerabilidades.
- Las causas se solapan: transporte rígido, inequivalencia compilación/generación, autorización contextual, relaciones generales, rutas anidadas, consultas, ciclo de cuenta y capacidades específicas. Los conteos por causa no predicen la recuperación. No intentar resolver las 145 operaciones una por una.
- [Recorrido GEN-0…GEN-9](GENERALIZACION_EJECUCION.md), [S21–S32](GENERALIZACION.md), [producto](PRODUCT_COMPLETION.md), [CI](../CI.md), [backlog diferido](BACKLOG.md). Fuentes de evidencia, no colas paralelas de nuevas tareas.

## 3. F1 — Normalización y frontera de capacidades (prioridad inmediata)

**Resultado funcional:** el mismo contrato semántico puede exponerse con formas HTTP distintas sin cambiar identidad, permisos, integridad o dominio; un perfil compilado para generación no falla tardíamente por una capacidad que se podía detectar antes.

- Inspeccionar los perfiles actuales, IR/planner, compilador y adaptadores. Reutilizar piezas GEN; inventariar duplicaciones *solo* cuando se toquen. No reescribir el motor.
- Separar los descriptores de semántica/operaciones, el binding HTTP (método, ruta, parámetros, DTO, status y envoltorios) y el modelo persistente. Transportar proyecciones de respuesta y errores/paginación sin alterar reglas. Declarar alta/ack, login/token y perfil propio como operaciones separadas; el status de alta no impone un perfil de dominio.
- Un único chequeo de capacidades por target, con diagnósticos precisos por operación/relación, antes de emitir. Se permite análisis parcial explícito para informar faltantes, no generar una aplicación pretendidamente completa excluyendo operaciones o rebajando políticas. Un contrato con requisitos obligatorios no soportados falla cerrado.
- Mantener compatibilidad semántica y de generación de contratos válidos existentes y migrar adaptadores incrementalmente.

**Gate:** dos perfiles de transporte distintos sobre un mismo comportamiento; al menos alta (incluido HTTP 200/201 declarado), login, perfil propio, ruta con parámetros y respuesta/paginación configurables, en ambos targets sobre PostgreSQL real. Contratos inválidos e IR adulterado rechazados antes de emitir. Confirmar OpenAPI, HTTP y persistencia; testigo antiguo afectado no regresa. No hace falta implementar todas las variantes de Vikunja.

## 4. F2 — Núcleo composicional transaccional

**Resultado funcional:** expresar el núcleo colaborativo de la sección 6 mediante primitivas generales, sin ramas por nombre de app ni un kind/decorador nuevo para cada combinación.

- Relaciones tipadas: cardinalidades, FK reales, jerarquías padre/hijo y tablas de enlace, unicidad, relaciones inversas, política explícita restrict/cascade, relaciones de pertenencia cruzada y rutas anidadas. Las rutas y proyecciones no sustituyen FK ni guardas. Resolver S061 sobre un mecanismo general.
- Autorización contextual reutilizable: actor confiable, propietario, pertenencia a grupo, permisos por recurso/acción/campo, composición AND/OR y acceso obtenido por relaciones; autorización en lectura/escritura, relaciones, resultados y totales. Denegar por defecto; revocación efectiva en siguiente petición; evitar escalamiento, filtración y asignaciones fuera de alcance. UI refleja política, servidor la impone.
- Consultas tipadas componibles: búsqueda, filtros AND/OR con operadores escalares, predicados sobre relaciones, orden y página estable, proyecciones/colecciones anidadas acotadas. Validar campos, parámetros, límites y destinatarios; no SQL del usuario. No exigir gramática textual completa de Vikunja.
- Comandos atómicos con guardas, validaciones y efectos sobre entidades/colecciones, derivación, auditoría cuando corresponda, concurrencia y rollback; autorización e invariantes en la misma transacción que la modificación. Reutilizar primitives existentes y normalizar sus combinaciones; no duplicar runtime.
- Migrar por cortes verticales: primero relación+permisos (incluido S061), luego lectura/consulta, luego comandos/relaciones inversas y mutación múltiple; mantener ambos targets y contratos previos.

**Gate:** conjunto nativo del núcleo HTTP/PG de sección 6, ambos targets; al menos un segundo testigo existente de dominio diferente por mecanismo nuevo. Usuarios diferentes y grupo, permiso revocado, cruce de padre, FK inválida, ciclo de jerarquía, autorización de cada fila en lote, carrera de escrituras, rollback tardío sin efectos parciales, reinicio y comparación de estado persistente. Sin extensiones para el núcleo. No basta un test unitario del compilador.

## 5. F3 — Extensibilidad controlada (mínima, no otra plataforma)

**Resultado funcional:** incorporar un algoritmo o integración que el lenguaje no cubre, sin bifurcar el motor ni perder regeneración y control.

- Definir una interfaz pequeña y versionada de extensión declarada en contrato/manifest: entradas, salidas, punto de ejecución, permisos, efectos/ámbito transaccional, manejo de errores y compatibilidad. No código arbitrario, SQL libre ni scripts ejecutados desde el contrato. El propietario provee y revisa la implementación confiable separada del árbol generado; ningún plugin se instala ni ejecuta automáticamente por descubrir una declaración.
- Comprobar compatibilidad y presencia de implementación por target antes del release; extensiones pueden ser portables o tener adaptadores explícitos. Las capaces de I/O externo se aíslan del commit de DB, con fallo/reintento explícitos; no efectos externos irrevocables dentro de transacciones suponiendo rollback.
- Mantener auth server-side, validación, invariantes, Passport, hashes, pruebas independientes y propiedad de archivos. No permitir que el hook evada guardas ni escriba directamente fuera de la API/efectos autorizados. Documentar el límite real de confianza (código de extensión confiable, no sandbox garantizado sin evidencia).
- Probar un único caso útil: cálculo puro tipado que el kernel no ofrece, o integración simulada si ya es más sencilla y útil. No agregar marketplace, lenguaje de scripting, orquestador ni proveedores pagos.

**Gate:** ejecución de una extensión declarada en ambos targets (según sus implementaciones registradas), rechazo de entrada/permiso/extensión faltante o incompatible, error sin comprometer estado, regeneración preserva código propio, cambio de contrato incompatible bloqueado, Passport distingue artefactos generados de extensiones. Reportar nativo vs extendido; una extensión no cuenta como generación nativa. No delegar reglas centrales de F2 a hooks.

## 6. F4 — Consolidación, aplicación real y cierre

### A. Recuperación acotada S33-R (conjunto obligatorio fijado aquí)

Se valida una aplicación colaborativa **derivada** de los requisitos fijados en S33, no equivalencia de las 145 operaciones ni nuevo holdout. Reusar contratos/oráculos/testigos congelados cuando sean aplicables, crear aceptación separada para las siguientes semánticas y documentar divergencias de wire/campos. No editar ni recalificar S33. Las referencias son al [catálogo original](https://github.com/barbasmarcosi/ProtocolIA/blob/0a961a6815887896b5fe7417c365ea9f9553bc84/experiments/s33-vikunja/REQUIREMENTS.md); cuando se indica subconjunto, no se declara el ID original completamente satisfecho.

| ID nuevo | Comportamiento obligatorio | Origen |
|---|---|---|
| R01 | Alta con usuario/email únicos, login, token, perfil propio básico, ausencia de secretos y rechazo anónimo. | A01–A05 (perfil básico sin settings) |
| R02 | Equipos: crear, miembro/admin, alta/baja y cambio de rol; no eliminar último miembro sin resolver propiedad; revocación inmediata. | A15–A18 |
| R03 | Compartir proyecto a usuario/equipo con read/write/admin; solo admin/owner gestiona; leer no habilita modificar; no acceso cruzado. | A19–A23 |
| R04 | Crear/leer/renombrar/borrar proyecto, jerarquía opcional, impedir ciclo y cruce de permisos, archivar/desarchivar, impedir modificar archivados; lista de accesibles con permiso efectivo. Eliminación explícita consistente sin huérfanos. | B01, B03–B08 (renombre/estado y jerarquía; no exigir diseño de color/posición) |
| R05 | Tareas ligadas a proyecto real, CRUD (título/descripcion, done, prioridad, fechas), done_at derivado, movimiento autorizado entre proyectos; no dejar FK inválida ni aceptar proyecto ajeno. | C01–C06, C21 (sin índices/identificadores especiales ni repeat settings) |
| R06 | Asignación de usuarios con acceso al proyecto, reemplazo de conjunto atómico; comentarios con lectura/escritura por alcance y edición/borrado exclusivo del autor. | C07, C10 |
| R07 | Relación dirigida entre tareas con inversa declarada, unicidad, rechazo de self/missing/ilegible e inconsistencia; remover o borrar tarea limpia el enlace e inverso. Dos pares configurables más simétrica bastan. | D01–D06 (subconjunto de kinds) |
| R08 | Listado accesible con búsqueda, filtros escalares/relacionales AND/OR, orden, paginación estable y totales sin fuga; entrada inválida rechazada. | E01–E06, E08–E09, E11 (gramática tipada propia, no parser literal de Vikunja ni vistas específicas) |
| R09 | Lote de tareas autorizado por fila y atómico; probar fila denegada, error tardío y carrera; cero cambio parcial. | C11 |
| R10 | Navegador generado: alta/login/logout, proyecto, tarea y done, listado y búsqueda, compartir con equipo, comentario; controles read-only ausentes y API igualmente protegida. | G01–G04, G06–G09 (sin label, filtros guardados, kanban ni estética original) |
| R11 | Regeneración y arranque en ambos targets, estado durable en reinicio, API declarada coherente, sin editar código generado; repetir las negativas de integridad/seguridad de R01–R09. | transversal |

Los R01–R11 deben aprobar todos en ambos targets para declarar esta recuperación cerrada; no sumar porcentajes parciales al S33. Casos independientes fijados antes de implementar cada corte, no redefinir expectativa para pasar. Fuera de alcance: full Vikunja, TOTP, CalDAV, mail, OAuth, binarios, kanban, temporizadores, notificaciones, webhooks, import/export, copias completas, date math, paridad wire exhaustiva y campos no listados. Estos no son blockers de release salvo que un requisito de GastroApp firmado los haga imprescindibles y el propietario apruebe cambio de alcance.

### B. GastroApp como aplicación real

Usar los contratos existentes de GastroApp extraídos previamente del proyecto (requerimientos, mapping y acceptance); solicitar al propietario la fuente si no está disponible. No reconstruir ni cambiar el significado del producto para simplificar la prueba. Acordar al inicio un alcance operativo cerrado basado en esas fuentes, con recetas/ingredientes y costos, ventas, stock/movimientos y reportes; incluir roles y aislamiento según las fuentes, cálculos exactos donde corresponda, negativos, idempotencia y concurrencia si el negocio lo requiere. No inventar fórmulas ni reglas de stock ambiguas. Usar datos de prueba y generar el producto con ambos targets durante validación; seleccionar un target para la entrega de uso diario. Lo que exija extensión debe declararse explícitamente y mantenerse separado. No es holdout ni reemplaza al sistema en uso sin autorización.

Entregar una app navegable instalable, con persistencia real, recorridos funcionales desde UI, README/operación local, Passport y trazabilidad requisito→contrato→resultado; demostrar evolución de contrato sobre datos existentes, preflight y recuperación aislada de fallo sin pérdida. Revisar ergonomía, teclado y móvil; distinguir revisión humana pendiente. El propietario valida los flujos de uso real; la automatización no reemplaza esa decisión. Si faltan contratos o una decisión, avanzar con A y otros trabajos independientes y reportar el bloqueo concreto; no inventar aceptación.

### C. Release y decisión de fin

- Una regresión común consolidada de los cinco testigos S31, Blog, taller, negativos y evolución afectados; mantener denominadores, skips, fuentes y alcance. No exigir que Blog coincida con 85/85 ni declarar S31 5/5. S061 debe quedar corregido. Regresión completa existente una sola vez sobre el candidato final (más reintentos de infraestructura necesarios). Si cambia código después, repetir gates afectados y la cobertura necesaria sobre el candidato, no reutilizar evidencia de SHA incompatible.
- Documentar capacidades y combinaciones verificadas de cada target, límites, casos nativos/extendidos, toolchain, comandos reproducibles, resultados por SHA, seguridad y compatibilidad. Revisar dependencias de app generada y toolchain, documentar riesgos; no declarar aptitud de producción sin evidencia ni ocultar vulnerabilidad crítica aplicable.
- Release candidato consolidado de fábrica personal, apto para uso en alcance declarado; tag nuevo y uso productivo requieren aprobación del propietario. Preservar v1.0.0. No usar datos reales ni tocar producción en las pruebas.
- **Fin definitivo:** F1–F3 y R01–R11 PASS con ejecución real en ambos targets, GastroApp aceptada por el propietario con flujos operativos verificados, cero defectos conocidos críticos de autorización/integridad en el alcance, regeneración y evolución verificadas, regresión consolidada sin regresiones, release con evidencia y límites. Antes de aceptación humana, informar RC técnico / OWNER_ACCEPTANCE_PENDING, no proclamar cierre total. En adelante solo mantenimiento y requisitos concretos de aplicaciones; no búsqueda abierta de universalidad. Si un gate técnicamente no puede completarse, presentar evidencia y una decisión de alcance al propietario en lugar de iniciar otra fase de investigación.

## 7. Disciplina de ejecución

- F1→F2→F3→F4; preparar fuentes y alcance de GastroApp en paralelo cuando no bloquee lo anterior. Implementar y integrar cortes verticales pequeños y verificables, ramas revisadas, sin force-push; leer main y PRs activos antes de modificar. No repetir etapas ya implementadas: comprobar con pruebas pertinentes. No mergear trabajo ajeno sin revisar.
- Reusar dependencias, mecanismos, suites y CI existentes. Primero pruebas enfocadas locales (Docker/PG y ambos targets cuando toque runtime), después selector CI sobre diff completo, gates de integración adecuados al impacto y full consolidado final. Respetar CI_SCOPE_REVIEW_REQUIRED y docs/CI.md; no nuevos workflows ni pruebas de crédito/finanzas ajenas; no saltar cobertura realmente afectada. Sin APIs pagas ni nuevos cargos. No desactivar checks para acelerar.
- Un solo registro de progreso por fase: tarea/gate PASS/FAIL/BLOCKED/NOT_RUN, SHA, comando, evidencia, limitación y siguiente acción. No reportes ornamentales, rediseños de carpetas, benchmarks de vanity, campañas de pruebas repetitivas ni replanificación continua.
- No hardcode de nombres, rutas, fixtures o reglas de Vikunja/GastroApp en el motor; no modificar resultados congelados, denominadores o código generado para aprobar; no fallback silencioso ni autorización degradada. Contratos inválidos y no soportados fallan temprano.
- El backlog histórico queda diferido, no es un mandato de terminar cada entrada. R1–R4, Qwen, modelos y agentes autónomos son investigación no bloqueante. Distribución orientativa (no estimación de días): 55% núcleo, 25% app real, 10% extensibilidad, 10% consolidación.

## 8. Estado de ejecución

| Fase | Estado | Evidencia de cierre |
|---|---|---|
| F1 | PASS | PR #438 → main `ecdabb0`. Un comportamiento, dos perfiles de transporte (`binding-canonical`/`binding-declared`: alta POST 201 vs PUT 200, sign-up 201 vs 200, edición PATCH vs POST, limit/offset vs page/size, parámetro de ruta renombrado), login y perfil propio como operaciones separadas; HTTP, PostgreSQL y OpenAPI 3.1 en NestJS y Spring modular (CI integration run 50356613255, paso `declared-binding` y testigos GEN-7 en ambos targets). Chequeo de capacidad por target antes de emitir; contratos inválidos e IR adulterado rechazados (`tests/vnext/f1-binding.test.mjs`). `check:vnext` 819/819; IR de los 156 ejemplos existentes sin cambios. |
| F2 | EN CURSO | Corte 1 (relación + permisos, mecanismo de S061): `@reference(entidad, onDelete, "write")`, nombrar una fila exige poder escribirla; testigo `board-cards` en ambos targets (PR #439 → main `4abcd9e`). Corte 2 (autorización contextual por registro): `@accessGrant(recurso, principal, nivel)` con niveles read < write < admin a cuentas y a grupos, `@accessVia(campo)` para filas alcanzadas por relación, nivel exigido por la referencia (`read`/`write`/`admin`) y `cascade` entre filas compartidas; una función SQL de nivel por tipo de registro usada por ambos runtimes en lecturas (fila invisible = 404, fuera de listas y totales) y en escrituras tras el bloqueo; testigo `shared-gardens` en ambos targets (grupos, revocación en la siguiente petición, override de moderador, cascada, dos carreras de escritura, reinicio) (PR #440 → main `100f6f8`). Corte 3 (jerarquías): un registro compartido con `@accessVia` sobre su propia referencia opcional forma un árbol; el nivel se hereda hacia abajo (máximo sobre los ancestros), mover exige el nivel declarado sobre el nuevo padre, los movimientos se serializan por tipo y se rechazan ciclos (`cycle`) y profundidad > 32 (`depth`); testigo `shared-folders` en ambos targets (herencia, ciclos, carrera de movimientos opuestos, límite de profundidad, grupos, override, revocación, cascada del subárbol, reinicio), segundo testigo de acceso compartido en otro dominio. Pendiente: consultas componibles, relaciones inversas/enlace y lotes atómicos. |
| F3 | PENDIENTE | — |
| F4 | PENDIENTE | — |

Actualizar solo tras observar la evidencia pertinente. La fecha y el presente documento no constituyen entregas implementadas.
