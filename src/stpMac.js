const { execFile } = require('child_process');

function stampaTSPLsuMac(nomeCodaStampante, payloadTSPL) {
  return new Promise((resolve, reject) => {
    // Esegue: lp -d <Nome_Stampante> -o raw
    const processo = execFile('lp', ['-d', nomeCodaStampante, '-o', 'raw'], (error, stdout, stderr) => {
      if (error) {
        return reject(new Error(`Errore lp: ${stderr || error.message}`));
      }
      resolve(stdout.trim());
    });

    // Scrive i comandi TSPL nello stdin di lp e chiude lo stream
    processo.stdin.write(payloadTSPL);
    processo.stdin.end();
  });
}

function stampaTestTestina(nomeCodaStampante) {
  // Il comando BOX stampa un rettangolo pieno (x, y, x_end, y_end, spessore). 
  // Spessore 1 con riempimento pieno o un box con larghezza pari all'area utile stampa un blocco solido.
  const tsplTest = [
    'SIZE 40 mm, 30 mm',
    'GAP 2 mm, 0 mm',
    'DIRECTION 1',
    'CLS',
    // Stampa un blocco nero pieno da X=10, Y=10 fino a X=310, Y=230 (quasi tutta l'etichetta)
    'BOX 10,10,310,230,300', // Un valore di spessore molto alto o box pieno riempie l'area
    'PRINT 1,1',
    ''
  ].join('\r\n');

  const child = execFile('lp', ['-d', nomeCodaStampante, '-o', 'raw'], (error, stdout, stderr) => {
    if (error) {
      console.error(`Errore di stampa: ${stderr || error.message}`);
      return;
    }
    console.log('Test inviato con successo:', stdout.trim());
  });

  child.stdin.write(tsplTest);
  child.stdin.end();
}

function stampaEscPos(nomeCodaStampante) {
  // Comandi ESC/POS: Inizializza stampante (ESC @), Scrivi testo, Avanzamento carta
  const escPosData = Buffer.from([
    0x1B, 0x40,                    // ESC @ (Inizializzazione stampante)
    0x48, 0x65, 0x6C, 0x6C, 0x6F,  // "Hello"
    0x0A,                          // Newline (\n)
    0x1D, 0x56, 0x42, 0x03         // Comando di taglio/avanzamento (se supportato)
  ]);

  const child = execFile('lp', ['-d', nomeCodaStampante, '-o', 'raw'], (error, stdout, stderr) => {
    if (error) {
      console.error(`Errore: ${stderr || error.message}`);
      return;
    }
    console.log('Inviato ESC/POS:', stdout.trim());
  });

  child.stdin.write(escPosData);
  child.stdin.end();
}



// Esempio di utilizzo con l'etichetta precedente:
const tspl = [
  'SIZE 40 mm, 30 mm',
  'GAP 2 mm, 0 mm',
  'DIRECTION 1',
  'CLS',
  'QRCODE 40,15,M,5,A,0,"SPOS26M16IS000"',
  'TEXT 240,20,"2",90,1,1,"16-11-26"',
  'TEXT 40,210,"2",0,1,1,"SPOS26M16IS000"',
  'PRINT 1,1',
  ''
].join('\r\n');

//stampaTestTestina('Clabel__CT221B');
stampaEscPos('Clabel__CT221B');

// stampaTSPLsuMac('Clabel__CT221B', tspl)
//   .then(res => console.log('Inviato alla coda:', res))
//   .catch(err => console.error(err));