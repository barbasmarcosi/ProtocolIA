# ProtocolIA · Roadmap de generalización

**Corte del 12 de diciembre de 2026 · [motor f2613a3](https://github.com/barbasmarcosi/ProtocolIA/commit/f2613a355b3f4b8d466eb3b4c472406577e35850) · S20 integrado · 0 de 5 sistemas completos aprobados.**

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

### Punto de continuación (14 de diciembre de 2026)

CoffeeMaker: aprobación individual 30/30 por destino en main (run 49203624118). WolfScheduler: 28/28 por destino en el candidato compuesto del PR #339 ([run 49208666097](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49208666097), merge SHA `f765497d993ac176de6741c817d041070892d4d8`), con 18 criterios API, 10 criterios navegador y composición PostgreSQL. Los dos criterios de archivo usan inyección controlada de errores y operaciones reales FileReader/OPFS/descarga; no verifican las ventanas nativas del SO. La pila se originó antes del refuerzo de UC4 de CoffeeMaker (#336); por ello su 30/30 de CoffeeMaker no sustituye el resultado reforzado de main. Se incorpora íntegro ese refuerzo en el árbol conjunto. Se reemplaza la regresión completa como bloqueo cotidiano por la cobertura explícita de composición (ambos candidatos y prueba atómica), manteniendo la regresión completa semanal y de release según docs/CI.md. No afirmar integración ni aprobación colectiva S31 hasta completar las comprobaciones correspondientes.

1. **Integración de WolfScheduler.** Ejecutar la cobertura de composición sobre el árbol combinado de #337–339 y main; conservar la revisión nativa de archivos y la regresión completa como evidencia separada de release.
2. **RealWorld: S26–S27.** Identidad y autorización contextual, envoltorios, errores y operaciones exactas sobre perfiles, artículos, comentarios, seguidores y favoritos; preservar la revisión fijada y las pruebas originales Hurl/Playwright.
3. **TPC-C / iTrust2.** Completar selección de conjuntos, mutaciones masivas y transacciones restantes, identidad y políticas por actor. Cerrar S30–S32 sin sustituir el SHA común.

Reproducción por hito: los comandos están en cada `S2x.md`; cada probador construye apps nuevas con `npm run app:build -- <ejemplo> --target <destino> --out <dir> --passport` y corre `node scripts/vnext/probe-*.mjs <dir> <destino>`. En WSL, `/tmp` es un tmpfs chico: usar otro directorio para las salidas. Los jobs de seguridad del CI corren `tests/research/*.test.mjs`, que `check:vnext` no incluye; correrlos localmente. Si la etiqueta `ci:full` no llega al evento de apertura del PR, despachar `integration.yml` con `full: true` sobre el SHA exacto.

## 3. Tablero de los cinco sistemas

| Sistema | Contrato de referencia | Qué falta para aprobar |
|---|---|---|
| CoffeeMaker | 14 operaciones vinculadas. [30 grupos](../../experiments/five-system-holdout/coffee-acceptance.json), 23 API y 7 navegador | Aprobación individual 30/30 en ambos destinos sobre `588a78b4` ([evidencia](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49203624118)), con API congelada y pruebas de navegador S29 reforzadas según la rúbrica; no sustituye el cierre colectivo S31 |
| WolfScheduler | [28 grupos](../../experiments/five-system-holdout/wolf-acceptance.json), 18 API y 10 navegador | 28/28 automatizados en ambos destinos, candidato #339 ([evidencia](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49208666097)); revisión nativa de archivos y regresión amplia pendientes; todavía no integrado en main |
| RealWorld | 19 rutas. 15 sin vincular. Las otras 4 todavía fallan juntas por el formato de respuesta en ambos adaptadores | Autenticación, perfiles, artículos, comentarios, relaciones, respuestas y errores exactos. Ejecutar las pruebas externas fijadas y las de navegador |
| iTrust2 | Registro parcial de 7 operaciones. El ejemplo de turnos original se rechaza. La variante explícita genera 5 operaciones | Inventariar y verificar UC1–UC14, requisitos globales y pruebas originales. Resolver restricciones de identidad, privacidad y plataforma |
| TPC-C | 9 entidades lógicas. Order-Status (2.6) vinculada en el candidato `tpcc-order-status` (S27); 4 transacciones sin vincular. Stock condicional y pago local son pruebas separadas | Modelo íntegro, selección y efectos de las cinco transacciones, terminales, atomicidad, aislamiento, durabilidad, carga y demás cláusulas aplicables |

Las **24 operaciones sin vincular** provienen de tres contratos. No incluyen la traducción incompleta de iTrust2 ni miden todos los requisitos pendientes. El error de nueve recursos de TPC-C apareció después de aislar todas las transacciones. Quitar ese límite por sí solo no implementaría ninguna.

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
| S32 · Sexto sistema sin exposición previa | Candidato congelado y resultados S31 documentados | Fijar criterios de selección antes de conocer los requisitos. Elegir una fuente externa nueva, registrar su versión y traducir sin cambios al motor. Medir la primera ejecución, congelar el resultado y separar cualquier mejora posterior. Si S31 sigue incompleto, identificar la prueba como exploratoria |

### Registro de las 24 traducciones pendientes

Cada operación tiene un grupo principal para evitar doble conteo. Las dependencias cruzadas siguen vigentes.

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
