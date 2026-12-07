# Informe: Plan de Scanners de Seguridad — EntradasYa v1

Fecha: 2026-12-07
Repo: https://github.com/JDiegoPaxi/dockerfile-optimizado
Estado: documento de análisis e historial (sin implementación aún)

## 1. Objetivo

Agregar 3 scanners de seguridad, ninguno de la lista prohibida
(hadolint, gitleaks, semgrep, trivy, grype, docker scout, docker scout quickview):

- 1 scan para código.
- 1 scan para Dockerfile.
- 1 scan para imágenes.
- Cada scan corre en su propio pipeline y detiene el flujo si hay un error de seguridad.

Decisiones del usuario (2026-12-07): plataforma GitHub Actions,
política de bloqueo total (cualquier hallazgo falla el pipeline),
herramientas sin registro ni tokens.

## 2. Estado actual del proyecto

- 8 servicios Node.js: `frontend/web` + `backend/{auth, events, orders,
  payments, tickets, notifications, checkin}`.
- Cada servicio tiene `Dockerfile` (v1, `node:22-alpine`) y
  `Dockerfile.optimized` (v2: multi-stage, final `scratch`, usuario 65532,
  HEALTHCHECK con `fetch` de Node).
- Orquestación local: `build-images.ps1`, `run-v2.ps1`, `start-all.js`.
- Documentación existente: `README.md`, `BITACORA.md`, `OPTIMIZACION.md`.
- No existe `.github/workflows/` ni `.gitlab-ci.yml`: no hay pipelines.
- No hay suite de tests ni linter configurado.
- Máquina local: Node.js y npm disponibles; Docker y gh CLI no instalados.

## 3. Scanners propuestos

| Objetivo | Scanner | Acción / imagen | Motivo |
|---|---|---|---|
| Código JS (SAST) | GitHub CodeQL | `github/codeql-action/*` | Nativo de GitHub, sin token, reglas `security-extended` para JavaScript. |
| Dockerfile (IaC) | Checkov (Bridgecrew) | `bridgecrewio/checkov-action@v12` | Sin token, framework `dockerfile` sobre los 8 `Dockerfile*`. |
| Imagen (CIS + malas prácticas) | Dockle (Goodwithtech) | `erzz/dockle-action@v1` | Sin token, evalúa la imagen construida (usuario root, secrets, distroless). |

Ninguno pertenece a la lista prohibida. Los tres fallan con código distinto
de cero ante hallazgos, lo que detiene su pipeline.

## 4. Diseño de pipelines (uno por scan)

```
.github/workflows/
├── codeql.yml              # SAST código JS (push + pull_request + schedule semanal)
├── checkov-dockerfile.yml  # IaC sobre Dockerfile y Dockerfile.optimized
└── dockle-image.yml        # build de imagen CI + escaneo Dockle
```

- `codeql.yml`: `permissions: security-events: write`, lenguaje `javascript`,
  consultas `security-extended`. Falla si CodeQL reporta alertas High/Critical
  (configurable a cualquier severidad).
- `checkov-dockerfile.yml`: `directory: .`, `framework: dockerfile`,
  `soft_fail: false`, `output_format: cli,sarif` con subida a
  GitHub Code Scanning (permiso `security-events: write`).
- `dockle-image.yml`: construye `entradasya/auth:ci` con Buildx desde
  `backend/auth/Dockerfile.optimized` y corre Dockle con
  `exit-code: 1`, `exit-level: WARN`, `accept-filenames` según falsos positivos.

Bloqueo real del flujo: además del `exit 1`, proteger la rama `main`
(Settings → Branches → Require status checks) exigiendo los checks.
Sin esa regla, un pipeline rojo avisa pero no impide el merge.

## 4b. Decisión adoptada (2026-12-07): un solo pipeline secuencial

Aclaración del usuario: el ejemplo de referencia usa 1 pipeline por servicio
con stages en orden (scan repo → dockerScan → dockerBuild → scan image),
donde un fallo detiene las etapas siguientes.

Como este proyecto es un monorepo (8 servicios en un solo repo), se adopta:

- **Un solo workflow `ci-security.yml`** con stages secuenciales:
  `code-scan → dockerfile-scan → build → image-scan`.
- La matriz del workflow repite build y scans sobre los 8 servicios,
  equivaliendo a "1 pipeline por servicio" sin dividir el repo.
- El bloqueo es automático por orden secuencial: si `code-scan` o
  `dockerfile-scan` fallan, no se construye ni se escanea la imagen.

Esta decisión sustituye el diseño inicial de 3 workflows en paralelo
(punto 4), que queda como alternativa descartada por bloqueo más débil.

## 5. Paso a paso pendiente (historial de ejecución)

1. Instalar Docker Desktop (obligatorio para build + Dockle local) y,
   opcionalmente, gh CLI.
2. Verificar baseline: `npm install --omit=dev` y
   `docker build -f backend/auth/Dockerfile.optimized -t entradasya/auth:2.0`.
3. Crear los 3 archivos `.yml` del punto 4.
4. Endurecer umbrales (fail-on HIGH/CRITICAL vs. cualquier hallazgo) y lista
   de `accept-filenames` de Dockle tras la primera corrida.
5. Probar en local: `npm audit`, `checkov -d . --framework dockerfile`,
   `dockle entradasya/auth:2.0 --exit-code 1`.
6. Push, revisión en pestaña Actions, prueba de fallo forzado
   (p. ej. `USER root` temporal) y confirmación de que cada pipeline se detiene.
7. Activar la protección de rama `main` con los 3 checks obligatorios.

## 6. Riesgos y notas

- Las imágenes finales son `scratch` sin shell: algunos checks de Dockle
  (healthcheck, etiqueta, tag) pueden dar falsos positivos; se calibran con
  `accept-filenames` o `.dockleignore`, sin bajar el `exit-level`.
- CodeQL en `schedule` semanal mantiene las reglas actualizadas sin costo.
- Si a futuro se exige CVE de paquetes del SO, Dockle cubre superficie CIS
  pero no es un CVE-feed completo; la alternativa sin token sería OSV-Scanner,
  fuera del alcance de este plan inicial.

  7. Bitácora de ejecución (2026-12-07)

  • Decisión: no dividir por servicio (1 repo por servicio descartado); el punto 4b (matriz sobre 8 servicios en 1 workflow) ya cubre    "1 pipeline por servicio".
  • Acordado: empezar desde el paso 1 del punto 5 y anotar avances aquí.
  • Paso 1 en curso: instalar Docker Desktop (obligatorio) y gh CLI (opcional), luego pegar salida de docker --version, docker ps,
    gh --version, node --version; npm --version. Baseline local verificado: Node v24.22.0, npm 11.19.1 (2026-12-07).
  • Paso 1 (2026-12-07): usuario instaló Docker Desktop. Verificado `docker --version` → 29.10.1. Pendiente: abrir Docker Desktop (daemon apagado: `docker ps` da error de pipe docker_engine) y pegar `docker ps`, `gh --version`. gh CLI sigue sin instalar (opcional).
  • Paso 1 completado (2026-12-07): Docker Desktop en Running, `docker ps` responde sin error (sin contenedores). Paso 2 en curso: baseline local. `npm install --omit=dev` en backend/auth OK (0 vulnerabilidades). Bloqueo: `docker build` falla con Access denied en `C:\Users\wilfr\.docker` (carpeta de admin, Docker la creó con otro usuario). Mi terminal (sandbox) no puede escribir en `.docker` ni usar buildx; `docker ps` sí funciona en terminal del usuario. Se delega el build al usuario.
  • Paso 2 completado (2026-12-07): usuario construyó `entradasya/auth:2.0` desde `backend/auth/Dockerfile.optimized` (export OK). Paso 3 en curso: crear `.github/workflows/ci-security.yml`.
  • Verificación extra (2026-12-07): usuario construyó `entradasya/web:2.0` y corre healthy; `curl /health` → `{"status":"ok","service":"web"}`. Hay contenedores duplicados (`trusting_meninsky`, `ecstatic_noyce`, `sad_poitras`) pendientes de limpieza.
  • Paso 3 completado (2026-12-07): creado `.github/workflows/ci-security.yml` (CodeQL security-extended → Checkov dockerfile soft_fail:false → build matriz 8 servicios → Dockle exit-level WARN). Paso 4 en curso: calibrar umbrales tras primera corrida.
  • Paso 5 parcial (2026-12-07): `npm audit` en backend/auth → 0 vulnerabilidades. Instalación de Checkov por pip cancelada (muy pesada, cientos de MB); se usa imagen Docker `bridgecrew/checkov` en su lugar (mismo motor, válida como prueba local).
  • Checkov local (2026-12-07): `Passed checks: 823, Failed checks: 8`. Calibración pospuesta por decisión del usuario (2026-12-07): el objetivo es usar los scans como experiencia, no corregir hallazgos aún. Los 8 FAILED quedan registrados sin accionar.
  • Dockle local (2026-12-07): `entradasya/auth:2.0` → exit 0 (pasa en nivel WARN; solo INFO de content-trust y SKIP por ser scratch sin /etc/passwd).
  • ESLint+security demo local (2026-12-07): `backend/auth` → 0 problemas (exit 0). Config temporal `backend/auth/eslint.demo.cjs` pendiente de borrar (usuario decidió conservarlo).
  • Paso 6 en curso (2026-12-07): commit `acfab2d` creado (workflow + informe + eslint.demo). Push bloqueado superado: usuario autenticó e hizo push a main (2026-12-07). Run 1 en Actions (2026-12-07): CodeQL analiza bien (11 JS + 1 HTML + 1 workflow) pero falla al subir (repo privado sin GHAS; code scanning solo gratis en públicos).
  • Decisión (2026-12-07): CodeQL descartado; code-scan pasa a ESLint + eslint-plugin-security en Actions (sin token, sin code scanning, exit 1 ante hallazgos). SARIF de Checkov pasa a artefacto en vez de code scanning.
  • Checkov por archivo (2026-12-07): `backend/auth/Dockerfile.optimized` → 63 passed, 0 failed.
  • Limpieza (2026-12-07): eliminadas ~30 carpetas temporales `pip-*` (restos del pip install cancelado), `.docker-config/` y archivo `.docker-configdocker`.
