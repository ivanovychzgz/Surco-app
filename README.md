# Surco

App móvil para escuchar tu música como si fuera un disco de vinilo. Prototipo hecho con Expo (React Native).

## Qué hace este prototipo

La pantalla está pensada para el móvil: el tocadiscos plateado arriba, a lo ancho, y debajo la caja expositora de metal con tus discos, tan grande como quepa. Entre los dos, lo que suena (con la letra, si la hay) y el menú ☰.

- **Caja de discos:** arrastra la portada de delante hacia abajo para pasar al siguiente disco. Tócala para verla en grande; mantenla pulsada para quitar el disco.
- **Carátula y contraportada:** con la portada en grande, desliza de derecha a izquierda para darle la vuelta y ver las canciones de cada cara. Al elegir una, el disco va al tocadiscos y suena.
- **Tocadiscos:** la perilla de la izquierda lo pone en marcha o lo para poco a poco, sin levantar la aguja: al volver a girarla, la canción sigue desde ese punto. También puedes arrastrar el brazo hasta el disco (o tocarlo). Los botones 33 y 45 cambian la velocidad (a 45 suena más rápido y más agudo, como en un plato de verdad) y el pitch de la derecha la afina un ±8 % (hacia abajo, más rápido; en el centro encaja en 0).
- **Cambiar de canción girando el disco:** desliza el disco a la derecha para la siguiente y a la izquierda para la anterior.
- **Cara A y cara B:** al acabar la cara A, la aguja se levanta y hay que darle la vuelta.
- **Discos enteros en un solo MP3:** se separan las canciones buscando los silencios entre ellas (leyendo el MP3 sin decodificarlo, así que funciona en el móvil y con archivos de una hora). Se hace una sola vez, nada más importar el disco (del móvil o de OneDrive), y los cortes se guardan con él. Los discos de la colección de Ivan que ya conocemos (`src/catalog.ts`) traen la lista de canciones y sus tiempos, y no hace falta analizarlos.
- **Títulos de las canciones:** al separar un disco, la app busca su lista de canciones en MusicBrainz (prefiere la edición en vinilo, que trae las caras A y B), iTunes o Deezer, y pone los títulos en la contraportada. Si los silencios dieron otro número de canciones pero la lista dura lo mismo que el archivo, coloca los cortes con la duración de cada canción. Si no encuentra el disco, quedan como "Pista 1 · 3:20".
- **Sensibilidad de la separación:** menú ☰ → "Separar canciones por silencios": *Menos cortes* (para discos con pausas dentro de las canciones), *Normal* o *Más cortes* (canciones enlazadas con huecos muy cortos). "Volver a separar" aplica la sensibilidad al disco de delante al instante, porque la app guarda la curva de volumen del archivo y no tiene que leerlo otra vez.
- **Portadas y letras:** la portada sale de la etiqueta del MP3; si el archivo no trae ninguna, se busca por título y artista en los catálogos públicos de iTunes y Deezer (hace falta conexión). Si junto a las canciones hay archivos `.lrc` (con tiempos) o `.txt` con el nombre de la canción, la letra aparece bajo el tocadiscos mientras suena.
- **Sonido de vinilo:** cuatro niveles (Limpio, Suave, Medio, Gastado), en el menú ☰. Añaden crujido y, en "Gastado", una ligera oscilación de velocidad.
- **Discos desde el móvil:** menú ☰ → "Desde el móvil": elige los MP3 (y sus letras). Si eliges un solo MP3 con el disco entero, se separa por silencios.
- **Discos desde OneDrive:** inicia sesión con tu cuenta Microsoft (solo lectura), navega hasta tu carpeta de música y añade cada MP3 como un disco (o una carpeta entera como un disco). Suenan por streaming. Al añadirlos, la app lee cada archivo entero por internet para separar sus canciones (de uno en uno, sin guardar el audio; unos 100 MB por disco de una hora, así que mejor con wifi). Si se corta la conexión, lo retoma la próxima vez que abras la app. Ver [Conectar OneDrive](#conectar-onedrive).

## Probarlo en tu móvil

1. Instala **Expo Go** en el móvil (App Store o Google Play).
2. En tu ordenador, con Node 22 o superior:
   ```bash
   npm install
   npx expo start
   ```
3. Escanea el código QR con la cámara (iPhone) o con Expo Go (Android). El móvil y el ordenador deben estar en la misma red Wi-Fi; si no, usa `npx expo start --tunnel`.

## Instalar Surco como app propia

Con Expo Go la app depende de que el ordenador esté encendido y la dirección para OneDrive cambia con la IP. Instalada como app propia funciona sola y la dirección es siempre `surco://onedrive`. La compilación se hace en la nube de Expo (EAS), gratis, sin Android Studio ni Xcode.

1. Crea una cuenta gratuita en <https://expo.dev/signup>.
2. En la carpeta del proyecto:
   ```bash
   npm install -g eas-cli
   eas login
   eas init            # vincula el proyecto a tu cuenta (añade un projectId a app.json)
   ```
3. (Opcional) Para no tener que pegar el client ID en la app, añádelo en `eas.json` dentro de `build.preview`: `"env": { "EXPO_PUBLIC_ONEDRIVE_CLIENT_ID": "tu-client-id" }` (EAS no acepta el valor vacío).
4. Compila:
   - **Android:** `eas build -p android --profile preview`. Tarda unos 10-15 minutos; al acabar te da un enlace y un QR para descargar el `.apk` en el móvil e instalarlo (Android pedirá permitir instalar apps de esa fuente).
   - **iPhone:** `eas build -p ios --profile preview`. Requiere una cuenta de Apple Developer (99 $/año) y registrar el iPhone con `eas device:create` antes de compilar.
5. En Entra, en Authentication → Mobile and desktop applications, añade `surco://onedrive` (puedes dejar también la de Expo Go).

Para actualizar la app después de cambios, vuelve a ejecutar el paso 4.

## Conectar OneDrive

Surco lee tu OneDrive personal con Microsoft Graph y el permiso `Files.Read` (solo lectura: no puede cambiar ni borrar nada). Para eso Microsoft pide que la app esté registrada a tu nombre. Es gratis y se hace una vez:

1. Entra en <https://entra.microsoft.com> con tu cuenta Microsoft y ve a **App registrations** → **New registration**. (Si te dice que necesitas un directorio, crea una cuenta gratuita de Azure en <https://azure.microsoft.com/free>: te crea uno.)
2. **Name:** `Surco`. **Supported account types:** *Personal Microsoft accounts only* (o *Any Entra ID tenant + Personal Microsoft accounts*). Deja la Redirect URI vacía y pulsa **Register**.
3. En **Overview**, copia el **Application (client) ID**.
4. Ve a **Authentication** → **Advanced settings** (o la pestaña **Settings**) y pon **Allow public client flows** en **Yes**. Guarda. Con esto funciona **Iniciar sesión con un código**, que es la forma recomendada: no necesita dirección de vuelta.
   - Opcional, solo para **Iniciar sesión en el navegador**: en **Add a platform** → **Mobile and desktop applications** añade la dirección que muestra Surco (`surco://onedrive` en la app instalada, `exp://<ip>:8081/--/onedrive` en Expo Go). En algunos Android este modo se queda en la pantalla "¿Está intentando iniciar sesión en Surco?"; por eso existe el inicio con código.
5. En **API permissions** debería estar `User.Read`; pulsa **Add a permission** → **Microsoft Graph** → **Delegated permissions** y marca `Files.Read`. No hace falta "admin consent" para una cuenta personal.
6. Pon el client ID en la app de una de estas dos formas:
   - Copia `.env.example` como `.env` y rellena `EXPO_PUBLIC_ONEDRIVE_CLIENT_ID` (reinicia `npx expo start`).
   - O pégalo en la app: en la caja de discos, pulsa **Desde OneDrive** y pégalo ahí.

Después, **Desde OneDrive** → **Iniciar sesión con un código**: abre microsoft.com/link, escribe el código que muestra Surco y entra con tu cuenta. Luego vuelve a Surco, ve a tu carpeta de música (por ejemplo `Music/Lps`) y pulsa **Añadir cada archivo como un disco**. El título y el artista salen de las etiquetas del MP3 o, si no las tiene, del nombre `Artista - Álbum.mp3`. La sesión se recuerda; el token se guarda cifrado en el móvil.

Notas:
- La música se reproduce por streaming, así que hace falta conexión.
- La versión web (`npx expo start --web`) no está preparada para OneDrive; úsalo en el móvil.

## Estructura

- `App.tsx`: pantalla principal (tocadiscos, lo que suena, caja) y el trabajo de fondo que saca portadas y separa canciones.
- `src/useVinylPlayer.ts`: lógica de reproducción (aguja, caras, 33/45, varias canciones dentro de un mismo archivo, pitch, crujido).
- `src/motor.ts`: velocidad del plato (arranque, frenado, 33/45 y pitch); la siguen a la vez el disco y el sonido.
- `src/scene/turntableArt.ts`: el dibujo aprobado del tocadiscos, sacado de `tocadiscos-interactivo.html` (por capas: base, disco, brazo y controles).
- `src/components/Turntable.tsx`, `PitchSlider.tsx`, `Crate.tsx`, `CoverViewer.tsx`: tocadiscos, control de pitch, caja de metal y carátula con contraportada.
- `src/coverSearch.ts`: búsqueda de portadas en internet cuando el MP3 no trae.
- `src/audio/`: lectura de etiquetas ID3 (portada, título, letra) y curva de volumen del MP3 para encontrar los silencios.
- `src/analyze.ts`, `src/catalog.ts`, `src/lyrics.ts`: separación de canciones, discos conocidos y letras.
- `src/library.ts`: discos guardados en el dispositivo.
- `src/onedrive/`: inicio de sesión con Microsoft (`auth.ts`), configuración y client ID (`config.ts`) y llamadas a Microsoft Graph (`graph.ts`).
- `src/components/OneDriveModal.tsx`: explorador de carpetas de OneDrive.
- `scripts/generate-audio.js`: genera el crujido y las pistas del disco de prueba (`node scripts/generate-audio.js`).

## Siguientes pasos

- Carátulas y datos de los discos sin etiquetas desde MusicBrainz / Cover Art Archive.
- En tablet en horizontal, tocadiscos y caja uno al lado del otro.
- Reproducción en segundo plano y controles en la pantalla de bloqueo.
- Fase 2: Spotify o Apple Music.
