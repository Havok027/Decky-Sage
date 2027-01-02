# Decky-Sage

[Português](README.md) · [English](README.en.md) · [Español](README.es.md)

Asistente de IA para juegos en SteamOS, hecho para Decky Loader. Funciona con Gemini, OpenRouter y Groq, con cambio automático entre ellos.

> Decky-Sage era Decky-Gemi. En la primera ejecución copia la clave, los ajustes y el historial de la carpeta antigua.

## Capturas de pantalla

Las fotos se tomaron en la fase Decky-Gemi, antes del cambio de nombre.

| | |
|---|---|
| ![Chat con captura y respuesta](docs/screenshots/screenshot-01-chat-print.jpg) | ![Atajos de juego](docs/screenshots/screenshot-02-shortcuts.jpg) |
| Pregunta con captura adjunta y respuesta en el chat | Atajos de juego plegables y botón Sin spoilers |
| ![Cuestionario de ajustes](docs/screenshots/screenshot-03-questionnaire.jpg) | ![Análisis de rendimiento](docs/screenshots/screenshot-04-performance.jpg) |
| Cuestionario de mejores ajustes | Análisis de rendimiento con la insignia del juego y encabezado fijo |

## Funciones

- Chat en el menú rápido y en pantalla completa, con el juego abierto destacado arriba.
- **Un chat por juego**: al abrir un juego se abre su propio chat, y al volver la conversación sigue donde la dejaste, hasta que toques Borrar. Sin juego abierto se usa el chat general. La IA recibe solo un resumen corto de los últimos mensajes, para gastar menos cuota.
- Preguntas por texto, por **audio** (grabación con PipeWire/PulseAudio) y con **captura** de pantalla adjunta, que se borra del equipo tras el envío.
- Atajos de juego que hacen la captura por ti: ¿Qué es esto en pantalla y para qué sirve?, ¿Cómo funciona esto?, ¿A dónde voy ahora?, ¿Cómo vencer esto?, ¿Cuál es el próximo objetivo?
- Cada pregunta informa a la IA del equipo real (nombre, SteamOS, pantalla y RAM), así las respuestas sirven para tu portátil y no solo para la Steam Deck.
- **Optimizar juego**: cuestionario por juego (resolución, FPS objetivo de 30 a 120, framegen, escalador, prioridad y síntoma opcional) medido con gamescope; sin síntoma monta los ajustes para la meta, con síntoma señala el cuello de botella. El temporizador de la medición aparece en el chat como mensaje del sistema, con el resultado (FPS, 1% low, GPU) antes de la respuesta.
- El análisis calcula hallazgos objetivos (temperatura de 90 °C o más, FPS bajo la meta, tirones, GPU saturada, CPU limitando, límite de energía, RAM llena) y la IA sugiere ajustes por efecto esperado. Consulta el resumen de **ProtonDB** del juego (nivel, nota y reportes) y tiene un botón para abrir la página.
- Estilo de respuesta (Corta, Normal o Detallada) y modo Sin spoilers.
- **Cambio automático de modelo y de IA** cuando se agota la cuota, con aviso en el chat y opción de elegir otro modelo.
- Botones Parar y Copiar, y una notificación cuando llega la respuesta con el menú cerrado.
- **Mensajes automáticos editables** (pestaña General en Configuración): hasta 20, con los predeterminados restaurables y captura opcional en los que crees. Optimizar juego es fijo.
- Idiomas: portugués, inglés y español (automático según Steam o elegido en Configuración).

## Instalación

1. Descarga el ZIP de la última release.
2. En Decky, usa **Instalar plugin desde ZIP** y elige el archivo.

## Clave de API

Consigue una clave gratis en https://aistudio.google.com/apikey y pégala en **Configuración → Clave de API**. También puedes importar un `.ini` desde Descargas:

```
GEMINI_API_KEY=tu_clave
GEMINI_MODEL=gemini-3.8-flash
```

En el plan gratis Google puede usar tus preguntas para mejorar sus productos, y cada modelo tiene un límite diario. La búsqueda de Google de Gemini viene desactivada.

## IAs extra y respaldo

Con **+** en Configuración, añade OpenRouter y Groq (clave escrita o `.ini` con `OPENROUTER_API_KEY` / `GROQ_API_KEY`). Sin cuota, con error o demora, el plugin pasa a la siguiente según el **Orden de respaldo**. El audio y la Búsqueda Google son solo de Gemini; Groq es solo texto. En los planes gratis, preguntas y capturas pueden registrarse o usarse.

## MangoHud en el análisis de rendimiento

Los FPS reales salen del log de MangoHud, por eso es obligatorio para analizar. Si no está activo en el juego abierto, el plugin avisa antes de iniciar y ofrece **Configurar y reiniciar juego**:

- El juego debe cerrarse y abrirse de nuevo. El plugin pregunta si ya guardaste antes de reiniciar.
- MangoHud se integra en las opciones de inicio que el juego ya tiene, sin borrar nada. Si prefieres, usa el botón **Copiar** y pega el comando a mano.
- Tras cada análisis se vacía el log, así que puedes cambiar un ajuste y analizar de nuevo sin reiniciar.
- Al cerrar o reiniciar el juego, vuelven las opciones originales y se borra el log.

## Hoja de ruta

**Entregado**
- [x] Chat en el menú rápido y en pantalla completa; audio; captura; historial
- [x] Atajos de juego, cuestionario de ajustes y análisis de rendimiento
- [x] Cambio automático de modelo y estilo de respuesta
- [x] Portugués, inglés y español
- [x] Renombrado a Decky-Sage, con migración de datos
- [x] Estructura de varios proveedores, manteniendo Gemini por defecto
- [x] OpenRouter y Groq con respaldo automático
- [x] Cambio automático entre proveedores cuando se agote la cuota
- [x] Un chat por juego
- [x] Ajustes guardados por juego
- [x] FPS y 1% low desde el log de MangoHud en el análisis de rendimiento
- [x] Hallazgos objetivos, ajustes sugeridos y resumen de ProtonDB

**Próximos pasos**
- [ ] Proveedores compatibles con la API de OpenAI, con opciones de plan gratis por confirmar
- [ ] Transcripción de audio para proveedores sin entrada de audio
- [ ] Publicación en la tienda de Decky

**Ideas**
- [ ] Exportar el historial de conversaciones

## Créditos

by Havok027
