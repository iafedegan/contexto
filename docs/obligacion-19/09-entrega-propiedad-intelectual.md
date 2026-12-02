---
codigo: CG-DOC-09
titulo: Entrega de la propiedad intelectual del producto
subtitulo: Acta de transferencia de derechos patrimoniales del software CONtexto Ganadero, inventario de lo entregado y rutas de despliegue
version: 1.0
audiencia: Supervisor del contrato, área jurídica, oficial de seguridad y equipo técnico de FEDEGÁN
fuente: Repositorio de código (rama main, commit ead706a), configuración de Vercel (vercel.json), flujos de GitHub Actions y .env.example, a la fecha de emisión
---

# 1. Objeto

Este documento deja constancia de la **entrega a FEDEGÁN de la propiedad intelectual** del producto de software «CONtexto Ganadero» (portal de noticias, panel editorial, asistente de IA y servicios asociados), desarrollado por EL CONTRATISTA en ejecución del contrato de modernización (obligaciones 19 y 20). Contiene:

1. La declaración de **cesión de derechos patrimoniales** y sus alcances.
2. El **inventario de los activos entregados** (código, base de datos, documentación, diseños, contenidos).
3. Los **componentes de terceros** que no se ceden porque se usan bajo licencia de código abierto.
4. Las **rutas de despliegue**: entornos, direcciones, procedimiento para desplegar, migrar, revertir y reconstruir el sistema desde cero.
5. El **acta firmable** de recibo.

No contiene credenciales: estas se entregan según CG-DOC-07.

# 2. Marco jurídico de referencia

- **Ley 23 de 1982** (derechos de autor) y **Ley 1915 de 2018**, que la modifica.
- **Decisión Andina 351 de 1993** (régimen común sobre derecho de autor y derechos conexos); el software se protege como obra literaria.
- **Decreto 1360 de 1989** (inscripción del soporte lógico en el Registro Nacional de Derecho de Autor).
- **Artículo 20 de la Ley 23 de 1982** (modificado por el art. 28 de la Ley 1450 de 2011): en obras creadas por encargo o en virtud de un contrato de prestación de servicios, los derechos patrimoniales se presumen transferidos al contratante en la medida necesaria para el ejercicio de sus actividades habituales; este documento hace **expresa y total** esa transferencia.

> Nota: este documento es un instrumento técnico-contractual. Su redacción final debe ser validada por el área jurídica de FEDEGÁN antes de su firma.

# 3. Declaración de cesión

EL CONTRATISTA **cede a FEDEGÁN, en forma total, exclusiva, sin límite territorial y por el término máximo de protección legal**, todos los derechos patrimoniales sobre las obras descritas en la sección 4, incluidos los derechos de:

| Derecho | Alcance |
|---|---|
| Reproducción | Copiar el código, la base de datos y la documentación en cualquier medio |
| Transformación | Modificar, adaptar, traducir, ampliar y crear obras derivadas |
| Distribución | Distribuir, licenciar o ceder a terceros, a título gratuito u oneroso |
| Comunicación pública | Poner el sistema en línea, en cualquier dominio o plataforma |
| Explotación comercial | Usar el producto en cualquier actividad, incluida la publicidad y la integración con la SuperApp |
| Inscripción | Registrar el software a su nombre ante la Dirección Nacional de Derecho de Autor |

**Condiciones:**

1. **Derechos morales.** Los derechos morales de los autores (paternidad e integridad) son irrenunciables por ley; los autores se obligan a **no ejercerlos de forma que impida** la explotación, modificación o mantenimiento del software por FEDEGÁN o por terceros que esta designe.
2. **Exclusividad.** EL CONTRATISTA no conservará, licenciará ni reutilizará el código específico de este producto para terceros. Puede seguir usando su conocimiento general, técnicas y herramientas genéricas que no sean parte identificable del producto.
3. **Contenidos.** Las notas, imágenes, videos y datos del portal (incluidas las ~51.500 notas migradas del sitio anterior) **son y siguen siendo de FEDEGÁN**; la cesión no les aplica porque nunca fueron del contratista.
4. **Contenido generado por IA.** Los textos que los módulos de IA producen a instancia de FEDEGÁN se consideran de FEDEGÁN, sujetos a los términos de cada proveedor de IA (sección 5.2) y a la revisión editorial obligatoria descrita en CG-DOC-03.
5. **Garantía de originalidad.** EL CONTRATISTA declara que el código propio es original, que no infringe derechos de terceros y que los componentes ajenos se usan conforme a sus licencias (sección 5). Responderá frente a reclamaciones de terceros por infracciones imputables a su aporte.
6. **Sin regalías.** La cesión está comprendida en el valor del contrato; no genera pagos adicionales.

# 4. Inventario de los activos cedidos

## 4.1 Código fuente

| Atributo | Valor |
|---|---|
| Repositorio | GitHub `iafedegan/contexto` (rama `main`) |
| Commit de referencia de la entrega | `ead706a` (02/12/2026) — «Bitácora de notas borradas» |
| Historial | 1.042 commits desde el 07/09/2026; se entrega completo |
| Tamaño | ~96.000 líneas de TypeScript/TSX en `src/` |
| Lenguaje y marco | TypeScript, Next.js 16 (App Router), React 19 |
| Organización | 12 módulos de dominio con grafo de dependencias verificable (`scripts/modulos.config.json`, CG-DOC-01) |
| Pruebas | Pruebas unitarias, de integración y de humo (`npm test`, `npm run smoke`) |

**Huella del código entregado.** Para comprobar que FEDEGÁN recibe exactamente lo inventariado:

```
git clone <repositorio> && cd contexto
git checkout ead706a
git archive --format=tar ead706a | shasum -a 256
```

El resultado se anota en el acta (sección 8).

## 4.2 Base de datos

- Esquema completo (`src/db/schema.ts`) y migraciones numeradas en `drizzle/` (idempotentes).
- Scripts manuales de extensiones e índices (`drizzle/manual/`).
- Diccionario de datos (CG-DOC-02, generado con `npm run docs:bd`).
- Scripts de migración del sitio anterior (`scripts/migracion/`) y su informe de validación.

## 4.3 Documentación

| Código | Documento |
|---|---|
| CG-DOC-00 | Índice maestro y matriz de trazabilidad |
| CG-DOC-01 | Documentación técnica del software |
| CG-DOC-02 | Documentación de la base de datos |
| CG-DOC-03 | Manual editorial |
| CG-DOC-04 | Manual de administración |
| CG-DOC-05 | Seguridad de la información y matriz de controles |
| CG-DOC-06 | Operación, continuidad y recuperación |
| CG-DOC-07 | Inventario de cuentas y credenciales, y acta de entrega |
| CG-DOC-08 | Plan de capacitación diferenciada |
| CG-DOC-09 | Entrega de la propiedad intelectual (este documento) |
| Anexos | E-01 Diagnóstico y arquitectura, E-02 Prototipos, informe de accesibilidad, Core Web Vitals, migración, corte de dominio, integración SuperApp, consejo de redacción |

## 4.4 Diseño y marca del producto

- Sistema visual del portal (estilos, componentes, plantillas de portada y de sección, constructor de páginas).
- Prototipos E-02 (escritorio y celular, 14 pantallas).
- Íconos, logotipo generado y mapas (`scripts/generar-logo.ts`, `scripts/generar-mapa*.mjs`).
- Las marcas «CONtexto Ganadero» y «FEDEGÁN» son de FEDEGÁN y no hacen parte de la cesión.

## 4.5 Interfaces de programación

- API pública versionada `/api/v1/*` con especificación OpenAPI en `/api/openapi.json` y documentación en `/api-docs`.
- Integración con la SuperApp de FEDEGÁN (`/superapp/launch`, `/api/superapp/sesion`).

# 5. Componentes de terceros (no se ceden)

## 5.1 Bibliotecas de código abierto

El producto depende de bibliotecas libres. **Su propiedad sigue siendo de sus autores**; FEDEGÁN las usa bajo sus licencias, todas compatibles con uso comercial y con mantener cerrado el código propio.

| Paquete | Versión | Licencia |
|---|---|---|
| `next` | 16.4.6 | MIT |
| `react`, `react-dom` | 19.2.8 | MIT |
| `ai`, `@ai-sdk/anthropic`, `@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/react` | 7.x / 4.x | Apache-2.0 |
| `next-auth` | 5.0.0-beta.32 | ISC |
| `@auth/drizzle-adapter` | 1.11.3 | ISC |
| `drizzle-orm` | 0.45.2 | Apache-2.0 |
| `@electric-sql/pglite` | 0.2.17 | Apache-2.0 |
| `pg` | 8.23.1 | MIT |
| `postgres` | 3.4.9 | Unlicense |
| `@simplewebauthn/browser`, `@simplewebauthn/server` | 9.0.x | MIT |
| `@vercel/functions` | 3.10.5 | Apache-2.0 |
| `inngest` | 4.26.2 | Apache-2.0 |
| `bcryptjs` | 3.0.3 | BSD-3-Clause |
| `otplib` | 13.5.0 | MIT |
| `sanitize-html` | 2.18.1 | MIT |
| `sharp` | 0.35.5 | Apache-2.0 (libvips: LGPL-3.0, enlazada dinámicamente) |
| `web-push` | 3.6.7 | MPL-2.0 |
| `zod` | 4.6.7 | MIT |
| `framer-motion` | 13.4.3 | MIT |
| `lucide-react` | 1.42.0 | ISC |
| `date-fns` | 4.4.0 | MIT |
| `qrcode` | 1.5.4 | MIT |
| `clsx`, `tailwind-merge`, `class-variance-authority`, `server-only` | — | MIT / Apache-2.0 |

**Obligaciones que generan:** conservar los avisos de licencia (ya están en `node_modules` y en `package-lock.json`). Las licencias **MPL-2.0** (`web-push`) y **LGPL-3.0** (libvips) solo obligan a publicar cambios hechos *a esas bibliotecas*, no al código propio. No hay componentes GPL/AGPL que contaminen el producto. Inventario completo y reproducible: `npx license-checker --production --summary`.

## 5.2 Servicios en la nube

Vercel, Supabase, GitHub, Google Gemini (y opcionalmente Anthropic y OpenAI), Resend, Cloudflare Turnstile, Google Analytics/Tag Manager, Telegram e Inngest se usan **bajo los términos de cada proveedor y a nombre del titular de la cuenta**. No se ceden: se **transfiere la titularidad de las cuentas** según CG-DOC-07.

# 6. Rutas de despliegue

## 6.1 Mapa de entornos

| Entorno | Dónde corre | Dirección | Base de datos | Cuándo se actualiza |
|---|---|---|---|---|
| **Local** | Equipo del desarrollador | `http://localhost:3000` | PGlite embebido (sin `DATABASE_URL`), sembrado automáticamente | `npm run dev` |
| **Integración continua** | GitHub Actions (`.github/workflows/ci.yml`) | — (sitio temporal en el puerto 3999) | PGlite en memoria | Cada `push` a `main` y cada pull request |
| **Vista previa** | Vercel (Preview) | `contexto-<hash>-<equipo>.vercel.app` | La configurada para Preview | Solo si el commit lleva `[desplegar]` |
| **Producción (actual)** | Vercel, región `cle1` (Cleveland, EE. UU.) | `https://contexto-olive.vercel.app` | Supabase `CONTEXTOPRO` (`cguzwzffmzxubfruulem`) con pooler | Commit en `main` con `[desplegar]` |
| **Producción (destino)** | Vercel, mismo proyecto | `https://www.contextoganadero.com` | Supabase | Tras el corte de dominio (sección 6.6) |
| **Medios** | Supabase Storage, bucket público `media` | `https://cguzwzffmzxubfruulem.supabase.co/storage/v1/object/public/media/…` | — | Al subir desde el panel |

## 6.2 Flujo de un cambio hasta producción

```
Desarrollador ──git push──▶ GitHub iafedegan/contexto (main)
                               │
                               ├─▶ GitHub Actions «CI»: audit → lint → typecheck → test → build → prueba de humo
                               │
                               └─▶ Vercel (Ignored Build Step)
                                     ├─ mensaje SIN [desplegar] → no compila; el cambio espera al próximo despliegue
                                     └─ mensaje CON [desplegar] → next build → despliegue → alias de producción
```

Pasos:

1. Validar en local: `npm run lint && npm run typecheck && npm test && npm run build`.
2. Si hay cambios de base de datos, aplicar primero la migración (sección 6.4).
3. Hacer commit en `main`. Para publicar, el mensaje debe incluir **`[desplegar]`**. Agrupar cambios: cada despliegue vacía la caché ISR y los rastreadores la vuelven a llenar (~100.000 direcciones), que es el principal costo de Vercel (tope operativo de 200 USD/mes). Recomendado: un despliegue por semana.
4. Verificar en Vercel → *Deployments* que el despliegue terminó en «Ready» y revisar `https://<dominio>/api/health`.

## 6.3 Tareas programadas

| Ruta | Programación | Origen | Para qué |
|---|---|---|---|
| `/api/cron/publish-scheduled?solo=programados` | cada 5 min | Vercel Cron y GitHub Actions (`programados.yml`) | Publicar notas y boletines programados |
| `/api/cron/publish-scheduled` | diario 11:00 UTC | Vercel Cron | Pasada completa diaria (limpiezas, retención) |
| `/api/cron/vectorizar` | minuto 17 de cada hora | Vercel Cron | Embeddings para el asistente y relacionadas |
| `/api/cron/en-vivo` | cada 5 min | Vercel Cron | Estado de transmisiones en vivo |
| `/api/cron/sync-market-data` | a demanda | — | Cotizaciones del cintillo |
| `/api/cron/sync-archive` | a demanda (Inngest) | — | Archivo histórico (se retira tras el corte) |

Todas exigen `Authorization: Bearer $CRON_SECRET`. El flujo de GitHub requiere los secretos de repositorio `CRON_SECRET` (igual al de Vercel) y `SITE_URL`.

## 6.4 Base de datos: migraciones

1. Editar `src/db/schema.ts`.
2. `npm run db:generate` → revisar el SQL en `drizzle/` (cada sentencia idempotente: `IF NOT EXISTS`).
3. En producción, **aplicar el SQL a mano** en Supabase → *SQL Editor* (o `npm run db:migrate` con `DATABASE_URL` apuntando a producción).
4. Índices o extensiones que drizzle-kit no emite: `drizzle/manual/00_pre_extensions.sql` y `99_post_indexes.sql`.
5. Instalación nueva desde cero: `npm run db:setup` (extensiones → migraciones → índices → datos semilla).

## 6.5 Variables de entorno de producción

Se configuran en Vercel → *Settings → Environment Variables* (los valores, en la bóveda de CG-DOC-07):

- **Obligatorias:** `DATABASE_URL`, `DATABASE_URL_POOLED`, `AUTH_SECRET`, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- **Funcionales:** `GOOGLE_GENERATIVE_AI_API_KEY` (o `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`), `REVALIDATE_SECRET`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `RESEND_API_KEY`, `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_GA4_ID`, `NEXT_PUBLIC_GTM_ID`.
- **SuperApp:** `SUPERAPP_API_BASE_URL`, `SUPERAPP_RECEIVER_CREDENTIAL`, `SUPERAPP_SCHEMA_VERSION`, `SUPERAPP_AUDIENCE`.
- La plantilla comentada completa está en `.env.example`. Las variables `NEXT_PUBLIC_*` se fijan al compilar: cambiarlas exige volver a desplegar.

## 6.6 Corte de dominio a www.contextoganadero.com

Resumen (detalle en `docs/corte-de-dominio.md`):

1. 24–48 h antes: bajar el TTL del registro `www` a 300 s en Cloudflare.
2. Vercel → *Settings → Domains*: añadir `www.contextoganadero.com` (y el dominio raíz con redirección a `www`).
3. Cambiar `NEXT_PUBLIC_SITE_URL=https://www.contextoganadero.com`, añadir `contexto-olive.vercel.app` a `PASSKEY_ALLOWED_HOSTS` y volver a desplegar.
4. Cloudflare: apuntar `www` al destino que indique Vercel, inicialmente en modo «solo DNS».
5. Verificar portada, notas, redirecciones 301 de direcciones antiguas, buscador, asistente, panel con 2FA y boletín; enviar sitemaps en Search Console.
6. **Vuelta atrás:** restaurar el registro `www` anterior (minutos con TTL de 300 s).

## 6.7 Reversión de un despliegue

- **Rápida:** Vercel → *Deployments* → despliegue anterior en «Ready» → *Promote to Production* (o *Instant Rollback*). No requiere compilar.
- **Por código:** `git revert <commit>` y commit con `[desplegar]`.
- Si el despliegue incluyó una migración, revertir primero el código y evaluar la migración por separado (las migraciones son aditivas; no se borran columnas en caliente).

## 6.8 Reconstrucción total desde cero (otra cuenta u otro proveedor)

1. Crear proyecto Supabase (PostgreSQL 15+ con `pgvector`) y bucket público `media`.
2. Restaurar el respaldo de la base (o `npm run db:setup` para una instalación vacía) y subir el respaldo de imágenes obtenido con `npm run respaldo:imagenes`.
3. Importar el repositorio en un proyecto Vercel nuevo (marco: Next.js; comando `npm run build`; Node 22), configurar las variables de la sección 6.5 y el *Ignored Build Step* que exige `[desplegar]`.
4. Verificar que `vercel.json` registró los cron y configurar los secretos del flujo `programados.yml` en GitHub.
5. Ejecutar la prueba de humo (`npm run smoke`) contra la nueva dirección y luego el corte de dominio.

El procedimiento detallado de continuidad y sus tiempos objetivo están en CG-DOC-06.

## 6.9 Inventario de rutas de la aplicación

**Portal público:** `/`, `/[seccion]/[slug]` (redirección 301 de direcciones antiguas), `/articulo/[slug]`, `/categoria/[slug]`, `/autor/[slug]`, `/buscar`, `/asistente`, `/observatorio`, `/en-vivo`, `/boletin` (`/confirmar`, `/baja`), `/feeds`, `/contacto`, `/quienes-somos`, `/paute-con-nosotros`, `/preguntas-frecuentes`, `/accesibilidad`, `/derechos-de-autor`, `/politica-de-privacidad`, `/politica-de-cookies`, `/politica-de-ia`, `/politica-editorial`, `/terminos-y-condiciones`, `/offline`, `/api-docs`.

**Indexación y sindicación:** `/sitemap.xml`, `/sitemaps/[archivo]`, `/news-sitemap.xml`, `/feed.xml`, `/categoria/[slug]/feed.xml`, `/robots.txt`, `/og-imagen`, `/manifest.webmanifest`.

**Panel editorial (`/panel`, requiere sesión y 2FA):** `/panel/login`, `articulos` (y `[id]`, `borradas`, `vista-previa`), `pendientes`, `asignaciones`, `consejo` (y `[id]`), `borradores-ia`, `portada`, `paginas` (y `[id]`), `secciones`, `biblioteca`, `imagenes`, `newsletter` (y `[id]`), `en-vivo`, `avisos`, `mensajes`, `comentaristas`, `demanda`, `analitica` (y `informe`), `api`, `configuracion`. Vistas previas firmadas: `/vista-previa/[id]`, `/vista-portada`, `/vista-portada/[id]`, `/vista-portada/categoria/[slug]`.

**API:** pública versionada `/api/v1/articulos`, `/api/v1/articulos/[slug]`, `/api/v1/categorias`, `/api/v1/boletin/suscripcion`, `/api/openapi.json`; del navegador `/api/ultima-hora`, `/api/anuncios`, `/api/cintillo`, `/api/en-vivo`, `/api/lectura`, `/api/vista`, `/api/sugerencias`, `/api/assistant`, `/api/assistant/sugerencias`, `/api/push`, `/api/offline`, `/api/programadas`; internas `/api/auth/[...nextauth]`, `/api/revalidate`, `/api/inngest`, `/api/telegram/webhook`, `/api/csp-report`, `/api/boletin/baja`, `/api/boletin/exportar`, `/api/health`, `/api/cron/*` (sección 6.3); SuperApp `/superapp/launch`, `/api/superapp/sesion`.

# 7. Obligaciones posteriores a la entrega

| Obligación | Responsable | Plazo |
|---|---|---|
| Transferir el repositorio GitHub a la organización de FEDEGÁN | Contratista con FEDEGÁN | Al firmar |
| Transferir el proyecto Vercel y la organización Supabase | Contratista con FEDEGÁN | Al firmar |
| Rotar todos los secretos conocidos por el contratista (CG-DOC-06, R-04) | Contratista | Mismo día |
| Retirar accesos del contratista a cuentas y al panel | Contratista; verifica FEDEGÁN | Mismo día |
| Borrar copias locales del código y de los datos de migración | Contratista (declaración escrita) | 5 días hábiles |
| Inscribir el software en la Dirección Nacional de Derecho de Autor (opcional) | FEDEGÁN | A criterio |
| Soporte en garantía | Según el contrato | Según el contrato |

# 8. Acta de entrega de la propiedad intelectual

**Proyecto:** Modernización de CONtexto Ganadero · **Obligaciones 19 y 20 — Transferencia, código y propiedad intelectual**

**Fecha:** ____ / ____ / ________  **Lugar o medio:** ______________________________

**Entrega:** EL CONTRATISTA, por medio de su representante legal ______________________________, C.C./NIT ______________

**Recibe:** FEDERACIÓN COLOMBIANA DE GANADEROS — FEDEGÁN, por medio de ______________________________, C.C. ______________

**1. Declaración.** EL CONTRATISTA cede a FEDEGÁN los derechos patrimoniales del software y demás obras listadas en la sección 4, en los términos de la sección 3. FEDEGÁN declara que recibe los activos y verificó su integridad.

**2. Verificación de lo recibido:**

| Activo | Recibido | Verificado | Observación |
|---|:-:|:-:|---|
| Repositorio completo con historial (commit `ead706a`) | ☐ | ☐ | Huella SHA-256: ____________________ |
| Esquema, migraciones y respaldo de base de datos | ☐ | ☐ | |
| Respaldo del bucket de medios | ☐ | ☐ | |
| Paquete documental CG-DOC-00 a CG-DOC-09 en PDF con huellas | ☐ | ☐ | |
| Prototipos y recursos gráficos | ☐ | ☐ | |
| Titularidad de cuentas (acta CG-DOC-07 firmada) | ☐ | ☐ | |
| Despliegue de prueba exitoso por personal de FEDEGÁN siguiendo la sección 6 | ☐ | ☐ | |

**3. Observaciones:** ____________________________________________________________

| Entrega (EL CONTRATISTA) | Recibe (FEDEGÁN) | Área jurídica FEDEGÁN | Supervisor del contrato |
|---|---|---|---|
| Nombre / firma / fecha | Nombre / firma / fecha | Nombre / firma / fecha | Nombre / firma / fecha |
