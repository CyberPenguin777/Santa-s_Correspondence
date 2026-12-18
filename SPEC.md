# Especificación de la aplicación: Servicio postal del Polo Norte

## Objetivo

Ofrecer una experiencia web navideña bilingüe (`ES` / `EN`) donde cualquier persona pueda escribir su carta a Santa Claus sobre un pergamino en rollo, enviarla con ayuda de un hada navideña al escritorio iluminado por vela, recibir una respuesta generada con inteligencia artificial, escucharla o descargarla con voz de Santa, enviarla por correo electrónico y exportar tanto su carta como la postal de respuesta en PNG. El proyecto está desplegado en Google Cloud Run con persistencia en Cloud Firestore.

## Stack técnico

- **Framework y lenguaje:** Next.js (App Router) con TypeScript y React.
- **Estilos:** Tailwind CSS con tokens cálidos, contenedores en _squircle_, botones de estética retro biselada y contraste WCAG AA.
- **IA generativa y voz:** `@google/genai` con Gemini (`gemini-3.5-flash-lite` por defecto) mediante Vertex AI (ADC) o claves de API para respuestas personalizadas, y endpoint `/api/tts` para síntesis de voz de Santa.
- **Persistencia y correo:** `@google-cloud/firestore` (colección `cartas_santa` en modo Native, con respaldo en memoria local) y `resend` (`/api/email`) para enviar copias por correo electrónico.
- **Gráficos 3D y video:** Three.js con `GLTFLoader` y `MeshoptDecoder` para modelos `.glb` comprimidos (`santa-scene-waiting.glb`, `santa-scene-writing.glb`, `reindeer.glb`, `christmas-fairy.glb`, `fairy-wand.glb` y `snowy-pine.glb`), además de videos MP4 pre-renderizados (`reindeer-snowman.mp4` y `santa-sleigh-finale.mp4`).
- **Efectos ambientales y exportación:** Canvas 2D para nieve ligera sin emojis, chispas doradas y exportación en PNG de alta resolución para carta y postal (`src/lib/postcardExport.ts`).
- **Audio:** `Web Audio API` (`src/lib/audioEngine.ts`) para destellos interactivos, pista de lápiz sobre papel a `128 kbps` y música navideña procedural generada con Python y `ffmpeg`, gobernados por un control maestro de volumen.
- **Optimización y renderizado:** `@gltf-transform/cli` con Meshopt (`scripts/optimize_models.py`) y renderizado offline en `scripts/render_media_assets.mjs`.
- **Despliegue:** Contenedor Docker multi-etapa (`output: 'standalone'`, puerto `8080`) desplegado en Google Cloud Run (`correspondencia-santa`).

## Funcionalidades

### Portada, navegación e idioma

- Detección inicial de idioma por cabecera `Accept-Language` en SSR (`es` por defecto) y sincronización de pestañas con query params (`?tab=inicio|buzon|acerca-de` / `?tab=home|mailbox|about`).
- Portada inicial a pantalla completa (`100svh`) con imagen estática ligera (`/assets/images/hero-north-pole.webp`), título en _sentence case_ (`La correspondencia de Santa`) e invitación visual a deslizar hacia abajo.
- Barra superior fija con ícono de pluma idéntico al favicon (`/icon.svg`), control desplegable de volumen (`0–100` y silencio) y menú desplegable de idioma `ES` / `EN`, ocultándose automáticamente durante las escenas del hada y Santa.

### Cofre, formulario mágico en pergamino e híbrido de Santa

- Cofre inicial 3D (`FairyChestStage3D`) y hada navideña (`FairyGuide3D`) con varita dedicada únicamente al acto de abrir el cofre y entregar la carta con chispas doradas, evitando consumo continuo de GPU fuera de esa transición.
- Pergamino en rollo (`ParchmentScroll`) con líneas de tinta y cursor parpadeante para `Tu nombre:` y `Tu ciudad:`, acompañado sobre la misma línea del botón retro `Usar mi ubicación` (`/api/geocode`).
- Cuatro ideas rápidas en cuadrícula `2×2` bajo la indicación de sugerencias.
- Cuadro squircle de altura fija (hasta `300` caracteres, `MAX_CARTA_LEN = 300`) sin doble rollo; el contador centrado aparece solo cuando hay texto, y los botones `Guardar copia` y `Enviar a Santa` se muestran a partir de 4 caracteres escritos. Al desplazarse dentro del cuadro, se sincroniza el enrollado del pergamino exterior.
- Escena híbrida de Santa (`SantaScene3D`): fondo estático pre-renderizado (`workshop-backdrop.webp`) con escritorio, vela y regalos detrás, más capa WebGL transparente únicamente para Santa, silla, lentes, pluma y hojas móviles. En móvil se omite este visor previo mientras se escribe (`hidden lg:block`).

### Respuesta de Santa con IA, voz y correo

- Al enviar, el hada lanza chispas sobre la carta y la escena de Santa crece a pantalla completa: toma la carta del usuario, la lee, la coloca junto a la vela, toma una hoja en blanco del costado y escribe encima mientras un rollo separado muestra la respuesta generada por `generarRespuestaConIA` en `src/lib/santa.ts` carácter por carácter, sincronizada con el sonido de lápiz.
- Al finalizar la escritura, el usuario puede descargar la postal en PNG, reproducir/descargar la voz de Santa (`/api/tts`) o recibir tanto su carta como la respuesta de Santa por correo electrónico (`/api/email` vía Resend).

### Cartas recientes y escena final en video

- Sección `Cartas recientes en el buzón de Santa` alimentada desde Cloud Firestore (`cartas_santa`) con respaldo de cinco cartas iniciales semilla (`buildSeedCartas`) y cálculo de `nivelEspirituNavideno` (1–10), acompañada del video en loop a la izquierda en escritorio (`reindeer-snowman.mp4`).
- Cada carta incluye botón retro `Leer completa` que abre un modal centrado en pergamino enrollable con botón retro `X` para cerrar.
- Sección `Acerca de` / `Santa ya viene` con video en squircle (`santa-sleigh-finale.mp4`), historia de la colaboración con CyberPenguin, aviso de privacidad sobre correos, enlaces sociales (`Footer.tsx`) y bloque condicional para guardar copias de la carta y la respuesta si aún no se descargaron.

## Estructura de archivos

```text
Carta a Santa Claus/
├── assets/models/original/              # Modelos .glb sin comprimir (fuera de Docker)
├── public/assets/
│   ├── audio/                           # christmas-ambient.mp3 y pencil-writing.mp3 (128 kbps)
│   ├── brand/                           # cyberpenguin-small.svg
│   ├── images/                          # hero-north-pole.webp, reindeer-snowman-poster.webp,
│   │                                    # santa-sleigh-finale-poster.webp y workshop-backdrop.webp
│   ├── models/optimized/                # Modelos .glb comprimidos con Meshopt
│   └── video/                           # reindeer-snowman.mp4 y santa-sleigh-finale.mp4
├── scripts/
│   ├── generate_christmas_music.py      # Síntesis procedural navideña (-15 LUFS, 128 kbps)
│   ├── optimize_models.py               # Compresión Meshopt y validación binaria
│   ├── render_media_assets.mjs          # Render offline de imágenes WebP y videos MP4
│   └── ...                              # Scripts de rig y ajuste de pose para modelos 3D
├── src/
│   ├── app/
│   │   ├── api/carta/route.ts           # GET/POST de cartas con IA y Firestore
│   │   ├── api/email/route.ts           # POST de envío de cartas por correo (Resend)
│   │   ├── api/geocode/route.ts         # Geocodificación inversa en servidor
│   │   ├── api/tts/route.ts             # POST de síntesis de voz de Santa (Gemini TTS)
│   │   ├── globals.css                  # Tokens cálidos, bisel retro y rollo de pergamino
│   │   ├── icon.svg                     # Favicon consistente con la barra superior
│   │   ├── layout.tsx                   # Metadatos y tipografías
│   │   ├── opengraph-image.tsx          # Tarjeta OG 1200x630
│   │   └── page.tsx                     # Detección SSR de idioma y carga inicial
│   ├── components/
│   │   ├── ChristmasWorkbench.tsx       # Orquestador de portada, formulario, buzón y video
│   │   ├── FairyChestStage3D.tsx        # Cofre 3D de apertura para revelar el pergamino
│   │   ├── FairyGuide3D.tsx             # Hada 3D guía y chispas doradas
│   │   ├── Footer.tsx                   # Pie de página con enlaces y aviso de privacidad
│   │   ├── ParchmentScroll.tsx          # Hoja en rollo con enrollado ligado al scroll
│   │   ├── SantaScene3D.tsx             # Visor 3D luminoso de Santa en el taller
│   │   └── SnowCanvas.tsx               # Nieve geométrica ligera en Canvas 2D
│   └── lib/
│       ├── audioEngine.ts               # Motor de audio ambiental, lápiz y efectos Web Audio
│       ├── cartasStore.ts               # Persistencia en Cloud Firestore y respaldo en memoria
│       ├── i18n.ts                      # Diccionario ES/EN
│       ├── postcardExport.ts            # Exportación PNG de carta y respuesta
│       ├── rateLimit.ts                 # Limitación de peticiones por IP
│       ├── santa.ts                     # Prompt de sistema, Gemini IA y plantillas de respaldo
│       └── types.ts                     # Tipos compartidos
├── Dockerfile
├── next.config.ts
├── README.md
└── SPEC.md
```

## Cómo correr en local

1. Instalar dependencias:
   ```zsh
   npm install
   ```
2. Autenticar Application Default Credentials (si usarás Vertex AI y Firestore en local):
   ```zsh
   gcloud auth application-default login
   ```
3. Iniciar en desarrollo:
   ```zsh
   npm run dev
   ```
4. Abrir `http://localhost:3000`. Si se ejecutó `npm run build` antes de volver a `npm run dev`, limpiar `.next` con `rm -rf .next`.

## Cómo desplegar en Cloud Run

```zsh
gcloud config set project <TU-PROJECT-ID>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud run deploy <NOMBRE-SERVICIO> \
  --source . \
  --region <REGION> \
  --allow-unauthenticated \
  --update-env-vars GOOGLE_CLOUD_PROJECT=<TU-PROJECT-ID>
```

## Decisiones tomadas

- **IA generativa con respaldo automático:** `generarRespuestaConIA` en `src/lib/santa.ts` utiliza Gemini (`gemini-3.7-flash` por defecto, `maxOutputTokens: 1024`, `thinkingLevel: LOW`) con `SANTA_SYSTEM_PROMPT` en español e inglés, detección automática del idioma de la carta (`detectarIdiomaCarta`), lenguaje neutro, validación de `finishReason === "STOP"` / longitud mínima / puntuación de cierre y moderación previa (`esContenidoInapropiado`), manteniendo `generarRespuesta` por plantillas como respaldo inmediato si la IA no está disponible o devuelve texto incompleto.
- **Persistencia en Cloud Firestore con respaldo local:** `src/lib/cartasStore.ts` guarda las cartas autorizadas en la colección `cartas_santa` de Cloud Firestore y usa un almacén en memoria con cinco cartas semilla (`buildSeedCartas`) cuando no hay conexión a Firestore.
- **Voz y correo con límites de cuota:** `/api/tts` gestiona rotación de claves y cuota diaria en memoria para la voz de Santa, mientras que `/api/email` controla límites diarios y mensuales antes de enviar vía Resend.
- **Video pre-renderizado para escenas secundarias:** se exportan `reindeer-snowman.mp4` y `santa-sleigh-finale.mp4` para evitar renderizar en vivo múltiples renos, trineos y bosques en dispositivos modestos.
- **Cero emojis y estética retro biselada puntual:** se usan íconos SVG vectoriales, botones retro en sugerencias/acciones/cierre y líneas de tinta con cursor parpadeante sobre pergamino.
- **Endurecimiento básico (OWASP):** cabeceras CSP con `'wasm-unsafe-eval'`, `nosniff`, `SAMEORIGIN`, `Permissions-Policy`, sanitización de entradas y _rate limiting_ por IP.

## Variables de entorno

- `GOOGLE_CLOUD_PROJECT` (o `ID_PROJECT`): ID del proyecto de Google Cloud para Vertex AI y Cloud Firestore.
- `GOOGLE_CLOUD_LOCATION`: Región de Vertex AI (por defecto `global`).
- `GEMINI_MODEL`: Modelo de Gemini para respuestas de Santa (por defecto `gemini-3.7-flash`).
- `GEMINI_API_KEY_PRINCIPAL` / `GEMINI_API_KEY_SECONDARY` / `GEMINI_API_KEY_FREE` / `GEMINI_API_KEY_PAID` / `GEMINI_API_KEY`: Claves opcionales para Gemini y rotación en `/api/tts`.
- `RESEND_API_KEY` y `RESEND_FROM_EMAIL`: Credenciales y remitente para el envío de cartas por correo en `/api/email`.
- `NEXT_PUBLIC_SITE_URL`: URL base del sitio para metadatos (por defecto `http://localhost:8080`).
