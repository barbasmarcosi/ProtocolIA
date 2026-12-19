# ProtocolIA — candidato de release del roadmap definitivo F1–F4, 2026-12-19

**Estado:** RC técnico / OWNER_ACCEPTANCE_PENDING. No es una etiqueta nueva, no
modifica `v1.0.0` y no certifica producción. La aceptación humana de GastroApp,
la etiqueta y el uso productivo son decisiones del propietario.

## Obtener exactamente la fuente probada

El commit del candidato es `56c3f04a5e195037d178fcf59362cb26b4ede43b` en `main` (PR #454). Su código de producto
es el de `df6cad9` (PR #452): #453 corrige una sonda de la regresión y #454 da
más tiempo a un trabajo de la CI completa. Los cambios de documentación
posteriores no cambian su código. No usar el `main`
móvil como si fuera una versión fijada.

```sh
git clone https://github.com/barbasmarcosi/ProtocolIA.git protocolia
cd protocolia
git checkout --detach 56c3f04a5e195037d178fcf59362cb26b4ede43b
npm run app:doctor -- --target nestjs
npm ci
npm run check:vnext
npm run app:build -- examples/vnext/workshop-itemized-guard --target nestjs --out /tmp/protocolia-nest --passport
npm run app:test -- /tmp/protocolia-nest
```

Elegir un directorio de salida nuevo y vacío. Para Spring, usar `modular-spring`
en doctor y en build, con otro directorio. Requiere Node 24, npm y Docker
Compose; Spring además Java 21 y Maven. `app:test` usa una base desechable.

## Qué agrega esta etapa

| Fase | Capacidad (ambos targets salvo que se diga) | Testigos |
| --- | --- | --- |
| F1 (#438) | Un comportamiento canónico con dos perfiles de transporte declarados; chequeo de capacidad por target antes de emitir: un contrato que un target rechaza no compila. | `binding-canonical`, `binding-declared`, GEN-7 |
| F2 (#439–#445) | Nombrar una fila exige poder escribirla; acceso por registro a cuentas y grupos (read < write < admin) y por relación; jerarquías con herencia, ciclos y profundidad rechazados; consultas componibles (AND/OR, listas, orden del llamante); vínculos con inversa; lotes atómicos de hasta 100; bloqueo de escritura, abandono de permiso, nivel del llamante, sellos de tiempo y listas de cuentas. | `board-cards`, `shared-gardens`, `shared-folders`, `shared-tickets`, `linked-notes`, `errand-board`, `team-projects` |
| F3 (#446) | Extensión declarada: cálculo puro tipado implementado por el propietario por target, validado por la capa generada, conservado en la evolución y marcado como extendido en el Passport. | `product-labels` |
| F4.A (#447) | Aceptación S33-R R01–R11 (casos 1–28) por HTTP, PostgreSQL, navegador y regeneración determinista. | `team-projects` ([aceptación](../vnext/s33r/ACCEPTANCE.md)) |
| F4 (#448–#451) | Niveles de lectura y de acceso por campo, documentos con renglones, derivaciones y reglas calculadas por el servidor, recálculo; pantallas para estos registros; ensayos desechables con cuentas; S061: una fila pública nombra a otra solo con autoridad de escritura. | `studio-bookings`, `print-quotes`, `pin-wall` |
| F4.C (#452) | Dependencias de las aplicaciones generadas actualizadas (ver Seguridad). | todos |

**Nativo y extendido.** Todo lo anterior es generación nativa salvo F3, que es
una extensión del propietario y figura así en `protocolia-build.json` y en el
Passport. GastroApp no usa extensiones.

## GastroApp

Aplicación del propietario, en su repositorio privado, generada desde sus
requisitos con el alcance que aprobó el 2026-12-18. Sobre `df6cad9`, en NestJS
y en Spring, pasan sus sondas: cinco grupos funcionales por HTTP y PostgreSQL,
cada flujo desde las pantallas con teclado y en un teléfono de 390 px, la
evolución con datos guardados (un cambio que rompe se rechaza sin tocar nada)
y la recuperación aislada (un cambio que los datos no admiten falla en el
ensayo y la base viva queda igual; la versión anterior se recupera de una
caída inyectada con las mismas filas). Tiene README de operación local,
Passport, decisiones y trazabilidad requisito → contrato → prueba.

Pendiente del propietario: recorrer los flujos con uso real y aceptarla, y
elegir el target de uso diario (la propuesta es NestJS, que en estas corridas
construyó y arrancó más rápido). La automatización no reemplaza esa decisión.

## Regresión y evidencia por SHA

- Regresión completa sobre `56c3f04` (corrida [50456754483](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/50456754483)): sus 107 trabajos pasaron. En el primer intento, `cocome-cocome-scoped-cash` y `evolution-version-aware-cli` en Spring se cayeron antes de probar nada porque Docker Hub respondió 502 al bajar `eclipse-temurin:21-jre`; su único reintento pasó. El trabajo semántico completo tardó 45 minutos en NestJS y 52 en Spring.
- Regresión completa sobre `df6cad9` (corrida
  [50451290674](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/50451290674)):
  95 de 107 pasaron. Las fallas mostraron dos problemas de las pruebas, no del
  producto: la sonda de duración de cocome esperaba que el compilador aceptara
  un contrato que, desde F1, ya rechaza (corregida en #453; el trabajo completo
  pasa en ambos targets), y los dos trabajos semánticos superaron su límite de
  50 minutos al sumar los testigos de F1–F4 (ahora 75 en corridas completas,
  #454). Un tercer trabajo falló al descargar de Maven Central.
- Blog (S32), contrato de la corrida 3, sobre `df6cad9`: 41 de 85 escenarios
  comparables coinciden en cada target (15 defectos del oráculo, M4 92/100),
  igual que antes. Con el contrato corregido de S061 (`@reference("Album",
  "cascade", "write")`), S061 se rechaza con 403 en ambos targets y es el único
  escenario que cambia. No se busca 85/85.
- S31: los testigos siguen pasando en ambos targets dentro de la regresión; no
  son cinco sistemas completos aceptados.
- GEN-9 / S33 (Vikunja) sigue FAIL tal como quedó registrado; nada de esta
  etapa lo recalifica.

## Reproducibilidad

Desde un clon nuevo de `df6cad9`: `npm ci` y `npm run check:vnext` pasan
(859/859 y el gauge de TypeSpec). Dos builds seguidos de `course-catalog`,
`pin-wall`, `print-quotes` y `workshop-itemized-guard` dieron, en cada target,
fuentes idénticas byte a byte (sin `target/` ni `node_modules/`); el IR del
taller conserva el hash `64642e18…`. El jar de Spring no es idéntico entre
builds porque lleva marcas de tiempo.

## Seguridad y dependencias

- Aplicaciones generadas: antes de #452, `npm audit` sobre una app NestJS
  informaba 6 avisos (4 altos: multer y path-to-regexp, negación de servicio)
  y sobre su UI 1 crítico de vite (servidor de desarrollo expuesto; la app solo
  ejecuta `vite build`). Con `@nestjs/*` 11.2.14 y vite 8.3.8 informa 0 en las
  dos. Spring pasa de Boot 4.1.1 a 4.1.4 (Framework 7.0.12, Security 7.1.4,
  Tomcat 11.0.30, Jackson 3.1.9, driver PostgreSQL 42.7.15). Las dependencias
  Java no se contrastaron con una base de avisos: no fue accesible desde el
  entorno de esta etapa.
- Toolchain: `npm audit` del workspace sigue en 7 avisos (3 altos, 4
  moderados) en dependencias de desarrollo de TypeSpec 1.17.0 (`tar`,
  `undici`, `semver`, `fast-uri`, `@scalar/*`); corren en la máquina que
  genera y no viajan en las aplicaciones. Pasar a `@typespec/compiler` 1.19.0
  sigue en el [backlog](../vnext/BACKLOG.md).
- Ninguna suite de seguridad, integridad o persistencia se quitó ni se
  debilitó. No hay prueba de penetración ni revisión independiente.

## Limitaciones

- No hay corte, reversión ni alta disponibilidad de producción.
- Etapas humanas pendientes: aceptación de GastroApp, revisión con lector de
  pantalla y autorización de despliegue.
- La generalización a sistemas no vistos no está resuelta: Blog 41/85, S31 no
  5/5, GEN-9 FAIL.
- Lo diferido está en el [backlog](../vnext/BACKLOG.md).
