"""
===============================================================================
MONITOR MANOMETRO DA STREAM RTSP (TAPO TC70) CON RADDriZZAMENTO E MQTT
===============================================================================

1. PROCEDURA DI INSTALLAZIONE (macOS)
   ---------------------------------------------------------------------------
   Apri il Terminale nella cartella del progetto e crea un ambiente virtuale:

     mkdir -p ~/tapo-gauge && cd ~/tapo-gauge
     python3 -m venv .venv
     source .venv/bin/activate
     pip install --upgrade pip
     pip install opencv-python numpy paho-mqtt

   Opzionale (consigliato su macOS per stabilità RTSP):
     brew install ffmpeg

   Assicurati che nella stessa cartella sia presente `step1_frame.py` con la
   funzione `grab_frame(rtsp_url)`.
   Per avviare lo script mantenendo sveglio il Mac:
     caffeinate -i python monitor_manometro.py

   Nota URL RTSP:
   Usa l'Account Telecamera creato nell'app Tapo (non l'account TP-Link).
   Se la password contiene caratteri speciali come '#', codificali in percentuale
   (es. '#' -> '%23').

2. VARIABILI DA COMPILARE E LORO SCOPO
   ---------------------------------------------------------------------------
   - RTSP_URL:
       URL completo dello stream RTSP della telecamera (es. `/stream2` per
       risoluzione secondaria più leggera, `/stream1` per flusso principale).
   - MQTT_BROKER:
       Indirizzo IP o hostname del broker MQTT (es. "192.168.1.101").
   - MQTT_PORT:
       Porta TCP del broker MQTT (standard: 1883).
   - MQTT_TOPIC:
       Topic su cui vengono pubblicati i messaggi di stato e gradi letti
       (default: "mushborg/pressureCam").
   - MQTT_EDIT_TOPIC:
       Topic in ascolto per aggiornare a caldo soglia massima e intervallo di
       invio senza riavviare lo script (default: "mushborg/pressurecam/edit").
   - MQTT_CLIENT_ID:
       Identificativo univoco del client MQTT sul broker.
   - INRANGE_INTERVAL_SEC:
       Intervallo minimo in secondi tra un invio MQTT e il successivo
       (aggiornabile anche via MQTT su `MQTT_EDIT_TOPIC`).
   - ROI:
       Tupla `(x, y, larghezza, altezza)` in pixel per ritagliare l'area del
       manometro dal frame completo.
   - ROTATION_DEG:
       Angolo in gradi per raddrizzare il quadrante (+ antiorario, - orario).
   - CENTER_OFFSET:
       Tupla `(dx, dy)` in pixel per spostare il centro del quadrante (perno
       della lancetta) rispetto al centro del crop `ROI`.
   - MIN_ANGLE_DEG:
       Angolo minimo di riferimento in gradi rispetto alle ore 12
       (0° = in alto, + = senso orario, - = senso antiorario; usato per
       tracciare la linea blu di riferimento).
   - LIMIT_ANGLE_DEG:
       Angolo massimo di riferimento in gradi rispetto alle ore 12 (linea verde;
       aggiornabile anche via MQTT su `MQTT_EDIT_TOPIC`).
   - ZERO_TOLERANCE_DEG:
       Tolleranza in gradi attorno a `0.0` per classificare lo stato come
       `start_pressure` (evita oscillazioni dovute a rumore/risoluzione).
   - CHECK_INTERVAL_SEC:
       Intervallo base in secondi tra un campionamento RTSP e il successivo.

3. MESSAGGI MQTT
   ---------------------------------------------------------------------------
   A) Messaggi in USCITA (pubblicati su `MQTT_TOPIC` ogni `INRANGE_INTERVAL_SEC`):
      Formato JSON:
      {
        "stato": "<stringa>",
        "degrees": <float>
      }

      Valori possibili di `"stato"` in base a `degrees` (con tolleranza
      `ZERO_TOLERANCE_DEG`):
      - "low_pressure"   -> `degrees < -ZERO_TOLERANCE_DEG` (angolo negativo)
      - "start_pressure" -> `-ZERO_TOLERANCE_DEG <= degrees <= ZERO_TOLERANCE_DEG` (circa 0°)
      - "in_pressure"    -> `degrees > ZERO_TOLERANCE_DEG` (angolo positivo)

   B) Messaggi in INGRESSO (ricevuti su `MQTT_EDIT_TOPIC` per modifica live):
      Formato JSON (puoi inviare entrambe le chiavi o anche una sola):
      {
        "LIMIT_ANGLE_DEG": 25.0,
        "INRANGE_INTERVAL_SEC": 60.0
      }
===============================================================================
"""

import json
import math
import threading
import time
import cv2
import numpy as np
import paho.mqtt.client as mqtt
from step1_frame import grab_frame

RTSP_URL = "rtsp://USER:PASSWORD@IP:554/stream2"

# --- CONFIGURAZIONE MQTT ---
MQTT_BROKER = "192.168.1.101"
MQTT_PORT = 1883
MQTT_TOPIC = "mushborg/pressureCam"
MQTT_EDIT_TOPIC = "mushborg/pressurecam/edit"
MQTT_CLIENT_ID = "tapo-gauge-mac"
INRANGE_INTERVAL_SEC = 30.0  # invio temporizzato ogni 30 sec

# --- DA CALIBRARE SUL TUO FRAME ---
ROI = (670, 170, 120, 120)  # (x, y, larghezza, altezza) attorno al manometro
ROTATION_DEG = 1.0  # gradi per raddrizzare il quadrante (+ antiorario, - orario)
CENTER_OFFSET = (8, -8)  # offset (dx, dy) del centro del quadrante rispetto al crop
MIN_ANGLE_DEG = -90.0  # soglia minima in gradi rispetto alle ore 12 (-90° = ore 9)
LIMIT_ANGLE_DEG = 19.0  # soglia massima in gradi rispetto alle ore 12 (0° = su, + = destra)
ZERO_TOLERANCE_DEG = 0.5  # tolleranza attorno a 0° per considerare start_pressure
CHECK_INTERVAL_SEC = 10.0

config_lock = threading.Lock()


def rotate_image(img, angle_deg: float):
    h, w = img.shape[:2]
    center = (w / 2.0, h / 2.0)
    matrix = cv2.getRotationMatrix2D(center, angle_deg, 1.0)
    return cv2.warpAffine(img, matrix, (w, h), flags=cv2.INTER_LINEAR)


def ray_endpoint(cx: float, cy: float, angle_deg: float, radius: float):
    rad = math.radians(angle_deg)
    dx = math.sin(rad)
    dy = -math.cos(rad)
    return int(round(cx + dx * radius)), int(round(cy + dy * radius))


def detect_needle_angle(dial_gray, center_offset=(0, 0), min_angle_deg=-90.0, limit_angle_deg=25.0):
    """
    Trova l'angolo della lancetta scansionando raggi dal centro del quadrante.
    Ritorna (angolo_deg, line_coords, ref_coords, limit_coords, min_coords)
    dove 0° = ore 12, + = senso orario.
    """
    h, w = dial_gray.shape[:2]
    cx = w / 2.0 + center_offset[0]
    cy = h / 2.0 + center_offset[1]

    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    norm = clahe.apply(dial_gray)
    blur = cv2.GaussianBlur(norm, (3, 3), 0)

    r_min = max(6, int(min(h, w) * 0.12))
    r_max = max(r_min + 10, int(min(h, w) * 0.44))

    best_score = -1e9
    best_angle = None
    best_tip = None

    for deg in range(-180, 181):
        rad = math.radians(deg)
        dx = math.sin(rad)
        dy = -math.cos(rad)

        dark_vals = []
        steps = max(10, r_max - r_min)
        for s in range(steps):
            r = r_min + (r_max - r_min) * (s / max(1, steps - 1))
            px = int(round(cx + dx * r))
            py = int(round(cy + dy * r))
            if 0 <= px < w and 0 <= py < h:
                dark_vals.append(255.0 - float(blur[py, px]))

        if len(dark_vals) < 5:
            continue

        arr = np.array(dark_vals)
        mean_dark = float(np.mean(arr))
        min_dark = float(np.min(arr))
        score = 0.7 * mean_dark + 0.3 * min_dark

        if score > best_score:
            best_score = score
            best_angle = float(deg)
            best_tip = ray_endpoint(cx, cy, deg, r_max)

    cx_i, cy_i = int(round(cx)), int(round(cy))
    ref = (cx_i, cy_i, cx_i, max(0, cy_i - r_max))

    lim_x, lim_y = ray_endpoint(cx, cy, limit_angle_deg, r_max)
    limit_line = (cx_i, cy_i, lim_x, lim_y)

    min_x, min_y = ray_endpoint(cx, cy, min_angle_deg, r_max)
    min_line = (cx_i, cy_i, min_x, min_y)

    if best_angle is None or best_tip is None:
        return None, None, ref, limit_line, min_line

    line = (cx_i, cy_i, best_tip[0], best_tip[1])
    return best_angle, line, ref, limit_line, min_line


def classify_pressure_state(deg_val: float, zero_tol: float = 0.5) -> str:
    if abs(deg_val) <= zero_tol:
        return "start_pressure"
    if deg_val < -zero_tol:
        return "low_pressure"
    return "in_pressure"


def on_connect(client, userdata, flags, reason_code, properties=None):
    print(f"MQTT connesso (rc={reason_code}). Sottoscrizione a [{MQTT_EDIT_TOPIC}]")
    client.subscribe(MQTT_EDIT_TOPIC, qos=1)


def on_message(client, userdata, msg):
    global LIMIT_ANGLE_DEG, INRANGE_INTERVAL_SEC
    raw = msg.payload.decode("utf-8", errors="replace").strip()
    try:
        data = json.loads(raw)
        if not isinstance(data, dict):
            print(f"Payload edit ignorato (non è un oggetto JSON): {raw}")
            return

        new_limit = data.get("LIMIT_ANGLE_DEG", data.get("limit_angle_deg"))
        new_interval = data.get("INRANGE_INTERVAL_SEC", data.get("inrange_interval_sec"))

        with config_lock:
            if new_limit is not None:
                LIMIT_ANGLE_DEG = float(new_limit)
            if new_interval is not None:
                val_int = float(new_interval)
                if val_int <= 0:
                    raise ValueError("INRANGE_INTERVAL_SEC deve essere > 0")
                INRANGE_INTERVAL_SEC = val_int

            print(
                f"Configurazione aggiornata da [{MQTT_EDIT_TOPIC}]: "
                f"LIMIT_ANGLE_DEG={LIMIT_ANGLE_DEG}, INRANGE_INTERVAL_SEC={INRANGE_INTERVAL_SEC}"
            )
    except Exception as exc:
        print(f"Errore parsing payload su [{MQTT_EDIT_TOPIC}] ('{raw}'): {exc}")


def create_mqtt_client() -> mqtt.Client:
    try:
        client = mqtt.Client(callback_api_version=mqtt.CallbackAPIVersion.VERSION2, client_id=MQTT_CLIENT_ID)
    except AttributeError:
        client = mqtt.Client(client_id=MQTT_CLIENT_ID)
    client.on_connect = on_connect
    client.on_message = on_message
    return client


def publish_mqtt(client: mqtt.Client, topic: str, payload_dict: dict):
    payload_str = json.dumps(payload_dict, indent=2)
    try:
        info = client.publish(topic, payload=payload_str, qos=1, retain=False)
        info.wait_for_publish(timeout=5.0)
        print(f"MQTT inviato su [{topic}]:\n{payload_str}")
    except Exception as exc:
        print(f"Errore invio MQTT verso {MQTT_BROKER}:{MQTT_PORT}: {exc}")


def main():
    last_mqtt_sent = 0.0
    mqtt_client = create_mqtt_client()

    try:
        mqtt_client.connect(MQTT_BROKER, MQTT_PORT, keepalive=30)
    except Exception as exc:
        print(f"Connessione iniziale MQTT fallita ({MQTT_BROKER}:{MQTT_PORT}): {exc}")

    mqtt_client.loop_start()

    try:
        while True:
            start = time.time()

            with config_lock:
                current_limit_angle = LIMIT_ANGLE_DEG
                current_inrange_interval = INRANGE_INTERVAL_SEC

            frame = grab_frame(RTSP_URL)

            if frame is not None:
                h_img, w_img = frame.shape[:2]
                x, y, w, h = ROI
                x2, y2 = min(w_img, x + w), min(h_img, y + h)
                x1, y1 = max(0, x), max(0, y)

                roi = frame[y1:y2, x1:x2]
                aligned = rotate_image(roi, ROTATION_DEG)
                gray = cv2.cvtColor(aligned, cv2.COLOR_BGR2GRAY)

                angle, line, ref, limit_line, min_line = detect_needle_angle(
                    gray,
                    center_offset=CENTER_OFFSET,
                    min_angle_deg=MIN_ANGLE_DEG,
                    limit_angle_deg=current_limit_angle,
                )
                debug_img = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)

                if ref is not None:
                    cv2.line(debug_img, (ref[0], ref[1]), (ref[2], ref[3]), (0, 0, 255), 2)
                if min_line is not None:
                    cv2.line(debug_img, (min_line[0], min_line[1]), (min_line[2], min_line[3]), (255, 0, 0), 2)
                if limit_line is not None:
                    cv2.line(debug_img, (limit_line[0], limit_line[1]), (limit_line[2], limit_line[3]), (0, 255, 0), 2)

                if angle is not None:
                    deg_val = round(angle, 1)
                    stato = classify_pressure_state(deg_val, ZERO_TOLERANCE_DEG)

                    if line is not None:
                        cv2.line(debug_img, (line[0], line[1]), (line[2], line[3]), (0, 255, 255), 2)

                    print(
                        f"Angolo: {deg_val} deg | Stato: {stato} | "
                        f"MaxRef: {current_limit_angle} deg | Interval: {current_inrange_interval}s"
                    )

                    now = time.time()
                    if now - last_mqtt_sent >= current_inrange_interval:
                        publish_mqtt(
                            mqtt_client,
                            MQTT_TOPIC,
                            {
                                "stato": stato,
                                "degrees": deg_val,
                            },
                        )
                        last_mqtt_sent = now
                else:
                    print("Lancetta non rilevata in questo frame.")

                cv2.imwrite("debug_ultimo.jpg", debug_img)
            else:
                print("Errore lettura frame dallo stream.")

            effective_sleep = min(CHECK_INTERVAL_SEC, current_inrange_interval)
            elapsed = time.time() - start
            time.sleep(max(0.1, effective_sleep - elapsed))
    finally:
        mqtt_client.loop_stop()
        mqtt_client.disconnect()


if __name__ == "__main__":
    main()