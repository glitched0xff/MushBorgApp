# Tapo Gauge Monitor

Applicativo in **Python** ) per acquisire il flusso video RTSP di una telecamera **TP-Link Tapo TC70** (o altra telercamera), ritagliare e raddrizzare il quadrante di un manometro, rilevare l'angolo della lancetta tramite scansione radiale e pubblicare periodicamente lo stato su **MQTT** (con aggiornamento a caldo di soglia e intervallo).

---

## Struttura del repository

* **`step1_frame.py`** — Modulo di acquisizione frame RTSP (`grab_frame`) e utility di calibrazione visiva che salva `frame_test.jpg` e `frame_griglia.jpg` per individuare la `ROI` del manometro.
* **`monitor_manometro.py`** — Script principale di monitoraggio continuo: ritaglia la `ROI`, applica rotazione e offset del centro, calcola l'angolo della lancetta (`0°` = ore 12, `+` = senso orario, `-` = senso antiorario), salva `debug_ultimo.jpg` con i riferimenti visivi e invia i messaggi MQTT.

---

## Requisiti e installazione (macOS)

1. Crea e attiva un ambiente virtuale nella cartella del progetto:
   ```bash
   mkdir -p ~/tapo-gauge && cd ~/ip-gauge
   python3 -m venv .venv
   source .venv/bin/activate
   ```
2. Installa le dipendenze Python:
   ```bash
   pip install --upgrade pip
   pip install opencv-python numpy paho-mqtt
   ```
3. *(Opzionale ma consigliato su macOS)* Installa `ffmpeg` tramite Homebrew come fallback per la decodifica RTSP:
   ```bash
   brew install ffmpeg
   ```

> **Nota sull'URL RTSP se stai utilizzando telecamere TAPO:** usa le credenziali dell'**Account Telecamera** configurato nell'app Tapo (non quelle dell'account TP-Link) e codifica eventuali caratteri speciali nella password (ad esempio `#` va scritto come `%23`).

---

## Variabili da configurare

### In `step1_frame.py`
* **`RTSP_URL`**: URL dello stream RTSP della telecamera (es. `rtsp://UTENTE:PASSWORD@IP:554/stream2`, usando `/stream2` per un flusso più leggero o `/stream1` per l'alta risoluzione).

### In `monitor_manometro.py`
* **Connessione e MQTT:**
  * `RTSP_URL`: URL dello stream RTSP della telecamera.
  * `MQTT_BROKER`: indirizzo IP del broker MQTT (es. `"192.168.1.101"`).
  * `MQTT_PORT`: porta del broker MQTT (default `1883`).
  * `MQTT_TOPIC`: topic su cui vengono pubblicati i dati letti (`"mushborg/pressureCam"`).
  * `MQTT_EDIT_TOPIC`: topic in ascolto per aggiornare parametri a caldo (`"mushborg/pressurecam/edit"`).
  * `MQTT_CLIENT_ID`: identificativo del client MQTT.
  * `INRANGE_INTERVAL_SEC`: intervallo minimo in secondi tra un invio MQTT e il successivo.
* **Geometria e soglie del manometro:**
  * `ROI`: tupla `(x, y, larghezza, altezza)` in pixel per ritagliare il manometro dal frame.
  * `ROTATION_DEG`: gradi di rotazione per raddrizzare il quadrante (`+` antiorario, `-` orario).
  * `CENTER_OFFSET`: tupla `(dx, dy)` in pixel per allineare il centro del quadrante (perno della lancetta) rispetto al crop.
  * `MIN_ANGLE_DEG`: angolo minimo di riferimento in gradi rispetto alle ore 12 (linea blu su `debug_ultimo.jpg`).
  * `LIMIT_ANGLE_DEG`: angolo massimo di riferimento in gradi rispetto alle ore 12 (linea verde su `debug_ultimo.jpg`; modificabile anche via MQTT).
  * `ZERO_TOLERANCE_DEG`: tolleranza in gradi attorno a `0.0` per classificare `start_pressure`.
  * `CHECK_INTERVAL_SEC`: intervallo base in secondi tra un campionamento e il successivo.

---

## Come usarlo

### 1. Calibrazione iniziale con `step1_frame.py`
Esegui lo script per catturare un frame e generare la griglia di riferimento ogni `100` pixel:

```bash
python step1_frame.py
open frame_griglia.jpg
```

Usa `frame_griglia.jpg` per ricavare `ROI = (x, y, larghezza, altezza)` intorno al manometro.

### 2. Avvio del monitoraggio con `monitor_manometro.py`
Imposta `ROI`, `ROTATION_DEG` e `CENTER_OFFSET`, poi avvia lo script (usando `caffeinate -i` se vuoi evitare che il Mac vada in stop durante il monitoraggio):

```bash
caffeinate -i python monitor_manometro.py
```

Puoi aprire `debug_ultimo.jpg` con **Anteprima** per verificare in tempo reale il centro e le linee di riferimento:
* **Rossa:** `0°` (verso l'alto)
* **Blu:** `MIN_ANGLE_DEG`
* **Verde:** `LIMIT_ANGLE_DEG`
* **Gialla:** lancetta rilevata

---

## Messaggi MQTT

### Uscita — Topic `mushborg/pressureCam`
Inviato periodicamente ogni `INRANGE_INTERVAL_SEC` quando la lancetta viene rilevata:

```json
{
  "stato": "in_pressure",
  "degrees": 12.4
}
```

Valori di `"stato"` in base a `degrees` (con tolleranza `ZERO_TOLERANCE_DEG`):
* `"low_pressure"` per `degrees < -ZERO_TOLERANCE_DEG`
* `"start_pressure"` per `-ZERO_TOLERANCE_DEG <= degrees <= ZERO_TOLERANCE_DEG`
* `"in_pressure"` per `degrees > ZERO_TOLERANCE_DEG`

### Ingresso — Topic `mushborg/pressurecam/edit`
Permette di aggiornare `LIMIT_ANGLE_DEG` e/o `INRANGE_INTERVAL_SEC` a caldo inviando un oggetto JSON:

```json
{
  "LIMIT_ANGLE_DEG": 23.0,
  "INRANGE_INTERVAL_SEC": 30.0
}
```

Esempio da terminale con `mosquitto_pub`:

```bash
mosquitto_pub -h 192.168.1.101 -t "mushborg/pressurecam/edit" -m '{"LIMIT_ANGLE_DEG":23.0,"INRANGE_INTERVAL_SEC":30.0}'
```