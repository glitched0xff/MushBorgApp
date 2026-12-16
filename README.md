# MUSHBORG 
Grow mushroom easy

## Mushborg è:

1. Un applicativo di gestione del processo di lavorazione della produzione di funghi in ogni suo aspetto. Dalla creazione di nuovi “inoculi” e di spawn fino alla raccolta, conservando la storia del singolo elemento per una migliore gestione della “coltivazione”
2. Uno strumento per organizzare le fasi produttive con calendario, diario e un elenco delle cose da fare
3. Un applicativo di telemetria e controllo flessibile dell’ambiente di produzione che permette di acquisire dati e mantenere la storia di produzione

[Presentazione progetto](https://docs.google.com/presentation/d/1jiARf5I_i4XVHW7P7fHhvMNJuPiJO22C6u0J-STeSTs/edit?slide=id.p#slide=id.p)

[Installazione tramite Docker (consigliata)](https://github.com/glitched0xff/MushBorgApp/blob/main/INSTALLAZIONE_DOCKER.md)


[Installazione manuale](https://github.com/glitched0xff/MushBorgApp/blob/main/INSTALLAZIONE.md)

[Installazione VM](https://github.com/glitched0xff/MushBorgApp/blob/main/INSTALLAZIONEVM.md)

# Update

## Aggiornamento versione 1.02 16-12-2026

- Bugfix su logica e interfaccia
- Bugfix su docker-compose in utility/docker
- Inserimento tracciabilità step: è stata inserita una nuova funzione che tiene traccia di step obbligatori e ne calcola la distanza in giorni. Gli step sono fissi, la descrizione è personalizzabile dal DB nella tabella *mushborg.steps*. Questa funzionalità permette un immediata visualizzazione dal tempo intercorso tra un step e l'altro, ad es. tra il plrimo e il secondo flush, o tra la velocità di una colonizzazione e l'altra.
- Magazziono DUMP: Il magazzino dump è un area vistuale dove vengono scaricati gli elementi quando vengono eliminati così da alleggerire la gestione dei magazzini di produzione.
- Aggiunta script in python per il controllo remoto di un manometro analogico intallato sulla pp. [Maggiori info](utility/ipGaugeRTSP/README.md)

Se hai già installato Mushborg leggi la guida per l'aggiornamento [UPDATE-1.0.2-261216.md] (./UPDATE-1.0.2-261216.md)

Prima dell'aggiornamento è consigliato fare un backup del database.
