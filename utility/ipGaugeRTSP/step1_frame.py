"""
===============================================================================
ACQUISIZIONE FRAME RTSP E CALIBRAZIONE GRIGLIA (STEP 1)
===============================================================================

1. INTRODUZIONE E SCOPO
   ---------------------------------------------------------------------------
   Questo script svolge due funzioni:
   - Modulo riutilizzabile: espone `grab_frame(rtsp_url)` per prelevare un
     frame aggiornato dallo stream RTSP della telecamera (importato dallo
     script principale di analisi del manometro).
   - Strumento di calibrazione visiva: eseguito direttamente da terminale,
     cattura un singolo frame e salva due immagini di riferimento per
     individuare le coordinate in pixel del manometro.

2. VARIABILI DA COMPILARE
   ---------------------------------------------------------------------------
   - RTSP_URL:
       URL completo dello stream RTSP della telecamera.
       Valore impostato:
         "rtsp://USER:PASSWORD@IP:554/stream2"
       Usa utente e password dell'Account Telecamera configurato nell'app
       Tapo, codificando eventuali caratteri speciali nella password (ad
       esempio `#` -> `%23`). Puoi usare `/stream2` (più leggero) oppure
       `/stream1` (alta risoluzione).

3. COME FUNZIONA `grab_frame(rtsp_url)`
   ---------------------------------------------------------------------------
   - Prova prima con OpenCV (`cv2.VideoCapture`), scartando 5 frame iniziali
     (`cap.grab()`) per ridurre il ritardo del buffer.
   - Se OpenCV non legge il flusso (evenienza comune su macOS con alcuni
     stream H.264/RTSP), usa in fallback il comando `ffmpeg` su trasporto TCP
     salvando un frame temporaneo in `/tmp/tapo_grab.jpg`.
   - Restituisce il frame (array BGR) oppure `None` in caso di errore.

4. COME SI USA SU macOS
   ---------------------------------------------------------------------------
   1) Posizionati nella cartella del progetto e attiva l'ambiente virtuale:
        cd ~/tapo-gauge
        source .venv/bin/activate

   2) Controlla `RTSP_URL` nella sezione "VARIABILI DA COMPILARE" qui sotto.

   3) Esegui lo script e apri l'immagine con griglia:
        python step1_frame.py
        open frame_griglia.jpg

   4) File generati:
      - `frame_test.jpg`: frame pulito catturato dalla telecamera.
      - `frame_griglia.jpg`: frame con griglia verde ogni 100 pixel e
        etichette numeriche X/Y, utile per ricavare la `ROI` `(x, y, w, h)`
        del manometro.

   Nota: mantieni il nome del file con l'underscore (`step1_frame.py`) affinché
   l'import `from step1_frame import grab_frame` funzioni correttamente.
===============================================================================
"""

import os
import subprocess
import cv2

# --- VARIABILI DA COMPILARE ---
RTSP_URL = "rtsp://USER:PASSWORD@IP:554/stream2"


def grab_frame(rtsp_url: str):
    # Su macOS a volte OpenCV + FFmpeg ha timeout o buffer vecchi; proviamo prima VideoCapture
    cap = cv2.VideoCapture(rtsp_url)
    if cap.isOpened():
        # Svuota qualche frame iniziale per ridurre il ritardo del buffer
        for _ in range(5):
            cap.grab()
        ret, frame = cap.read()
        cap.release()
        if ret and frame is not None:
            return frame

    # Fallback tramite binario ffmpeg se disponibile su macOS
    tmp_path = "/tmp/tapo_grab.jpg"
    if os.path.exists(tmp_path):
        os.remove(tmp_path)
    try:
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-rtsp_transport",
                "tcp",
                "-i",
                rtsp_url,
                "-frames:v",
                "1",
                "-q:v",
                "2",
                tmp_path,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=10,
        )
        if os.path.exists(tmp_path):
            return cv2.imread(tmp_path)
    except Exception:
        pass

    return None


def main():
    frame = grab_frame(RTSP_URL)
    if frame is None:
        raise RuntimeError(
            "Impossibile leggere un frame RTSP. Verifica IP, credenziali, "
            "account camera nell'app Tapo e che il Mac sia sulla stessa rete."
        )

    cv2.imwrite("frame_test.jpg", frame)
    print(f"Frame salvato in frame_test.jpg ({frame.shape[1]}x{frame.shape[0]})")

    vis = frame.copy()
    h, w = vis.shape[:2]
    for x in range(0, w, 100):
        cv2.line(vis, (x, 0), (x, h), (0, 255, 0), 1)
        cv2.putText(vis, str(x), (x + 2, 15), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 0), 1)
    for y in range(0, h, 100):
        cv2.line(vis, (0, y), (w, y), (0, 255, 0), 1)
        cv2.putText(vis, str(y), (2, y + 12), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 0), 1)

    cv2.imwrite("frame_griglia.jpg", vis)
    print("Salvato frame_griglia.jpg")


if __name__ == "__main__":
    main()