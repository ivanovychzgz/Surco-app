# Surco

App móvil para escuchar tu música como si fuera un disco de vinilo. Prototipo hecho con Expo (React Native).

## Qué hace este prototipo

- **Tocadiscos interactivo:** arrastra el brazo hasta el disco (o tócalo) para que suene; apártalo para pararlo. El plato arranca poco a poco y la canción sube de velocidad y de tono hasta la normal.
- **Cambiar de canción girando el disco:** desliza el disco a la derecha para la siguiente y a la izquierda para la anterior.
- **Cara A y cara B:** las canciones se reparten en dos caras. Al acabar la cara A, la aguja se levanta y hay que darle la vuelta.
- **Sonido de vinilo:** cuatro niveles (Limpio, Suave, Medio, Gastado). Añaden crujido y, en "Gastado", una ligera oscilación de velocidad.
- **Estantería:** incluye un disco de prueba e importas los tuyos eligiendo archivos de audio del móvil (MP3, M4A, WAV, FLAC según el sistema). Mantén pulsado un disco importado para quitarlo.

## Probarlo en tu móvil

1. Instala **Expo Go** en el móvil (App Store o Google Play).
2. En tu ordenador, con Node 22 o superior:
   ```bash
   npm install
   npx expo start
   ```
3. Escanea el código QR con la cámara (iPhone) o con Expo Go (Android). El móvil y el ordenador deben estar en la misma red Wi-Fi; si no, usa `npx expo start --tunnel`.

## Estructura

- `App.tsx`: pantalla principal.
- `src/useVinylPlayer.ts`: lógica de reproducción (aguja, caras, arranque del plato, crujido).
- `src/components/`: tocadiscos, brazo, disco, estantería, control de sonido y ventana de importación.
- `src/library.ts`: discos guardados en el dispositivo.
- `scripts/generate-audio.js`: genera el crujido y las pistas del disco de prueba (`node scripts/generate-audio.js`).

## Siguientes pasos

- Carátulas y datos reales desde MusicBrainz / Cover Art Archive.
- Reproducción en segundo plano y controles en la pantalla de bloqueo.
- Fase 2: Spotify o Apple Music.
