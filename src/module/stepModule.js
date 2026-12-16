/** stepModule gestisce l'annotazione degli step per poter calcolare gli intervalli tra uno step e l'altro */
const { QueryTypes } = require('sequelize');
const db = require('../models');
const moment= require("moment")

/** recupera i dati dello step */
const giveStepData = async (stepCode) => {
  const stepData = await db.step.findOne({
    where: { step_code: stepCode, is_active: true },
  });
  return stepData;
};

/** Crea lo step */
const saveStep = async (idElement, stepCode, recordedAt = new Date(), options = {}) => {
  const stepData = await giveStepData(stepCode);
  if (!stepData) {
    throw new Error(`Step non trovato o non attivo per codice: ${stepCode}`);
  }
  const lastStep = await db.mushElementStep.findOne({
    where: { element_id: idElement },
    attributes: ['recorded_at'],
    order: [
      ['recorded_at', 'DESC'],
      ['id', 'DESC'],
    ],
    raw: true,
  });
  let diffDate=0
  if (lastStep){
    diffDate= moment(recordedAt).diff(moment(lastStep.recorded_at), 'days')
  }
  let result=await db.mushElementStep.create({
    element_id: idElement,
    step_id: stepData.id,
    recorded_at: recordedAt,
    source: options.source || null,
    notes: options.notes || null,
    daypassed: diffDate
  });
  return result
};

/**
 * Controlla la presenza di uno step
 */
const checkStep = async (idElement, stepCode) => {
  const stepData = await giveStepData(stepCode);
  if (!stepData) {
    throw new Error(`Step non trovato o non attivo per codice: ${stepCode}`);
  }
  let result = await db.mushElementStep.findOne({
    where: { element_id: idElement, step_id: stepData.id },
  });
  result=result?true:false
  return result;
};
/**
 * Ricostruisce tutto il percorso tramite gli step e restituisce gli intervalli 
 */
const checkPath = async (idElement) => {
  if (!idElement) {
    throw new Error('idElement mancante in checkPath');
  }
  // const result = await db.sequelize.query(
  //   `
  //   SELECT
  //       mes.id AS event_id,
  //       mes.element_id,
  //       s.step_code,
  //       s.name AS step_description,
  //       s.phase,
  //       s.color,
  //       s.borderColor,
  //       mes.recorded_at,
  //       LAG(mes.recorded_at) OVER (
  //           ORDER BY mes.recorded_at ASC, mes.id ASC
  //       ) AS previous_recorded_at,
  //       TIMESTAMPDIFF(
  //           SECOND,
  //           LAG(mes.recorded_at) OVER (ORDER BY mes.recorded_at ASC, mes.id ASC),
  //           mes.recorded_at
  //       ) AS delta_seconds,
  //       ROUND(
  //           TIMESTAMPDIFF(
  //               MINUTE,
  //               LAG(mes.recorded_at) OVER (ORDER BY mes.recorded_at ASC, mes.id ASC),
  //               mes.recorded_at
  //           ) / 60.0,
  //           2
  //       ) AS delta_hours,
  //       ROUND(
  //           TIMESTAMPDIFF(
  //               MINUTE,
  //               LAG(mes.recorded_at) OVER (ORDER BY mes.recorded_at ASC, mes.id ASC),
  //               mes.recorded_at
  //           ) / 1440.0,
  //           2
  //       ) AS delta_days
  //   FROM mushElementSteps mes
  //   INNER JOIN steps s
  //       ON s.id = mes.step_id
  //   WHERE mes.element_id = :idElement
  //   ORDER BY mes.recorded_at ASC, mes.id ASC
  //   `,
  //   {
  //     replacements: { idElement },
  //     type: QueryTypes.SELECT,
  //   }
  // );
  const result = await db.sequelize.query(
  `
  SELECT
      mes.id AS event_id,
      mes.element_id,
      s.step_code,
      s.name AS step_description,
      s.phase,
      s.color,
      s.borderColor,
      mes.recorded_at,
      mes.daypassed AS delta_days
  FROM mushElementSteps mes
  INNER JOIN steps s
      ON s.id = mes.step_id
  WHERE mes.element_id = :idElement
  ORDER BY mes.recorded_at ASC, mes.id ASC
  `,
  {
    replacements: { idElement },
    type: QueryTypes.SELECT,
  }
);
  return result;
};
/**
 * restituisce la configurazione degli step nella tabella steps
 */
const stepConfig = async () =>{
    let result= await db.step.findAll()
    return result
}
/**
 * restituisce gli step di un elemento
 */
const giveElementStep = async(idElement) =>{
  let result = await db.mushElementStep.findAll({
                where: { element_id: idElement },
                order: [["created_at", "ASC"]],
                include: [{
                  model: db.step,
                  as: "step", // verifica che corrisponda all'alias definito nell'associazione
                  attributes: ["step_code","sort_order"]
                }],
                raw: true
              });

  result = result.map(({ "step.step_code": step_code, ...originalField }) => ({
    ...originalField,
    step_code
  }));
  result = result.map(({ "step.sort_order": sort_order, ...originalField }) => ({
    ...originalField,
    sort_order
  }));
  return result
}
/**
 * restituisce solo i messaggi selezionabili
 */
const getAvailableSteps = async (idElement) => {
  if (!idElement) {
    throw new Error('idElement mancante in getAvailableSteps');
  }

  // 1. Carica tutti gli step attivi ordinati
  const allSteps = await db.step.findAll({
    where: { is_active: true },
    order: [['sort_order', 'ASC']],
    raw: true,
  });

  // 2. Carica gli step già registrati per questo elemento
  const recordedRows = await db.mushElementStep.findAll({
    where: { element_id: idElement },
    include: [
      {
        model: db.step,
        as: 'step',
        attributes: ['step_code', 'sort_order'],
      },
    ],
  });

  const recordedCodes = new Set(
    recordedRows.map((r) => r.step?.step_code).filter(Boolean)
  );
  const has = (code) => recordedCodes.has(code);
  const SYSTEM_ONLY_CODES = new Set([
  'S01',
  'S06',
  'S08a',
  'S08b',
  'S10a',
  'S10b',
  'S12a',
  'S12b',
  'S13',
]);
  // Calcola il livello massimo di propagazione già raggiunto (opzionale)
  const maxPropagationOrder = recordedRows
    .filter((r) => ['S02', 'S03', 'S04', 'S05'].includes(r.step?.step_code))
    .reduce((max, r) => Math.max(max, r.step.sort_order), 0);

  const isDisposed = has('S13');

  const evaluateRule = (step) => {
    const code = step.step_code;
    const isSystemStep = SYSTEM_ONLY_CODES.has(code);

    if (isDisposed) {
      return { selectable: false, reason: 'Elemento già eliminato (S13)' };
    }

    if (isSystemStep) {
      return {
        selectable: false,
        reason: 'Step di sistema: non inseribile manualmente',
      };
    }

    if (has(code)) {
      return { selectable: false, reason: 'Step già registrato' };
    }

    switch (code) {
      case 'S01':
        return recordedCodes.size === 0
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Inoculo già effettuato' };

      case 'S02':
      case 'S03':
      case 'S04':
      case 'S05':
        if (!has('S01')) {
          return { selectable: false, reason: 'Richiede S01 (Inoculo)' };
        }
        if (has('S06')) {
          return { selectable: false, reason: 'Non selezionabile dopo messa a frutto (S06)' };
        }
        if (step.sort_order <= maxPropagationOrder) {
          return { selectable: false, reason: 'Livello di propagazione già superato' };
        }
        return { selectable: true, reason: null };

      /**
       case 'S02':
      case 'S03':
      case 'S04':
      case 'S05':
        if (!has('S01')) {
          return { selectable: false, reason: 'Richiede S01 (Inoculo)' };
        }
        if (has('S06')) {
          return { selectable: false, reason: 'Non selezionabile dopo messa a frutto (S06)' };
        }
        return { selectable: true, reason: null };*/
      case 'S06':
        return has('S01')
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Richiede S01 (Inoculo)' };

      case 'S07':
        if (!has('S06')) {
          return { selectable: false, reason: 'Richiede S06 (Messa a frutto)' };
        }
        if (has('S08a')) {
          return { selectable: false, reason: 'Non selezionabile dopo inizio 1° flush (S08a)' };
        }
        return { selectable: true, reason: null };

      case 'S08a':
        return has('S06')
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Richiede S06 (Messa a frutto)' };

      case 'S08b':
        return has('S08a')
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Richiede S08a (Inizio 1° flush)' };

      case 'W01a':
        if (!has('S08b')) {
          return { selectable: false, reason: 'Richiede fine 1° flush (S08b)' };
        }
        if (has('S09') || has('S10a')) {
          return { selectable: false, reason: 'Ciclo 2 già avviato' };
        }
        return { selectable: true, reason: null };

      case 'W01b':
        return has('W01a')
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Richiede uscita in lavorazione 1 (W01a)' };

      case 'S09':
        if (!has('S08b')) {
          return { selectable: false, reason: 'Richiede fine 1° flush (S08b)' };
        }
        if (has('W01a') && !has('W01b')) {
          return { selectable: false, reason: 'Elemento ancora in lavorazione 1 (attende W01b)' };
        }
        if (has('S10a')) {
          return { selectable: false, reason: 'Non selezionabile dopo inizio 2° flush (S10a)' };
        }
        return { selectable: true, reason: null };

      case 'S10a':
        if (!has('S08b')) {
          return { selectable: false, reason: 'Richiede fine 1° flush (S08b)' };
        }
        if (has('W01a') && !has('W01b')) {
          return { selectable: false, reason: 'Elemento ancora in lavorazione 1 (attende W01b)' };
        }
        return { selectable: true, reason: null };

      case 'S10b':
        return has('S10a')
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Richiede S10a (Inizio 2° flush)' };

      case 'W02a':
        if (!has('S10b')) {
          return { selectable: false, reason: 'Richiede fine 2° flush (S10b)' };
        }
        if (has('S11') || has('S12a')) {
          return { selectable: false, reason: 'Ciclo 3 già avviato' };
        }
        return { selectable: true, reason: null };

      case 'W02b':
        return has('W02a')
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Richiede uscita in lavorazione 2 (W02a)' };

      case 'S11':
        if (!has('S10b')) {
          return { selectable: false, reason: 'Richiede fine 2° flush (S10b)' };
        }
        if (has('W02a') && !has('W02b')) {
          return { selectable: false, reason: 'Elemento ancora in lavorazione 2 (attende W02b)' };
        }
        if (has('S12a')) {
          return { selectable: false, reason: 'Non selezionabile dopo inizio 3° flush (S12a)' };
        }
        return { selectable: true, reason: null };

      case 'S12a':
        if (!has('S10b')) {
          return { selectable: false, reason: 'Richiede fine 2° flush (S10b)' };
        }
        if (has('W02a') && !has('W02b')) {
          return { selectable: false, reason: 'Elemento ancora in lavorazione 2 (attende W02b)' };
        }
        return { selectable: true, reason: null };

      case 'S12b':
        return has('S12a')
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Richiede S12a (Inizio 3° flush)' };

      case 'S13':
        return has('S01')
          ? { selectable: true, reason: null }
          : { selectable: false, reason: 'Richiede S01 (Inoculo)' };

      default:
        return { selectable: true, reason: null };
    }
  };

  return allSteps.map((step) => {
    const status = evaluateRule(step);
    return {
      id: step.id,
      step_code: step.step_code,
      name: step.name,
      phase: step.phase,
      sort_order: step.sort_order,
      color: step.color,
      borderColor: step.borderColor,
      isRecorded: has(step.step_code),
      isSelectable: status.selectable,
      disabledReason: status.reason,
    };
  }).sort((a, b) => Number(a.sort_order) - Number(b.sort_order)).filter((item) => item.isSelectable);
};


module.exports = { giveStepData, 
                   saveStep, 
                   checkStep, 
                   checkPath, 
                   stepConfig,
                   giveElementStep,
                   getAvailableSteps};