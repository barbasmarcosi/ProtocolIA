# ProtocolIA · Roadmap de generalización — registro S21–S32

> **Continuación vigente (17/12/2026): [GEN-0…GEN-9](GENERALIZACION_EJECUCION.md).** Este documento conserva las propuestas, candidatos y resultados de la etapa anterior; sus puntos de continuación fechados son históricos. I–K cerraron en el alcance del taller; no se reinician TPC-C Payment/New-Order/Delivery ni S31/S32 congelados. El siguiente gate es verificar la recuperación S32 y generalizar sus mecanismos.

**Corte del 14 de diciembre de 2026 · [main 6b256bb](https://github.com/barbasmarcosi/ProtocolIA/commit/6b256bbfa57fc9ccf22f875a6194a3403996e7c6) · 3 de 5 sistemas con aceptación funcional individual (RealWorld con adaptación de origen SPA documentada) · S31 pendiente.** Actualización del 15 de diciembre: el SHA común de S31 quedó fijado en `3981f26` ([S31](../../experiments/five-system-holdout/S31.md)). Todos los testigos automatizados pasaron en NestJS y Spring sobre ese mismo árbol de motor ([Integration 49528036632](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49528036632)). S31 no es 5/5: quedan la revisión manual de Wolf, la UI y demás pendientes de iTrust2, la escala de TPC-C y los casos omitidos por RealWorld.

**Continuación histórica al corte del 14/12:** TPC-C: cerrar Payment, después New-Order y Delivery. El tablero y el punto de continuación distinguen código integrado, evidencia funcional de ramas y trabajo todavía sin ejecutar. Las descripciones históricas de S21–S29 conservan su alcance original.

**S21 verificado localmente — colección protegida por clave.** Lectura de una raíz con su colección hija ordenada y acotada, bajo el permiso de la raíz y el derivado del hijo, en una sola sentencia de PostgreSQL. Ver [S21](../../experiments/five-system-holdout/S21.md). **S22 verificado localmente — selección relacional.** Elige una fila por criterios, orden y posición (primera, última, mediana inferior o única) en una sola instantánea y se compone con S21; ver [S22](../../experiments/five-system-holdout/S22.md).

Este documento organiza el trabajo posterior a S20. Los números S21–S32 son una propuesta de ejecución. Ninguno implica una funcionalidad entregada, una fecha comprometida ni una estimación de esfuerzo. Conserva las condiciones del [roadmap semántico](../../research/semantic-core/ROADMAP.md), los [criterios de producto](PRODUCT_COMPLETION.md) y las [fuentes fijadas](../../experiments/five-system-holdout/sources.json).

## 1. Qué queremos demostrar

Que un equipo pueda describir un sistema transaccional con contratos revisados, generar aplicaciones equivalentes para NestJS y Spring modular con React y PostgreSQL, verificar sus requisitos y evolucionarlas sin reescribir el motor para cada cliente.

La pregunta central es cuánto trabajo específico exige el próximo dominio. Los cinco sistemas conocidos sirven para desarrollar y comparar capacidades. Reservar un sexto para una evaluación sin exposición previa. El ejemplo de compras de S18 fue diseñado para comprobar transferencia y queda fuera de ambos recuentos.

### Reglas de decisión

1. Fijar fuente, interpretación, entradas, salidas esperadas y casos negativos antes de implementar. Registrar las ambigüedades sin resolverlas en silencio.
2. Intentar primero una traducción con el motor congelado. Distinguir ausencia de contrato, rechazo del compilador, rechazo del adaptador, fallo de ejecución, incumplimiento funcional y bloqueo de infraestructura.
3. Si falta una capacidad, buscar el mecanismo existente más cercano. Comparar con un segundo dominio y describir dónde divergen. Una regla exclusiva del negocio pertenece al contrato.
4. Solo ampliar el lenguaje cuando la composición actual resulte insuficiente. No introducir nombres de aplicaciones, entidades de demostración o rutas de benchmarks en el motor. Prohibir SQL y código arbitrario en el contrato.
5. Conservar fuentes, expectativas, denominadores y resultados anteriores. Una variante o una reducción diagnóstica puede aportar evidencia parcial. Nunca sustituye al candidato original.
6. Ante una incompatibilidad explícita con la fuente, registrar el desvío y mantener el criterio abierto. No rebajar permisos, omitir errores, limitar datos ni cambiar el protocolo para conseguir un resultado favorable.

## 2. Estado comprobado

| Área | Evidencia alcanzada | Límite actual |
|---|---|---|
| Núcleo | [IR independiente](../../research/semantic-core/IR_OWNERSHIP.md), [predicados](../../research/semantic-core/BOOLEAN_PREDICATES.md), comandos y efectos acotados | Cada composición requiere una prueba de compatibilidad |
| Integridad | [Referencias compuestas](../../research/semantic-core/COMPOUND_REFERENCE.md), [derivación](../../research/semantic-core/DERIVED_REFERENCE.md), [intervalos](../../research/semantic-core/SHARED_INTERVAL.md), [cardinalidad](../../research/semantic-core/CARDINALITY.md) | Faltan combinaciones sobre grafos completos |
| Lecturas | [S13](../../experiments/five-system-holdout/S13.md) cubre proyecciones públicas, colecciones, orden y contexto | El formato íntegro de RealWorld sigue pendiente |
| Edición | [S14](../../experiments/five-system-holdout/S14.md), [S15](../../experiments/five-system-holdout/S15.md), [S16](../../experiments/five-system-holdout/S16.md) y [S17](../../experiments/five-system-holdout/S17.md) cubren selectores, lotes, recuperación y reemplazo | Releer antes de guardar deja una carrera antes del PUT |
| Autorización | [S18](../../experiments/five-system-holdout/S18.md) comprueba dueño, revisor asignado, separación de actores, auditoría y reversión en turnos y compras | Una entidad, asignación inmutable, sin directorio ni delegación. La autoasignación puede impedir la resolución |
| Diagnóstico | [S19](../../experiments/five-system-holdout/S19.md) separa errores y conserva el original | Aislamiento para ejemplos de un archivo. No demuestra aceptación |
| Consulta protegida | [S20](../../experiments/five-system-holdout/S20.md) exige lectura del destino de la relación y calcula página y total en una sentencia | Filas planas. Pedidos HTTP sucesivos pueden ver estados distintos |
| Colección protegida | [S21](../../experiments/five-system-holdout/S21.md) lee raíz e hijos ordenados en una sentencia, deriva el permiso del hijo de sus lecturas reales y se compone con el resto del contrato | Un nivel, campos escalares obligatorios, sin políticas de dueño, tenant ni campo |
| Selección | [S22](../../experiments/five-system-holdout/S22.md) elige una fila por igualdad de criterios, orden con desempate y posición, cuenta candidatos en la misma sentencia y responde 404/409 sin filtrar datos | Criterios de igualdad sobre la raíz; sin selección anidada (TPC-C 2.6 por apellido sigue abierto) |
| Proyección y agregados | [S23](../../experiments/five-system-holdout/S23.md) lee campos a través de una referencia del hijo y agrega count, countDistinct y suma exacta por relación sin multiplicar filas, en la misma sentencia | Una colección por proyección, un salto por ruta, sin sumas decimales ni ventanas de "últimos N" |
| Revisiones de documento | [S24](../../experiments/five-system-holdout/S24.md) guarda la revisión en PostgreSQL; toda escritura de la raíz o de sus hijos exige `If-Match` y la incrementa por trigger | La interfaz envía la revisión que el usuario vio y recarga ante 412 ([S24b](../../experiments/five-system-holdout/S24b.md)); sin editor centrado en el documento |
| Selección compuesta | [S22b](../../experiments/five-system-holdout/S22b.md) agrega criterios por cuerpo de POST y a través de referencias, filas anidadas con colecciones y agregados, fechas y decimales exactos | TPC-C 2.6 espera S27 por la forma del protocolo |
| Reinicio de documento | [S25](../../experiments/five-system-holdout/S25.md) borra todos los hijos de alcances declarados y asigna constantes a la raíz en una función atómica, con los permisos de las bajas reales; compone con S24; vincula `reset` de WolfScheduler | Sin selección de conjuntos ni actualizaciones masivas (entrega de TPC-C, seguir/favoritos de RealWorld) |
| Relaciones del sujeto | [S25b](../../experiments/five-system-holdout/S25.md#s25b--subject-relations-follow-favorite-subscribe) agrega `relate`/`unrelate`: alta o baja idempotente de la fila intermedia del usuario hacia la fila de la ruta, respondiendo con su GET declarado | Una referencia por relación; sin contadores en la respuesta salvo que el GET los proyecte |
| Vistas protegidas | [S23b](../../experiments/five-system-holdout/S23b.md) agrega operaciones `view` junto al GET de la entidad, varias colecciones, alcances sin máximo con `"all"` explícito y `sumDistinct`; vincula `finalSchedule` de WolfScheduler en un candidato | Supuesto documentado de menos de 2^31 filas por alcance; sin paginación de colecciones; sin interfaz |
| Identidad | [S26](../../experiments/five-system-holdout/S26.md) agrega cuentas locales (registro, inicio de sesión, usuario actual, token propio con esquema `Token` o `Bearer`, contraseña solo como hash PBKDF2 fuera de la entidad, revocación al borrar la cuenta), envoltorios `{user:{...}}` y dueños con lectura compartida (solo el autor edita o borra) | Sin roles por cuenta, cambio de contraseña, relaciones entre sujetos (seguir, favoritos) ni visibilidad opcional según la sesión |
| Forma del protocolo | [S27](../../experiments/five-system-holdout/S27.md) agrega alternativas de criterios en una misma ruta (elegidas por los parámetros presentes), respuestas con raíz en una lectura anidada (404 si falta) y modelos externos (opcionales omitidos, límites del propio campo, clave del padre). Vincula Order-Status de TPC-C (2.6) con su ruta y modelos fijados; contraste en una mesa de ayuda | Una raíz anidada por respuesta; alternativas solo por presencia; New-Order, Payment, Delivery y Stock-Level siguen sin vincular |
| Archivos de texto | [S27b](../../experiments/five-system-holdout/S27.md#s27b--delimited-text-records-wolfscheduler-uc1-and-uc10) importa líneas delimitadas como altas ordinarias (inválidas salteadas y contadas, horas HHMM, cola opcional condicionada) y exporta secciones hijas en texto; vincula UC1 y UC10 de WolfScheduler | Sin comillas ni separadores alternativos; diálogos de archivo en la interfaz pendientes |
| Procesos diferidos | [S28](../../experiments/five-system-holdout/S28.md) agrega trabajos persistidos (`@deferred`) procesados por una función de PostgreSQL con SKIP LOCKED: efecto y cierre en la misma subtransacción, reintentos con espera exponencial, recuperación tras reinicio, estado y resultado observables | Solo efectos de reinicio; sin notificaciones externas, programación por hora ni cancelación |
| Errores externos | [S27c](../../experiments/five-system-holdout/S27c.md) publica desde el contrato el cuerpo exacto de una negativa (mapa de listas de texto bajo un envoltorio declarado, con su estado; 422 en el candidato Conduit) y solo para las operaciones que lo declaran; el resto conserva el cuerpo del motor | Solo negativas de validación; los conflictos de clave y las ausencias conservan el cuerpo interno |
| Interfaz por tarea | [S29](../../experiments/five-system-holdout/S29.md) declara el menú principal con `@uiTask`: inicio por rol, cada tarea abre su pantalla o un ejecutor genérico (vistas, reinicios, selecciones), revisión antes de escribir, conflictos y retorno al menú con el resultado. Probado en navegador con CoffeeMaker (UC1–UC7) y WolfScheduler en ambos destinos | Menú plano: sin grupos, filtros por defecto, tareas encadenadas ni vistas de calendario; resultados genéricos (campos y tablas) |
| Interfaz de cuenta | [S29b](../../experiments/five-system-holdout/S29b.md) publica desde @account la pantalla de ingreso y alta de cuenta (campos, envoltorios, esquema y token declarados) y extiende el ejecutor generico a importar/exportar texto delimitado y alternar relaciones, con revision previa. Probado en navegador con AccountNotes y WolfFiles en ambos destinos | Sin recuperacion de contrasena, verificacion de correo, administracion de cuentas ni dialogo nativo de archivos |

Última comprobación local de S20 — 510 pruebas aprobadas, control independiente de TypeSpec/IR/OpenAPI y 12 entradas sin cambios de resultado frente a S19. [Calidad](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49056139620), [integración](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49056139589) e [investigación](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49056139530) aprobadas. Integración emparejó eventos con Nest y líneas de pedido con Spring. Ambos casos se probaron localmente con Nest. La prueba móvil local usó Chromium con Nest.

### Cierre de etapa (16 de diciembre de 2026)

Esta etapa cerró con la [versión consolidada](../releases/consolidated-2026-12-16.md):
evolución verificada (fase I), recorrido del dueño en el taller (fase J,
[PRODUCT_JOURNEY.md](PRODUCT_JOURNEY.md)) y consolidación (fase K).

**La generalización a sistemas desconocidos no está resuelta.** S31 no llegó a 5/5
([S31.md](../../experiments/five-system-holdout/S31.md)). S32, el sexto sistema,
quedó PARTIAL en su primera corrida congelada y en la segunda, con 0 de 85
escenarios comparables coincidentes
([S32-RUN1.md](../../experiments/five-system-holdout/S32-RUN1.md),
[S32-RUN2.md](../../experiments/five-system-holdout/S32-RUN2.md)). Ambos resultados
quedan como evidencia y son el trabajo prioritario de la etapa siguiente. Toda
mejora posterior se informa como evolución posterior a la prueba holdout, nunca
como resultado holdout. Lo demás que quedó fuera está en [BACKLOG.md](BACKLOG.md).

### Punto de continuación (14 de diciembre de 2026)

| Referencia | Estado y evidencia |
|---|---|
| Main `7f81cecd` / PR #339 | Integrado. [Integration 49211816870](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49211816870): CoffeeMaker 30/30 (UC4 reforzado) y WolfScheduler 28/28 en los dos destinos, más integridad atómica. 5 jobs ejecutados, 24 omitidos. Wolf: 18 API y 10 navegador; pruebas de archivos con errores controlados y E/S real FileReader/OPFS/descarga, no interacción nativa del SO. |
| Main `55a18421` / PR #340 | Integrado. [Integration 49212838107](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49212838107): AccountNotes, candidato RealWorld de registro/login/cuenta propia y errores externos aprobados en ambos destinos. 4 jobs ejecutados, 25 omitidos. |
| PR [#341](https://github.com/barbasmarcosi/ProtocolIA/pull/341), `beab8ad5` | Abierto al corte. Identidad UUID generada e inmutable y actualización atómica de perfil/credencial. [Integration 49214934688](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49214934688) y [Quality 49214934700](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49214934700) aprobadas; Research todavía en ejecución al comprobar. Conserva las sesiones hasta su expiración tras cambiar la contraseña; migración de identidades antiguas y revocación explícita pendientes. |
| Rama [feat/contextual-account-relationships](https://github.com/barbasmarcosi/ProtocolIA/tree/feat/contextual-account-relationships), `de3612ca` | Implementación sin PR ni comprobación de ejecución al corte. Proyección pública por alias único, seguimiento direccional idempotente, contexto autenticado local, sin exponer clave interna ni login privado. No está en main. |

**Actualización posterior al corte:** #341 integrado en `9204b50`; #342 integrado en `ec6c84a` después de Integration 49215936608 (ambos destinos; 25/29 omitidos), Quality 49215936532 y Research 49215936539. S26a/S26b integrados, 7/19 rutas del candidato, todavía sin aceptación Hurl/Playwright original. S26c activo. Esta rama implementa una composición acotada de perfiles de cuenta en lecturas públicas mediante `@readRelated`, reutilizando la publicación y pertenencia verificadas, con la identidad local diferenciada del JWT externo. Incluye el contrato diagnóstico independiente `examples/vnext/local-account-related-read` y el probe HTTP extendido, sin sumar rutas al protocolo fijado. Pendiente de compilación y pruebas reales; no se contabilizan rutas nuevas todavía. El candidato incluye ahora `@ownerIdentity("writes")` combinado con una FK restrictiva a una cuenta de identidad generada. El compilador, planificador y Passport comprueban el perfil acotado; ambos runtimes rechazan identidades externas para escrituras, reutilizan la inyección de dueño y autorización existente. El diagnóstico declara creación, edición y borrado propios, rechaza autor impuesto por el cliente y comprueba el UUID persistido y el perfil público. El planificador aislado pasó el caso de autoría y cinco negativas (identidad no generada, cascada, permiso ajeno, proyección ausente y fuga del FK); diez casos aislados de los módulos de lectura y cuenta también pasaron mediante ejecución JavaScript de las fuentes del commit `2249343`. No equivale a npm check:vnext ni a PostgreSQL real. Se agregó el diagnóstico al job Integration existente y un perfil de selección exacto para AccountNotes + local-account-related-read; el modo full y el control Research de lecturas públicas quedan intactos. Pendiente de ejecución real; la respuesta de mutación del diagnóstico todavía publica el registro al propio dueño y no sustituye la respuesta externa RealWorld. La creación, alias/slug, etiquetas, edición/borrado y respuestas de mutaciones siguen pendientes.

**Orden de ejecución desde este punto (no reiniciar hitos por cambio de sesión):**

| Prioridad | Trabajo | Criterio de salida |
|---|---|---|
| 1 · S26a | Completado: #341 integrado; conservar Passport portable, clasificación semántica y los contratos de cuenta previos | Checks existentes aprobados; integrar sin volver a disparar una regresión completa |
| 2 · S26b | Completado: #342 integrado; conservar proyecciones y relaciones de cuentas | Perfil anónimo/autenticado, seguir/dejar de seguir, idempotencia, cambio de alias sin pérdida de relación, actor incorrecto rechazado, integridad PostgreSQL; ambos destinos |
| 3 · S26c–S27 | Artículos: identidad estable vs slug público, generación y cambios de slug, autor derivado de sesión, creación/edición/borrado, fechas, etiquetas, proyección anidada y permisos por autor | No se admiten autores impuestos por cliente; respuestas y errores exactos, efectos atómicos y ausencia de datos privados |
| 4 · S26d–S27 | Comentarios (identificador y ruta compuesta), favoritos, contador y estado contextual; listado y filtros por autor, etiqueta y favoritos; feed de seguidos, paginación y total; catálogo de etiquetas | Completar las 19 rutas originales sin inventar endpoints, mantener autorización, orden, instantáneas y cardinalidades; usar relaciones existentes si componen |
| 5 · S29 | Ejecutar la aceptación original RealWorld, incluidas Hurl y Playwright fijadas; generar la interfaz necesaria | Registrar denominador, resultado y desvíos por requisito y destino; no sustituir pruebas externas por probes internos |
| 6 · S22–S28 | TPC-C: Order-Status ya vinculado en candidato S27; completar New-Order, Payment, Delivery, Stock-Level, selección de conjuntos y efectos transaccionales | Requisitos originales, nueve categorías de tablas, atomicidad y concurrencia; carga y terminales separados de evidencia funcional |
| 7 · S26–S29 | iTrust2: identidad/roles y privacidad, pacientes/profesionales, turnos y demás UC1–14 | Matriz de actores, casos originales, NFR1–5 y C1–8 separados; datos sintéticos y conflictos de plataforma explícitos |
| 8 · S30 | Evolución, generación determinista, compatibilidad, Passport, migración con datos y recuperación | Evidencia independiente de cambios de contrato, conservación de datos y rollback; regresión de release |
| 9 · S31 | Congelar SHA común, regenerar los cinco sistemas sin ajustes manuales y ejecutar las aceptaciones originales | Solo declarar 5/5 si todos los requisitos obligatorios aplicables pasan; incluir revisión manual de diálogos nativos de Wolf |
| 10 · S32 | Sexto sistema independiente, no conocido de antemano | Primer intento congelado, medir cambios de motor y cobertura sin adaptación; separar mejoras posteriores |

**Disciplina de ejecución:** usar Quality y validaciones afectadas de Integration en ambos destinos. No agregar workflows ni lanzar crédito por cada incremento. Mantener regresión completa semanal/de release y cobertura específica de seguridad o finanzas cuando se modifiquen esas capacidades. Registrar fallos de infraestructura sin contarlos como éxito. No reducir la cobertura contractual para acelerar CI.

Reproducción por hito: los comandos están en cada `S2x.md`; cada probador construye apps nuevas con `npm run app:build -- <ejemplo> --target <destino> --out <dir> --passport` y corre `node scripts/vnext/probe-*.mjs <dir> <destino>`. En WSL, `/tmp` es un tmpfs chico: usar otro directorio para las salidas. Los jobs de seguridad del CI corren `tests/research/*.test.mjs`, que `check:vnext` no incluye; correrlos localmente. Reservar `ci:full` o el despacho `full: true` para la regresión completa de release o casos excepcionales según la política de CI; no usarlo como gate rutinario de cada incremento.

## 3. Tablero de los cinco sistemas

| Sistema | Contrato de referencia | Qué falta para aprobar |
|---|---|---|
| CoffeeMaker | 14 operaciones vinculadas. [30 grupos](../../experiments/five-system-holdout/coffee-acceptance.json), 23 API y 7 navegador | **30/30 automatizados en ambos destinos**, UC4 reforzado, integrado #339 ([evidencia conjunta](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49211816870)); repetir en SHA común S31 |
| WolfScheduler | [28 grupos](../../experiments/five-system-holdout/wolf-acceptance.json), 18 API y 10 navegador | **28/28 automatizados en ambos destinos**, integrado #339 ([evidencia conjunta](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49211816870)); revisión nativa de archivos y S31 pendientes |
| RealWorld | 19 rutas originales; API Hurl 13/13 (157 solicitudes por destino), integrada #355. Frontend candidato #356 | En S31 (`3981f26`): Hurl 13/13, fullstack original 75 PASS, 0 FAIL, 65 SKIP y SPA local adaptada 140/140 con 0 SKIP en ambos destinos. Los 65 casos omitidos por la suite original no cuentan como aprobados |
| iTrust2 | Contrato compuesto `examples/vnext/itrust-composed` con identidad gestionada de siete roles y UC1–UC14 del lado servidor, con sondas HTTP/PostgreSQL nativas en ambos destinos ([tabla por caso de uso](../../experiments/five-system-holdout/ITRUST-COMPOSITION.md)) | Páginas de UI (Fase J, NOT_RUN), UC12 E2, envío real de correo (NOT_RUN, solo outbox), escenarios Cucumber originales no ejecutados, NFR1–5 y C1–8 separados. Sin afirmación clínica ni HIPAA |
| TPC-C | Cinco transacciones lógicas acotadas verificadas en ambos destinos: Order-Status y Stock-Level, Payment (#359), New-Order (#361) y Delivery diferido (#362). Condiciones de consistencia, mazo acotado y población de un almacén (#388); terminales emuladas y durabilidad con caída de base y de app sin pérdidas (#389) ([testigo](../../experiments/five-system-holdout/TPC-C-MIXED-WITNESS.md)) | Campos del modelo no cargados, varios almacenes escalados, intervalo de medición sin compresión de tiempo, pruebas de durabilidad de la cláusula 3.5 y demás cláusulas aplicables. Sin tpmC ni certificación |

El registro histórico de 24 operaciones sin vincular se conserva abajo como línea de base, no como contador vigente. RealWorld tiene aceptación individual HTTP y SPA con adaptación de origen documentada en #357. TPC-C tiene 5/5 transacciones lógicas acotadas, sin carga conjunta, terminales, restricciones físicas ni auditoría. iTrust2 cubre UC1–UC14 del lado servidor con desviaciones registradas, sin UI ni pruebas originales. No sumar estos números como porcentaje de aceptación.

## 4. S21 · Primera entrega ejecutable

**Objetivo acotado.** Leer por clave una raíz y una colección hija ordenada. Mantener permisos sobre ambas entidades y una sola vista transaccional. Separar esta capacidad de la selección del último pedido y del formato de la agenda final.

| Paso | Trabajo | Evidencia necesaria |
|---|---|---|
| 21.1 | Congelar el motor y repetir la matriz. Preparar dos variantes independientes de agenda→eventos y pedido→líneas con las mismas reglas de lectura | SHA de motor, contratos, IR si existe, esquemas de respuesta y resultados esperados escritos a mano |
| 21.2 | Intentar reutilizar queryPage, readResponse y readCollection. Documentar por separado permiso, forma, ruta, límite y orden que impiden la combinación | Rechazo reproducible o contrato generado sin modificar el motor. Conservar intentos fallidos |
| 21.3 | Definir el enlace raíz→hijo por FK obligatoria y la lista explícita de columnas. Derivar permisos de las operaciones de lectura reales | Rechazar FK ambigua, campos ocultos, ámbitos de dueño o tenant sin política equivalente, permisos ausentes y orden no declarado |
| 21.4 | Si hace falta, ampliar el plan común de lectura y el IR tipado. Validar TypeSpec, IR directo, OpenAPI y Passport | Misma semántica en los dos adaptadores. Rechazo previo a emitir una aplicación ante metadatos contradictorios |
| 21.5 | Generar una sentencia parametrizada con orden por campo declarado y desempate por identidad. Verificar la forma de la colección vacía | Sin filas ajenas, duplicadas ni campos internos. Comparar respuesta exacta con ejemplos independientes |
| 21.6 | Construir ambos dominios en ambos destinos. Probar PostgreSQL real y reinicio. Comparar las 12 entradas previas | Cuatro combinaciones verificadas, registro de diferencias y límites, actualización de este tablero |

**Casos de aceptación de S21**

- Raíz existente sin hijos, con una fila y con varias. Dos raíces con valores de orden repetidos. Comprobar orden estable, pertenencia y colección vacía.
- Raíz inexistente, sesión ausente, solo permiso de raíz, solo permiso de hijo y ambos permisos. Verificar códigos según el contrato y ausencia de datos filtrados en errores y totales.
- Si existe un máximo contractual, probar el borde y su exceso. Si no existe, definir paginación explícita o dejar el caso bloqueado. No inventar un máximo para el sistema original.
- Escritura concurrente durante la lectura. Aceptar una versión coherente anterior o posterior. Rechazar respuestas que mezclen versiones. Revisar el plan SQL además de repetir carreras.
- Rechazar manipulaciones del IR que cambien relación, permiso, tipo, orden o campo publicado. Repetir con el contrato anterior para detectar regresiones.
- Mantener abiertos WolfScheduler UC de agenda final y TPC-C 2.6 aunque pase S21. Ambos exigen trabajo adicional.

**Puntos de entrada en el código.** [Decoradores](../../packages/contracts/lib/main.tsp), [IR](../../packages/contracts/src/ir.ts), [compilador](../../packages/compiler/src/index.ts), [consultas](../../packages/adapters/query-plan.mjs), [respuestas](../../packages/adapters/read-response.mjs), [Nest](../../packages/adapters/nest/generate.mjs), [Spring](../../packages/adapters/modular/generate.mjs), [Passport](../../scripts/research/project-passport.mjs). Modificar únicamente las capas que requiera el caso.

## 5. Secuencia propuesta hasta la evaluación externa

El orden marca prioridades. Las dependencias indican qué puede avanzar en paralelo. Traducir requisitos y preparar pruebas independientes puede comenzar desde ahora para todos los sistemas.

| Hito | Depende de | Entrega y prueba de cierre |
|---|---|---|
| S22 · Selección relacional | S21 | Selección por clave o criterio, último registro por grupo y orden determinista. Probar cliente sin pedidos, empates, clientes homónimos y mediana inferior de TPC-C. Contrastar con artículos ordenados y filtrados de RealWorld. No sustituir el POST original por un GET de demostración |
| S23 · Proyecciones y agregados | S21 y S22 para raíces seleccionadas | Combinar colecciones directas y por tabla intermedia, sumas exactas, conteos distintos y campos opcionales. Wolf debe sumar créditos una sola vez aunque haya varios eventos. TPC-C debe contar artículos distintos de los últimos 20 pedidos. RealWorld debe conservar autor, etiquetas y contexto. Probar conjuntos vacíos, nulos, duplicados y límites |
| S24 · Escrituras con versión | Puede comenzar tras S21 | Reutilizar el control de versión de documentos cuando sea compatible. Toda mutación relevante de hijos debe invalidar el borrador. Versionar y verificar en la misma transacción. Probar edición simultánea, borrado, reutilización de clave, cambio y reversión al valor inicial, reintento y recuperación de la UI. Dos destinos y dos dominios |
| S25 · Efectos sobre conjuntos | S22 y S24 cuando se edita un borrador | Seleccionar, ordenar bloqueos y aplicar asignaciones, altas y bajas con auditoría. Wolf reinicia cursos y eventos, recupera el título y preserva catálogo y otras agendas. TPC-C selecciona el pedido pendiente más antiguo por distrito. Probar fallo en la última escritura, concurrencia e invariantes tras reinicio |
| S26 · Identidad y políticas | S18 y S20. En paralelo con S22 | Separar autenticación, permiso de operación, acceso por fila y visibilidad de campos. Cubrir propietario de artículo, autor de comentario, paciente y profesional asignado. Verificar identidad proveniente de sesión, sujeto revocado, registros ajenos, lectura indirecta, cambios de rol y ocultación de datos. Resolver autoasignación y destinatario inexistente mediante política explícita |
| S27 · Formatos y contratos externos | S23 y S26 para respuestas protegidas | Preservar métodos, rutas, envoltorios, cuerpos anidados, fechas, nulos, códigos y errores de RealWorld. Wolf importa texto, informa descartes, permite reintentar y exporta exactamente el formato requerido. Comparar archivos y respuestas con muestras externas. Delimitar qué requiere adaptador de transporte |
| S28 · Procesos diferidos y notificaciones | S25 y S26 | Modelar aceptación, ejecución, reintento y resultado observable. Probar entrega diferida por distrito y eventos de notificación de iTrust2 con destinos de prueba. Simular caída antes y después del efecto, reinicio y duplicados. Distinguir confirmación de persistencia, procesamiento y entrega |
| S29 · Interfaz por tarea | Puede empezar con CoffeeMaker. Para cerrar requiere las operaciones de cada flujo | Declarar acciones, navegación, selección, confirmación, errores y retorno. Probar seis accesos de CoffeeMaker, agenda de Wolf y flujos por rol. Validar teclado, foco, pantalla móvil, lector de pantalla y permisos. No escribir pantallas específicas en el generador |
| S30 · Evolución y entrega | Transversal desde S21. Cierra después de S29 | Verificar generación limpia y determinista, actualización desde datos existentes, detección de cambios incompatibles, sellos, restauración y Passport portátil. Repetir baseline de crédito y referencia de taller. Documentar migración de clientes afectados por permisos. Mantener separada la validación cotidiana del dueño |
| S31 · Cinco sistemas completos | Traducciones completas y S21–S30 aplicables | Congelar un SHA común y regenerar desde cero. Ejecutar aceptación independiente por sistema y destino. Publicar cobertura, fallos y bloqueos por canal. Repetir cualquier candidato afectado por un cambio posterior. Solo declarar 5/5 si todos cumplen el alcance original |
| [S32](../../experiments/five-system-holdout/S32.md) · Sexto sistema sin exposición previa | Candidato congelado y resultados S31 documentados | Criterios prerregistrados en S32.md (exploratorio). Fijar criterios de selección antes de conocer los requisitos. Elegir una fuente externa nueva, registrar su versión y traducir sin cambios al motor. Medir la primera ejecución, congelar el resultado y separar cualquier mejora posterior. Si S31 sigue incompleto, identificar la prueba como exploratoria |

### Registro histórico de las 24 traducciones pendientes al inicio de S21

Se conserva para trazabilidad de la línea de base. No representa los pendientes actuales; usar el tablero y el punto de continuación. Cada operación tiene un grupo principal para evitar doble conteo.

| Grupo | Operaciones originales | Cantidad | Hitos |
|---|---|---:|---|
| Consultas | Wolf `finalSchedule`. RealWorld `profile`, `feed`, `comments`, `tags`. TPC-C `orderStatus`, `stockLevel` | 7 | S21–S23, S26–S27 |
| Mutaciones | Wolf `reset`. RealWorld `follow`, `unfollow`, `favorite`, `unfavorite`. TPC-C `newOrder`, `payment`, `delivery` | 8 | S24–S26, S28 |
| Contenido con autor | RealWorld `updateArticle`, `createComment`, `deleteComment` | 3 | S24, S26–S27 |
| Cuentas | RealWorld `login`, `register`, `currentUser`, `updateUser` | 4 | S26–S27 |
| Archivos | Wolf `importCatalog`, `exportSchedule` | 2 | S27 |

### Trabajo que el conteo de operaciones no refleja

- **CoffeeMaker.** UC1 navegación, UC2 creación con detalles, UC3 borrado múltiple, UC4 edición precargada y conflictos, UC5 inventario atómico, UC6 consumo y vuelto simulado, UC7 alta de ingrediente. Verificar alternativas inválidas y retorno al menú. Mantener comprobaciones complementarias separadas de los siete grupos originales.
- **WolfScheduler.** Cubrir horarios sin encuentro, días compartidos y límites de intervalos, cursos duplicados por nombre, eventos duplicados por título, eliminación, título vacío y reinicio. Probar importación, exportación y navegación con el mismo catálogo.
- **RealWorld.** Las cuatro rutas ya anotadas, `articles`, `article`, `createArticle` y `deleteArticle`, siguen sujetas al contrato externo. Probar visitante, usuario autenticado, autor y tercero. Comparar respuestas completas, autenticación y errores con la versión fijada.
- **iTrust2.** UC1–3 administración, sesión y registros. UC4–6 datos personales, hospitales y turnos. UC7–10 visitas, métricas, prescripciones y diagnósticos. UC11–14 recuperación, edición, historial y correo. Mantener NFR1–5 y C1–8 como criterios separados. Solo datos sintéticos. Registrar cualquier incompatibilidad de plataforma. No inferir aptitud clínica.
- **TPC-C.** Completar las nueve categorías de tablas. Nueva orden de 5–15 líneas con existencias remotas y reversión por artículo inválido. Pago con historial y selección de cliente. Consulta del último pedido. Entrega diferida. Stock bajo umbral. Verificar atomicidad, consistencia, aislamiento, durabilidad, mezcla de carga y terminales según la fuente. No presentar estas pruebas como certificación de rendimiento.

Consultar la [trazabilidad original](../../experiments/five-system-holdout/TRACEABILITY.md) y el [baseline S9](../../experiments/five-system-holdout/S9.md) para recuperar fuentes y límites históricos.

## 6. Cómo medir generalización

Registrar por requisito y destino una fila con sistema, versión de fuente y hash, ID de cláusula, obligatoriedad, interpretación, operación, canal, oráculo, SHA del motor, hash del contrato, resultado, evidencia y causa pendiente. Conservar los estados originales del oráculo y una clasificación normalizada.

| Indicador | Cálculo y regla de uso |
|---|---|
| Cobertura obligatoria | Cláusulas obligatorias aprobadas divididas por todas las obligatorias del alcance fijado. Mantener pendientes y bloqueadas en el denominador. Si falta inventario publicar «denominador incompleto» |
| Cobertura sin cambiar motor | Mismo cálculo en el primer intento con motor congelado. Conservar ese resultado aunque se corrija después |
| Cambios por dominio | Contar capacidades nuevas, correcciones, cambios de IR y diferencias por adaptador. Separar traducción de contrato, infraestructura y modificaciones manuales de la app |
| Transferencia | Para cada capacidad anotar dominio de origen, segundo dominio y si funcionó sin cambiar el motor entre ambos. Identificar controles diseñados y dominios independientes |
| Paridad | Registrar cláusulas que aprueban solo en un destino y discrepancias de respuesta, estado persistido, auditoría o permisos. No promediar un fallo de seguridad |
| Esfuerzo | Medir por separado tiempo de interpretación, contrato, cambios del motor, ejecución de pruebas y espera de infraestructura. Valores desconocidos quedan sin dato |
| Aprobación | Informar por canal API, navegador, persistencia, seguridad, evolución y requisitos no funcionales. Un sistema cuenta una vez cuando cierra todos los obligatorios aplicables. No exigir un destino incompatible sin registrar el conflicto con la fuente |

**Objetivo de transferencia.** En el sexto sistema medir si se logra cumplir el alcance obligatorio sin cambios al motor ni parches en las aplicaciones generadas. Si falla, conservar el primer resultado, describir la primera capacidad que faltó y repetir en una ronda distinta. Una muestra de seis dominios no prueba universalidad.

## 7. Procedimiento de ejecución y cierre

Desde la raíz del repositorio, con Node 24 y las herramientas que informe el diagnóstico. En un checkout nuevo instalar primero las dependencias con `npm ci`. Spring requiere Java 21 y Maven. Las pruebas de integración requieren PostgreSQL y el entorno de contenedores correspondiente.

```bash
npm run app:doctor -- --target nestjs
npm run app:doctor -- --target modular-spring
npm run build:vnext
node experiments/five-system-holdout/s18-transfer.mjs
node experiments/five-system-holdout/s18-transfer.mjs --isolate
node experiments/five-system-holdout/s18-transfer.mjs --isolate wolf-holdout-full-interval
node --test tests/vnext/a14-query.test.mjs tests/vnext/assigned-review.test.mjs tests/vnext/isolate-unbound.test.mjs
npm run check:vnext
```

Para reproducir las dos consultas de S20 en ambos destinos, usar salidas nuevas. Los ejemplos son controles parciales.

```bash
set -e
work=$(mktemp -d)
for target in nestjs modular-spring
do
  for domain in event orderline
  do
    out="$work/$target-$domain"
    npm run app:build -- "examples/vnext/query-$domain" --target "$target" --out "$out" --passport
    node scripts/vnext/probe-related-query-http.mjs "$out" "$target"
  done
done
```

### Lista de cierre por incremento

- [ ] Identificar cláusulas afectadas, fuentes y casos negativos antes de cambiar el motor.
- [ ] Registrar el intento inicial sin cambios, la causa del bloqueo y las decisiones de interpretación.
- [ ] Verificar contrato válido, fuente inválida, IR manipulado y OpenAPI incompatible.
- [ ] Probar al menos dos dominios y ambos destinos para una capacidad nueva. Documentar controles sintéticos y cualquier combinación pendiente.
- [ ] Comprobar permisos, errores, concurrencia, reversión, reinicio y navegador según corresponda.
- [ ] Comparar la matriz anterior. Justificar variaciones y revisar compatibilidad, datos existentes, Passport y recuperación.
- [ ] Aplicar la [política de CI](../CI.md). Usar familias existentes y seleccionar consumidores afectados. Reintentar solo fallos de infraestructura comprobados. Reservar la regresión completa para los casos previstos y la evaluación final.
- [ ] Registrar PR, SHA exacto, ejecuciones, limitaciones, cambios de cobertura y próxima hipótesis. Si falta evidencia, dejar la etapa abierta.

### Plantilla para retomar el trabajo

| Campo | Completar al cerrar cada PR |
|---|---|
| Hito y decisión | Qué requisito se intentó resolver y por qué |
| Base y resultado | SHA inicial y final, fuentes fijadas, contratos y cambios de motor |
| Verificación | Resultado por dominio y destino, comandos o enlaces a CI, comparación con la línea base |
| Límites | Fallos, pruebas sin ejecutar, decisiones pendientes, regresiones y efectos en clientes |
| Continuación | Primera tarea que todavía puede cambiar la conclusión y su criterio de cierre |

Antes de comenzar una nueva sesión, revisar main, ramas y PR abiertos. Si hubo avances, actualizar primero el tablero y continuar desde el primer requisito sin evidencia suficiente. No reiniciar hitos cerrados por el solo hecho de que cambió el contexto de la conversación.

### S26c — identidad de recurso y alias público

#343 integrado en `60086d6`: Integration 49218414931, Quality 49218414841, Research 49218414807 verdes, los dos runtimes ejecutaron AccountNotes y el diagnóstico local (25/29 jobs Integration omitidos). Nueva rama: `@resourceAlias(field, source)` compone UUID generado por servidor, slug ASCII derivado de un campo string, lookup por alias y modificación atómica de fuente+alias bajo el guard de propietario. Colisión explícita 409; fuente sin carácter ASCII alfanumérico 400. El UUID sigue siendo la PK/FK y se excluye de la lectura pública. Se amplió el diagnóstico con renombre, colisiones, rechazo de ID/slug impuesto y estabilidad de UUID. Pendiente de compilación y ejecución dual-target; todavía no es una ruta RealWorld ni una respuesta de mutación anidada.

La restricción SQL de consistencia fuente/alias usa `COLLATE C` y `translate`, generada desde el mismo plan para ambos destinos. El diagnóstico comprueba que incluso una escritura SQL incoherente falla. El perfil de selección reutiliza la matriz existente, mantiene AccountNotes y los representantes Research; no crea workflows. La generación de slug se acota deliberadamente a ASCII y no aplica sufijos automáticos.

### S26c — mutación de recurso y proyección de respuesta

#344 integrado en `740d7b1` (Integration 49220305978, Quality 49220305924, Research 49220305861; 25/29 jobs Integration omitidos y diagnóstico ejecutado en ambos destinos). La nueva rama declara `@editFields` (subconjunto no vacío de 2–8 campos string autorizados, DTO opcional) y amplía `@respondWith` para CREATE/PATCH de recurso de identidad estable; reutiliza `@requestEnvelope`. La escritura guarda el UUID y proyecta por esa clave dentro de la misma transacción; no publica el UUID ni el FK del propietario. El diagnóstico incluye cambios de uno o varios campos, rechazo de campos desconocidos, colisión con rollback y forma exacta de la respuesta. Pendiente de compilación y ejecución dual-target. Perfil acotado a strings requeridos, con PATCH o PUT de subconjunto explícito. No cambia la semántica de otros PUT/PATCH; el diagnóstico usa PUT. No declara aceptación RealWorld, clocks ni etiquetas.

### S26c — relojes de recursos compuestos

#345 integrado en `2989a3f` (Quality 49221748137, Integration 49221748247, Research 49221748195; los dos destinos ejecutaron el diagnóstico y 25/29 jobs Integration fueron omitidos). Nueva rama: composición de `@serverTimestamp` y `@serverTimestamp("update")` con recursos de identidad estable y mutación proyectada. Se reutilizan el default PostgreSQL, el trigger BEFORE UPDATE y la proyección UTC con milisegundos; el trigger compara todos los campos editables, conserva creación y no retrocede ni modifica el reloj en no-op. El diagnóstico cubre alteraciones de título/descripción, falsificación, rollback y escritura SQL directa. Pendiente de compilación y ejecución dual-target.

### S26c — etiquetas de recurso normalizadas

`@resourceTags(name,maximum,maxLength)` declara una colección ordenada, única, acotada y opcional al crear; en GET y respuestas de mutaciones aparece siempre, incluso vacía. El plan crea catálogo por tipo de recurso y tabla de asociación con FK estable, cascada al borrar, posición acotada y unicidad de par/posición. Inserción del recurso, upsert del catálogo y asociaciones, y respuesta proyectada se ejecutan en una misma transacción. Las modificaciones de atributos no modifican etiquetas. El diagnóstico cubre orden, límites, duplicados, ausencia, reutilización de etiqueta, rechazo de edición de etiquetas, no publicación al fallar y borrado de vínculos. El catálogo de etiquetas activo público y filtros todavía pendientes; la tabla de vocabulario conserva etiquetas históricas. Pendiente compilación/ejecución dual-target.

### S26d — membresía de recursos y contador derivado

#346 integrado en `b87a15f` (Quality 49290260054, Integration 49290260368, Research 49290260076; 25/29 jobs omitidos, diagnóstico dual-target ejecutado). `@resourceMembership(relation,member,count)` declara una relación direccional de cuenta local y recurso estable, con POST/DELETE idempotentes y respuesta `@respondWith` del GET. La relación usa PK compuesta, FK con cascada a ambos extremos y proyecciones boolean/count derivadas del mismo conjunto. Bloqueo del recurso durante la mutación y proyección, sin cambiar el reloj del contenido; no se escribe contador ni actor desde cliente. Diagnóstico de dos cuentas, repetición, anonimato, falsificación, inexistencia y conservación de la identidad. Pendiente ejecución dual-target. Filtros por relación, feed y comentarios siguen abiertos.

Se amplió el diagnóstico con cuatro POST concurrentes del mismo actor (deben producir una única asociación), cascada al borrar la cuenta y cascada independiente al borrar el recurso. Son pruebas preparadas, todavía no ejecutadas en PostgreSQL en esta sesión.

Corrección de #347: la compilación compartida detectó dos entradas faltantes en el mapa exhaustivo del adaptador JHipster (TS2739); se registran como capacidades no soportadas por ese adaptador, sin fingir generación. Se conserva el selector acotado con esa ruta.

Quality ejecutó 578 pruebas (577 aprobadas); la única caída fue el inventario de familias semánticas que no clasificaba los dos nuevos kinds. Se añade su clasificación `identity` y se conserva el test exhaustivo. Integration 49293537425 aprobó ambos destinos y gate (25/29 omitidos). Esta corrección no toca el runtime.

### S26d — filtros relacionales de recursos

Rama apilada sobre la corrección de #347: reutiliza `@queryFilter` para campos de proyección de autor, colección escalar declarada con `@resourceTags` y relación declarada con `@resourceMembership` (ruta `relación.aliasPúblico`). Solo igualdad parametrizada sobre el alias público, nunca email ni UUID privado. Se reutiliza el paginador y la misma condición SQL para el slice y count, con orden descendente por fecha y UUID como desempate. La identidad contextual del lector permanece separada del filtro por cuenta. Diagnóstico preparado para intersecciones, paginación, conteo, entrada inválida e inyección tratada como literal. Pendiente compilación y ejecución dual-target; feed, catálogo activo y comentarios no cerrados.

### S26d — colecciones dependientes con autoría

Rama apilada sobre #348. `@resourceChildren(relation,single,many,identity,body,maxLength,created,updated,author)` declara una colección de texto de solo creación/lista/borrado con identidad int32 independiente, FK inmutable al UUID del padre y autor de cuenta verificada, fechas por default de PostgreSQL y respuesta de perfil contextual. La lista distingue padre inexistente y colección vacía; mutaciones verifican el alias y bloquean el padre; el borrado exige simultáneamente padre, id y autor. Cascada al borrar la cuenta o el recurso. No se escribe la autoría ni las fechas desde el cliente. Es un perfil explícito y acotado, no CRUD arbitrario de hijos. Diagnóstico preparado para falsificación, aislamiento entre padres y cuentas, id numérico, rename y cascadas. Pendiente de compilación y ejecución dual-target; #348 debe integrarse primero.

#348 integrado en `195f0d8` (Quality 49296716696, Integration 49296717398, Research 49296716645, ambos runtimes ejecutados, 25/29 jobs omitidos). Creación de hijo admite exactamente un estado exitoso declarado, 200 o 201, sin acoplamiento a una API concreta; se incorpora CHECK de igualdad de los dos relojes en este perfil sin edición.

#349 integrado en `dce2f43` tras Quality 49301842316, Integration 49301842370 (NestJS y Spring) y Research 49301842301 exitosas. El test de HTTP comprueba colecciones dependientes con autoría, aislamiento, renombre, relojes y cascadas. No confundir diagnóstico con aceptación del protocolo externo.

### S26d — catálogo activo y composición RealWorld

La rama `feat/realworld-composed-candidate` declara 18/19 rutas del protocolo fijado en `examples/vnext/realworld-composed` (7 cuenta/perfil, 5 artículos, 3 comentarios, 2 favoritos, 1 catálogo; health no cuenta). Nuevo comportamiento `resourceTagList` vincula una colección de etiquetas existente a GET público sin parámetros con un envoltorio declarado. Una sentencia PostgreSQL proyecta etiquetas distintas de vínculos activos, orden C determinista, devuelve [] vacío; no publica etiquetas históricas ni añade escrituras. Diagnóstico independiente usa `labels` y una ruta distinta. Se amplían las pruebas de HTTP existentes para comprobar deduplicación, desaparición tras borrar último vínculo, etiquetas compartidas y conservación del vocabulario histórico. Compilación y runtime de esta extensión pendientes; la composición completa requiere feed autenticado, edición de etiquetas, transporte de errores exacto, resolución de límites/slug respecto de la fuente y Hurl/Playwright originales. El selector de CI usa únicamente testigos afectados y build del candidato en ambos destinos, sin nuevas familias ni crédito. La aceptación automatizada sigue 2/5; S31 pendiente.

### S26d — contextual feed (stacked candidate)

`@behavior("resourceFeed", entity, sourceListOperation)` reuses the validated public list projection, with its ordering and a single verified local account as the directional follow predicate for both page and count. It has an independent read capability, no caller-supplied subject, closed limit/offset input, and the literal route alias is reserved in PostgreSQL to avoid shadowing a resource. Diagnostic uses `stream` instead of `feed` to exercise generic naming. Both generators, IR, Passport and TypeSpec compiler are updated. All 19 RealWorld routes are now declared on the stacked branch, not yet compiled or verified. The 18-route parent build and independent tag runtime passed for both targets in 49305140632; gate selection name corrected separately. No new workflow or credit run. Remaining: tag editing, exact source status/body/bounds and slug/evolution behavior, original Hurl and Playwright.

### S26d — edición transaccional de etiquetas (candidato apilado)

#350 integrado en `23ef48a` con Quality 49305846840, Integration 49305847200 y Research 49305847000 exitosas. El feed se verifica en #351. El siguiente incremento opta explícitamente por incluir el nombre virtual de `@resourceTags` en `@editFields`; contratos anteriores mantienen etiquetas inmutables. Omisión preserva, [] limpia, lista válida reemplaza en orden. Ambas implementaciones bloquean el recurso por alias y dueño, verifican la lista anterior, reemplazan vínculos y actualizan escalares y revisión privada en una única transacción. El reloj DB observa la revisión solo cuando la lista cambia; se conserva ante un no-op o rollback. Se prueban también catálogo activo, autorización y conflicto de slug. El nuevo campo físico requiere revisión de evolución/migración, no se afirma migración de bases existentes. Incremento sin CI propia hasta concluir #351; compilación y pruebas pendientes. Sigue pendiente conformidad exacta de errores, restricciones de la fuente y Hurl/Playwright originales.

### S26d — primera aceptación HTTP original del candidato de 19 rutas

#351 integrado en `dcdd2f2` tras Quality 49307457423, Integration 49307456846 y Research 49307456509 aprobadas. #352 verifica la edición de etiquetas. En rama apilada, `run-realworld-composed-http.mjs` reutiliza el candidato ya generado en la matriz existente, arranca una DB desechable y ejecuta el script Hurl original de los 13 archivos con un único UID y Hurl 7.1.0 verificado. Registra SHA de engine, IR, contrato, build y fuentes, los logs originales y recuento de archivos; `FAIL` es evidencia negativa, no aprobación, `INFRA_ERROR` invalida el experimento. No modifica S9 ni fuentes externas. Playwright original (12 specs) queda explícitamente NOT_RUN. La revisión de los Hurl fijados revela obligaciones aún no cubiertas: slug único para títulos duplicados, 403 para recurso existente ajeno (404 si ausente), errores token/credentials/field/resource con mensajes exactos, email válido, contraseña 8–64+, 422 y conflictos como declara la fuente. Los selectores y rutas UI originales exigen una composición declarativa de pantalla todavía no verificada. No asumir aceptación ni relajar la prueba. Próximo: ejecutar el nuevo replay tras #352 y usar sus resultados para cerrar los huecos genéricos, luego navegador. Sin workflow nuevo ni crédito.

### S26d — política explícita de alias ante títulos repetidos (candidato)

#352 integrado en `ed43f89` con Quality 49308659509, Integration 49308659703 y Research 49308659273 exitosas. #353 ejecuta la aceptación HTTP externa inicial, todavía sin esta mejora. Rama independiente `feat/realworld-alias-suffix` añade `@resourceAlias(field,source,"digestSuffix")` solo para mutaciones proyectadas, con prefijo ASCII limitado por el ancho declarado y sufijo SHA-256 completo de la identidad UUID interna (no publica el UUID sin transformar). PostgreSQL valida formato, derivación y unicidad del alias, y ambas implementaciones calculan la misma función en creación/renombre. Contratos sin modo conservan la política anterior y su conflicto. El candidato RealWorld opta por el modo con slug de hasta 128 caracteres. Existe riesgo teórico de colisión del digest y conflicto protegido por UNIQUE; no se promete unicidad matemática del digest. La fuente exige títulos duplicados permitidos con slugs distintos. Este perfil debe superar la suite original y revisar compatibilidad de enlaces/migración antes de aprobación; no se ejecutó todavía. Quedan 403/404 de propietario y transporte exacto de errores, validaciones de cuentas, restricciones de fuente y navegador.

### Reejecución de aceptación original

#352 integrado en `ed43f89` con las tres comprobaciones exitosas. #353, Integration 49309933844, generó ambos destinos (IR 3c23dfa9707aa63b15375c3aadfa154cc8e3663a20c07f95c341ac3342591063) y verificó Hurl 7.1.0; ambos quedaron BLOCKED_RUNTIME antes de iniciar Hurl. El runner omitía PROTOCOLIA_ACCOUNT_SECRET, presente en el diagnóstico de cuentas que ya pasa. Se agrega secreto efímero y logs de arranque con redacción de secretos antes de destruir el entorno. No se modifican fuentes originales ni se contabilizan pruebas no ejecutadas.

### S26d — denegación explícita de escritura en recurso público (candidato)

`@resourceAlias(field,source,"digestSuffix","forbidden")` selecciona el perfil de alias de identidad derivada y el modo 403 para recurso ajeno existente, 404 para ausente. El modo es admisible únicamente para lecturas públicas y escrituras proyectadas con 403/404 declarados. El dueño continúa siendo el sujeto local verificado; ambas implementaciones bloquean la fila, comparan el dueño, ejecutan mutaciones con predicado de dueño y revierten en fallo. Los dependientes conservan el alcance del padre y validan su propio autor antes de borrar. Contratos anteriores conservan 404 para recursos ajenos. Se reparó la construcción del CHECK SQL de sufijo y se conserva la corrección de arranque del runner externo. Se añade selección exacta de testigos existentes más Hurl original; sin nuevas familias de CI. Pendiente ejecutar y verificar código, compatibilidad de enlaces, mensajes de error originales, validación de cuentas y navegador.

### S26d — primer resultado externo y compatibilidad del oráculo

#353 integrado en `471536c` con Quality 49311518274, Integration 49311518459 y Research 49311518357. Reproducción original en ambos destinos, IR 3c23dfa9707aa63b15375c3aadfa154cc8e3663a20c07f95c341ac3342591063: 13 archivos ejecutados, 0 aprobados, 30 solicitudes por destino, limpieza correcta. Los artefactos de ese run (Nest 16764626013, Spring 16763587858) muestran 12/13 archivos con `Invalid JSONPath` de Hurl 7.1.0 en `$[?count($.*) == 1]`. Se observan además fallos genuinos de cuerpo de error y 404 vs 403 en errores de autorización; no se atribuye el 0/13 íntegramente al producto. Hurl 8.0.0 introdujo implementación RFC 9535 y la suite de Hurl 8.1.0 incluye `count()`. Se fija 8.1.0 con SHA-256 publicado b497e7ab328100c507f1f3323ebe7cc5990d831ae4f9473b74d40b02971da4ca, sin tocar fuentes/assertions externas ni los experimentos históricos. El nuevo runner distingue BLOCKED_TOOLCHAIN de FAIL. Pendiente comprobar compatibilidad efectiva y reevaluar ambas implementaciones, además de errores y navegador originales.

#354 f926add falló las tres comprobaciones antes de generar apps: el archivo owner-scope.mjs arrastraba una cola duplicada por una sustitución textual. Eliminada la duplicación exacta; se conserva el CHECK de alias corregido y el perfil 403. No se contabiliza resultado HTTP de ese commit. Reejecutar la misma selección una sola vez.

### S26d — conformidad externa de errores y cuentas (candidato)

#354 corregido e integrado en `af7eee4`: Quality 49313454810, Integration 49313454921, Research 49313454889 aprobadas. Hurl 8.1.0 ejecutó 81 solicitudes y 13 archivos por destino, sin rechazos del toolchain: 6 PASS (comments, favorites, feed, pagination, profiles, tags), 7 FAIL (articles, auth y cinco suites de errores). Los primeros fallos auténticos de articles/auth fueron 400 en tagList:null y 422 en bio:""; las otras suites se detuvieron por cuerpos de error. Se implementa `@errorMessage(status,key,message,code?)` sobre los mapas externos ya soportados, sin modificar el estado interno de autorización; incluye mensajes específicos de campos, errores 401/403, conflicto único identificado por metadata de PostgreSQL sin filtrar detalles, y selector de ruta idéntico al despacho. Recurso público puede declarar 422 en vez de 400 si publica mapa de error. `@normalizeEmptyToNull(fields)` limita conversión a campos nullable de una edición de cuenta. Se añade un patrón de correo ASCII acotado y portátil, no validación completa RFC de correo ni verificación de dominio. La fuente y pruebas Hurl originales no cambian. Pendiente CI y reejecución, revisión de límites/status restantes, UI y migraciones. No se afirma 13/13.

#355 inicial (71ab8cd) no alcanzó Hurl: Quality 49316844872 detectó el test de manifiesto Java con constructor anterior; Integration 49316844987 detectó colisión de variable Java y rechazo de la validación legacy 400 en el compilador de owner patch. Se corrigen las tres causas preservando los 403/404 y el mapa 422 obligatorio; se añade test de compilación declarativa con rechazo de reglas inválidas. Research tampoco aprobó al no servir el destino Spring. Sin resultado de aceptación nuevo hasta la siguiente ejecución.

### S26d — aceptación HTTP original completa y primer candidato de páginas públicas

#355 integrado en `6574d94`: Quality 49326540989, Integration 49326541141 y Research 49326541033 aprobadas. Hurl 8.1.0 ejecutó 157 solicitudes y 13 archivos por destino; 13/13 PASS en NestJS y Spring, sin error de toolchain. Artefactos 16774494463 (Nest) y 16775141370 (Spring). No implica aprobación de navegador ni de todas las obligaciones de OpenAPI no ejercitadas. Se inicia perfil declarativo `@uiPublication` con rutas y campos explícitos, un plan cerrado de operaciones de cuenta/publicación/perfil/dependientes/membresía, y renderer React compartido. Incluye feed, detalle, autenticación, edición, perfil, comentarios, tags y navegación; sirve exclusivamente las rutas UI declaradas en ambos servidores. El almacenamiento persistente del token y debug con getters son opt-in para el contrato original RealWorld, no cambian otras apps; tradeoff de seguridad frente a XSS, no se habilitan globalmente. Ningún selector externo modificado. Pendiente compilar, ejecutar aceptación original Playwright y corregir comportamientos; no se declara aprobado el sistema completo.

La primera campaña de navegador usa los 12 specs originales en modo upstream `fullstack` (sin backend externo ni usuarios demo presembrados); reporta los casos omitidos, fallos, resultados JSON y hashes. Se mantiene el backend aislado en una DB nueva; `PASS_FULLSTACK_WITH_SKIPS` no equivale a aceptación completa del navegador. Se requerirá una campaña SPA adicional para los casos de intercepción y estado de token que el modo fullstack omite. No se modifican los tests ni se agrega workflow. Playwright 1.56.1, sin reintentos para diagnóstico.


**#356 — primer resultado real de navegador.** Integration [49331214938](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49331214938), candidato `c91c22c`, merge de prueba `0eee2d9`: Hurl 13/13 y 157 solicitudes por destino; Playwright 1.56.1 en fullstack: 6 aprobadas, 71 fallidas, 63 omitidas por destino, sin reintentos. Artefactos 16780971481 (Nest) y 16781621346 (Spring). El reporte Nest descargado muestra 68/71 fallos por ausencia de `button[type="submit"]` antes de verificar la lógica; los tres restantes corresponden a feeds/tags sin datos visibles. Se corrige el atributo semántico en formularios y se declara el tamaño de página de UI (10 según pruebas originales, independiente del default HTTP 20). El runner ahora devuelve fallo si la aceptación fullstack falla, tras conservar resultados y limpieza. Nuevo candidato sin validación ejecutada todavía; SPA-only y aceptación final S31 continúan abiertas.


**#356 — segundo resultado de navegador.** Integration [49336080558](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49336080558), candidato `d0e336e`, merge de prueba `c7c84f3`: 71 PASS, 4 FAIL, 65 SKIP por destino, 0 flaky, Playwright fullstack original. Quality y Research PASS. Artefactos 16782452432 (Nest) y 16781908384 (Spring). El reporte detallado de Nest identifica dos perfiles que esperan un encabezado h4, un selector de ingreso ambiguo por enlaces duplicados y el comentario de 1450 caracteres rechazado por el límite de 500. Se corrigen los tres problemas. La fuente OpenAPI fijada no declara máximo para NewComment.body; se adopta explícitamente el máximo soportado de 16000 del perfil existente como restricción de implementación, no como requisito de la fuente ni compatibilidad ilimitada. 48 casos omitidos requieren interceptar API en modo SPA; 17 requieren API directa (incluidos 16 XSS y 1 health). Las pruebas SPA originales contienen URLs absolutas al demo externo `https://api.realworld.show/api`, incluso con API_BASE configurable en otros helpers; no apuntar la app al servicio público ni declarar esas pruebas aprobadas. Preparar una campaña independiente de API local e inyección de fallos con adaptación de origen auditada, conservando el original y sus omisiones. S31 y aceptación completa permanecen abiertas. Nuevo candidato pendiente de ejecución.


**#356 integrado — fullstack verificado.** `1cc2b1a`, candidato `a17c85d`, merge de prueba `0f8414d`: Quality 49337868377, Research 49337868298, Integration [49337868397](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49337868397) PASS. Hurl 13/13, 157 solicitudes por destino; Playwright original fullstack 75 PASS, 0 FAIL, 65 SKIP, 0 flaky por destino. Artefactos 16781559087 y 16782424797. No se contabilizan omisiones como aprobadas. Se prepara campaña separada `local-spa` con copias de fuentes, hashes y sustitución exclusiva del origen API en cuatro archivos, fixture local vía HTTP, `TEST_MODE=spa`, mismo candidato generado y base de datos nueva. No es una ejecución original byte-idéntica: es una adaptación explícita de entorno. No modifica aserciones ni utiliza el backend público. Pendiente ejecutar y clasificar; no declara seguridad XSS completa ni S31 aprobado.


**#357 — primera campaña SPA local.** Integration [49339669621](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49339669621), candidato `f2b7ede`, merge de prueba `c515788`: 125 PASS, 15 FAIL, 0 SKIP, 0 flaky en cada destino. Quality/Research PASS. Artefactos 16784880919 y 16782917036. Del reporte Nest: seis errores de red mostraban el texto técnico del navegador; seis fallos de carga no conservaban la estructura de la página; dos perfiles dependían de una segunda consulta de artículos; una recarga consultaba el debug antes del montaje asíncrono. Las 16 pruebas XSS se ejecutaron y pasaron en Nest (smoke, no auditoría). Candidato nuevo: tratamiento de red comprensible, fallos de lectura independientes, estructuras de carga/error, lectura pública sin token durante indisponibilidad, plan de presentación público emitido idénticamente en ambos destinos y montaje inicial síncrono con debug opt-in. Se conservan HTTP, fullstack original y SPA adaptada en la matriz enfocada; ninguna aserción externa cambia. Sin validación nueva todavía.


**TPC-C — evidencia de composición de lecturas.** Integration [49348535741](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49348535741), candidato `0b76b1a`, merge de prueba `f53e52f`: `WINDOWED_DISTINCT_HTTP_PASS` y `PROTOCOL_SELECTION_PASS` en NestJS y Spring; witness independiente de tickets y regresión HTTP original RealWorld también PASS. Research [49348535509](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49348535509) PASS. Quality 49348535563 falló únicamente por inventario semántico sin el nuevo kind; se clasifica como proyección y se conserva el control. No se declara TPC-C completo, segundo dominio de ventana, rendimiento ni aprobación S31. Próximo núcleo: selección relacional en comandos transaccionales y composición de efectos de Payment.


**TPC-C — núcleo transaccional integrado.** #359 fusionado en `6b256bb`; Quality 49369055082, Research 49369055094 e Integration 49369055337 aprobadas. La campaña anterior confirma los tres pagos concurrentes en ambos destinos, rollback tardío, selección por mediana y pago remoto, sin alterar las lecturas ni los testigos RealWorld. No confundir con aceptación completa de la cláusula 2.5 ni certificación TPC-C. Historial exclusivo y datos BC son candidatos adicionales en `feat/ranked-server-owned-history`; New-Order y Delivery siguen abiertos. Ver [evidencia](../../experiments/five-system-holdout/PAYMENT-RELATIONAL-COMPOSITION.md).


### TPC-C — historial y efectos condicionales de Payment integrados

#360 integrado en `2a185f1`: [Quality 49372074121](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49372074121), [Research 49372074294](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49372074294) e [Integration 49372074226](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49372074226) aprobadas; ambos HTTP reportan RANKED_PAYMENT_HISTORY_CREDIT_PASS y RANKED_PAYMENT_HTTP_PASS con tres commits concurrentes. Alcance funcional acotado, no aprobación completa de 2.5, tablas físicas, terminales ni certificación. New-Order y Delivery siguen sin vincular. S31 permanece abierto.

### New-Order — primer incremento reutilizable (candidato)

Se añade `whenBelow: {minimum,add}` como opción cerrada a la resta int32 del plan ranked, reutilizando el núcleo de expresión exacta y el guard transaccional final; no cambia efectos existentes. No es una implementación de la colección de New-Order: faltan selección por elemento, secuencia del padre, múltiples altas relacionadas, datos derivados y rollback tardío conforme a 2.4.2.3. Ver [contraste y gates](../../experiments/five-system-holdout/NEW-ORDER-COMPOSITION.md). Pruebas focalizadas preparadas; sin ejecución nativa ni CI nueva. No aumentar cobertura aprobada.

**New-Order, continuación:** candidato interno de colección ordenada y selección por clave compuesta con efectos int32 condicionados reutilizados. Validación estructural separada de resolución por fila, claves repetidas secuenciales, lecturas y escritores comprobados. Sin operación pública ni ejecución PostgreSQL; pendiente composición con secuencia y altas dependientes, autorización de comando y aceptación. No se modifica el denominador.

**New-Order, secuencia y entrada:** candidato de asignación consecutiva atómica sobre raíz seleccionada, compuesto con colección ordenada; límites OpenAPI independientes, sin reservar números fuera de la transacción. Pendiente altas relacionadas y efectos restantes, autorización, resultados y ejecución nativa. No cambia aceptación.

**New-Order, altas relacionadas:** candidato interno de grafo de cabecera/pendiente/detalle con identidades UUID del servidor, referencias comprobadas, secuencia, ordinal y parámetros de fila; reutiliza efectos de fila y orden por dependencias. Aún no hay endpoint ni prueba PostgreSQL; quedan roles raíz adicionales, valores derivados y enlace de autoridad/respuesta. Se mantiene TPC-C sin aprobar.

**Evidencia focalizada:** implementación `df2e5598fea8e3de8fdbb93e763bef4db476027d`, nueve funciones de prueba aprobadas con fuentes recuperadas y ejecutadas en JavaScript aislado (10 módulos en total, adaptador mínimo de test/assert). No equivale a Node nativo, compilación TypeSpec ni ejecución PostgreSQL. Sin CI adicional ni merge; siguiente paso roles raíz y valores exactos derivados, seguido de enlace de operación y runtime. Conserva 3/5 aceptaciones individuales y S31 abierto.

**New-Order, raíces y valores derivados:** selección única adicional por identidad de raíz/FK comprobada o criterio de entrada, permisos y bloqueo compartido; alta con referencias a esas raíces y producto exacto precio persistido × cantidad. Pendientes contadores, composición de total con tasas/descuento, resto de campos fuente y enlace de operación. Sin aprobación nativa.

**New-Order, contadores:** composición de ajustes distintos por rol, incremento constante o por cantidad, contador condicionado por desigualdad raíz/fila y localidad derivada de todas las filas. No hay todavía endpoint ni prueba PostgreSQL; quedan total exacto y formato, datos fuente restantes y enlace de ejecución.

**New-Order, resultado:** proyección de cabecera y detalles por FK/ordinal únicos, conteo de filas efectivas, suma exacta y total ajustado por tasas/descuento de raíces con redondeo half-up explícito. Candidato interno, sin endpoint ni ejecución PostgreSQL. Próximo: vincular operación, esquema y generadores; completar distribución/marca y verificar el rollback original.

**New-Order, lowering:** unificador de comando y esquema independiente, función PostgreSQL SECURITY INVOKER serializable con secuencia, altas, efectos ordenados y resultado exacto. Pendiente registro TypeSpec/Passport, dispatch Nest/Spring, campos fuente y ejecución real. Sin aprobación nueva.

**Evidencia focalizada:** código `9e78e068f5e6490fe180421d1f326c0c301b616f`, 17/17 funciones de prueba en 12 módulos recuperados y evaluados en JavaScript aislado; no ejecución Node nativa, TypeSpec ni PostgreSQL. Entorno local sin resolución DNS a GitHub ni psql/postgres/docker en PATH. Cero CIs nuevas. Próximo: registro de operación y adaptación Nest/Spring, después prueba real de rollback y concurrencia. No cambia el 3/5 ni S31.

**New-Order, integración candidata:** registro TypeSpec/IR/Passport, adaptación de ambos generadores y dispatch transaccional existente; contrato compuesto de cuatro transacciones con altas protegidas, oráculo independiente y probe HTTP preparado. Comprobaciones aisladas 17/17, seis dependencias Passport afectadas verificadas, grafo extraído literalmente admite ambos comandos. No compilación nativa ni HTTP ejecutados; no CI adicional. Quedan distribución/marca, testigo de escritura previa al rollback, pruebas dual-target y Delivery. S31 abierto y 3/5 sin cambio.

**Ruta de aceptación:** se añade un paso en la matriz Integration existente para el contrato compuesto, con selección por diff exacto que mantiene testigos previos y atomic smoke; sin workflow nuevo ni lanzamiento. JHipster declara bloqueo explícito para el nuevo kind. Pendiente ejecución nativa.

**New-Order, datos de línea:** valores persistidos por rol, selección de texto por distrito y marca derivada de dos fuentes; respuesta incluye datos de terminal y cantidad remanente. El contrato sigue siendo candidato lógico, sin certificación física TPC-C.

**New-Order, rollback tardío:** testigo preparado con secuencia no transaccional y trigger exclusivamente en la BD descartable; exige cuatro INSERT de detalle ejecutados antes del fallo final, junto con snapshot íntegramente restaurado. Pendiente ejecución nativa.

**Preservación del baseline:** oráculo New-Order independiente en archivos nuevos, originales restaurados a main; se ejecuta el test del oráculo dentro del paso de integración ya previsto.

**New-Order verificado:** PR #361 integrado, candidato `8d298695` y merge `2cf188cfd9509be4681181087589367c024cb389`; Quality 49382639729, Integration 49382639923 y Research 49382639825 aprobados. HTTP PostgreSQL real en ambos targets: cinco pedidos, tres concurrentes, rollback íntegro con cuatro altas de detalle observadas antes del fallo. Crédito omitido. TPC-C 4/5 transacciones lógicas acotadas; cinco sistemas 3/5, S31 abierto. Delivery es el siguiente gate.

**Delivery, integración candidata:** nuevo kind TypeSpec/IR/Passport, encolado 202 y worker persistente SERIALIZABLE en ambos targets; contrato separado de cinco transacciones. Pendientes compilación y prueba HTTP/BD real; aceptación global 3/5 sin cambio.

**Delivery verificado:** PR #362 integrado, candidato `dffc8e12`, merge `3e473d4a69b4a317a3d0168d43bd4b3c625cfc41`; Quality 49390637287, Research 49390637438 e Integration 49390637445 aprobados. Los dos targets ejecutaron Delivery HTTP/BD real, reinicio persistente, dos trabajos concurrentes, rollback y tres intentos fallidos, con regresiones Payment/New-Order y worker diferido aprobadas. TPC-C 5/5 transacciones lógicas acotadas; todavía no aceptación completa TPC-C (carga conjunta, restricciones físicas, terminales y auditoría), ni S31. Cinco sistemas 3/5 en alcance individual previamente definido. Se habilita el siguiente incremento de iTrust2.
