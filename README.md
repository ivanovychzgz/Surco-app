# Surco

App móvil para escuchar tu música como si fuera un disco de vinilo. Prototipo hecho con Expo (React Native).

## Qué hace este prototipo

- **Tocadiscos interactivo:** arrastra el brazo hasta el disco (o tócalo) para que suene; apártalo para pararlo. El plato arranca poco a poco y la canción sube de velocidad y de tono hasta la normal.
- **Cambiar de canción girando el disco:** desliza el disco a la derecha para la siguiente y a la izquierda para la anterior.
- **Cara A y cara B:** las canciones se reparten en dos caras. Al acabar la cara A, la aguja se levanta y hay que darle la vuelta.
- **Sonido de vinilo:** cuatro niveles (Limpio, Suave, Medio, Gastado). Añaden crujido y, en "Gastado", una ligera oscilación de velocidad.
- **Estantería:** incluye un disco de prueba e importas los tuyos eligiendo archivos de audio del móvil (MP3, M4A, WAV, FLAC según el sistema). Mantén pulsado un disco importado para quitarlo.
- **Discos desde OneDrive:** inicia sesión con tu cuenta Microsoft (solo lectura), navega hasta tu carpeta de música y añade cada MP3 como un disco (o una carpeta entera como un disco). Suenan por streaming, sin descargarlos a mano. Ver [Conectar OneDrive](#conectar-onedrive).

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
4. Ve a **Authentication** → **Add a platform** → **Mobile and desktop applications** y añade como *Custom redirect URI* la dirección que te muestra Surco en la ventana de OneDrive:
   - En la app instalada (ver [Instalar Surco como app propia](#instalar-surco-como-app-propia)): `surco://onedrive`
   - En Expo Go: algo como `exp://192.168.1.20:8081/--/onedrive` (cambia si cambia la IP del ordenador; si pasa, añade la nueva).
5. En **API permissions** debería estar `User.Read`; pulsa **Add a permission** → **Microsoft Graph** → **Delegated permissions** y marca `Files.Read`. No hace falta "admin consent" para una cuenta personal.
6. Pon el client ID en la app de una de estas dos formas:
   - Copia `.env.example` como `.env` y rellena `EXPO_PUBLIC_ONEDRIVE_CLIENT_ID` (reinicia `npx expo start`).
   - O pégalo en la app: en la caja de discos, pulsa **Desde OneDrive** y pégalo ahí.

Después, **Desde OneDrive** → **Iniciar sesión con Microsoft**, ve a tu carpeta de música (por ejemplo `Music/Lps`) y pulsa **Añadir cada archivo como un disco**. El título y el artista salen de las etiquetas del MP3 o, si no las tiene, del nombre `Artista - Álbum.mp3`. La sesión se recuerda; el token se guarda cifrado en el móvil.

Notas:
- La música se reproduce por streaming, así que hace falta conexión.
- La versión web (`npx expo start --web`) no está preparada para OneDrive; úsalo en el móvil.

## Estructura

- `App.tsx`: pantalla principal.
- `src/useVinylPlayer.ts`: lógica de reproducción (aguja, caras, arranque del plato, crujido).
- `src/components/`: tocadiscos, brazo, disco, estantería, control de sonido y ventana de importación.
- `src/library.ts`: discos guardados en el dispositivo.
- `src/onedrive/`: inicio de sesión con Microsoft (`auth.ts`), configuración y client ID (`config.ts`) y llamadas a Microsoft Graph (`graph.ts`).
- `src/components/OneDriveModal.tsx`: explorador de carpetas de OneDrive.
- `scripts/generate-audio.js`: genera el crujido y las pistas del disco de prueba (`node scripts/generate-audio.js`).

## Siguientes pasos

- Carátulas y datos reales desde MusicBrainz / Cover Art Archive.
- Reproducción en segundo plano y controles en la pantalla de bloqueo.
- Fase 2: Spotify o Apple Music.
