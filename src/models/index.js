//const dbConfig = require("../config/db.config.js");

const Sequelize = require("sequelize");

// Se IS_DOCKER è true, usa tassativamente il nome del servizio Docker "mariadb". 
// Altrimenti usa il valore del file .env (localhost).
const HOST = process.env.IS_DOCKER === "true" ? "mariadb" : (process.env.HOST || "localhost");

const USER = process.env.USERDB;
const PASSWORD = process.env.PASSWORDDB;
const DB = process.env.DB;
const DIALECT = process.env.DIALECT || "mariadb";

console.log(`Connessione in corso a ${DIALECT}://${USER}@${HOST}/${DB}...`);

const sequelize = new Sequelize(DB, USER, PASSWORD, {
  host: HOST,
  dialect: DIALECT,
  logging: false,
  dialectOptions: {
    connectTimeout: 15000 // Dai a MariaDB 15 secondi per l'handshake iniziale dentro Docker
  },
  pool: {
    max: (typeof dbConfig !== 'undefined' && dbConfig?.pool?.max) || 5,
    min: (typeof dbConfig !== 'undefined' && dbConfig?.pool?.min) || 0,
    acquire: (typeof dbConfig !== 'undefined' && dbConfig?.pool?.acquire) || 30000,
    idle: (typeof dbConfig !== 'undefined' && dbConfig?.pool?.idle) || 10000,
  }
});


// const sequelize = new Sequelize(dbConfig.DB, dbConfig.USER, dbConfig.PASSWORD, {
//   host: dbConfig.HOST,
//   dialect: "mariadb",
//   //operatorsAliases: false,
//   //logging:console.log,
//   database:dbConfig.DB,
//   logging: false,
//   pool: {
//     max: dbConfig.pool.max,
//     min: dbConfig.pool.min,
//     acquire: dbConfig.pool.acquire,
//     idle: dbConfig.pool.idle,
//   }
// });

const db = {};

db.Sequelize = Sequelize;
db.sequelize = sequelize;

db.user = require("./user.model.js")(sequelize, Sequelize);
db.sensorData = require("./sensorData.model.js")(sequelize, Sequelize);
db.storage = require("./storage.model.js")(sequelize, Sequelize);
// db.device = require("./device.model.js")(sequelize, Sequelize);

// db.associateActuator = require("./associateActuator.model.js")(sequelize, Sequelize);
// db.associateSensor = require("./associateSensor.model.js")(sequelize, Sequelize);
// db.associateAllarm = require("./associateAllarm.model.js")(sequelize, Sequelize);

db.toDo = require("./toDo.model.js")(sequelize, Sequelize);
db.unknowMessage = require("./unknowMessage.model.js")(sequelize, Sequelize);
db.calendar = require("./calendar.model.js")(sequelize, Sequelize);
db.calendarCategory = require("./calendarCategory.model.js")(sequelize, Sequelize);
db.diaryNote = require("./diaryNote.model.js")(sequelize, Sequelize);
// Managment
db.materialCategory = require("./management/materialCategory.model.js")(sequelize, Sequelize);
db.rawMaterial = require("./management/rawMaterial.model.js")(sequelize, Sequelize);
db.supplier = require("./management/supplier.model.js")(sequelize, Sequelize);
db.recipeElement = require("./management/recipeElement.model.js")(sequelize, Sequelize);
 db.pretreatment = require("./management/pretreatment.model.js")(sequelize, Sequelize);

db.recipe = require("./management/recipes.model.js")(sequelize, Sequelize);
db.substrateElement = require("./management/substrateElement.model.js")(sequelize, Sequelize);
db.substrate = require("./management/substrate.model.js")(sequelize, Sequelize);
db.species = require("./management/species.model.js")(sequelize, Sequelize);
db.strain = require("./management/strain.model.js")(sequelize, Sequelize);
 db.spawn = require("./management/spawn.model.js")(sequelize, Sequelize);
 db.propagation = require("./management/propagation.model.js")(sequelize, Sequelize);
 db.fructification = require("./management/fructification.model.js")(sequelize, Sequelize);
 db.container = require("./management/container.model.js")(sequelize, Sequelize);
 db.containerType = require("./management/containerType.model.js")(sequelize, Sequelize);
 db.inoculum = require("./management/inoculum.model.js")(sequelize, Sequelize);

 db.dDOption = require("./dropDownOption.model.js")(sequelize, Sequelize);

 db.mushElement = require("./management/mushElement.model.js")(sequelize, Sequelize);
 db.mushElementNote = require("./management/mushElementNote.model.js")(sequelize, Sequelize);
 db.seed = require("./management/seed.model.js")(sequelize, Sequelize);
 db.movimentation = require("./management/movimentation.model.js")(sequelize, Sequelize);
 db.mushElementHarvest = require("./management/mushElementHarvest.model.js")(sequelize, Sequelize);
 
 db.speciesTemplate = require("./management/speciesTemplate.model.js")(sequelize, Sequelize);
 
 db.orderDestination = require("./management/orderDestination.model.js")(sequelize, Sequelize);
 db.productionOrder = require("./management/productionOrder.model.js")(sequelize, Sequelize);
 db.pastorizzazioneBatch = require("./management/pastorizzazioneBatch.model.js")(sequelize, Sequelize);

 db.sensorHomeAssistant = require("./sensorHomeAssistant.model.js")(sequelize, Sequelize);

 /** Gestione degli step di avanzamento */
db.step= require("./management/step.model.js")(sequelize, Sequelize); 
db.mushElementStep=require("./management/mushElementStep.js")(sequelize, Sequelize);  

db.orderDestination.associate(db)
db.productionOrder.associate(db)

 
db.seed.associate(db)
db.strain.associate(db)
db.species.associate(db)
db.spawn.associate(db)
db.substrate.associate(db)
db.substrateElement.associate(db)
db.propagation.associate(db)
db.container.associate(db)
db.mushElementNote.associate(db)
db.mushElement.associate(db)
db.materialCategory.associate(db)
db.rawMaterial.associate(db)
db.pretreatment.associate(db)

db.step.associate(db)
db.mushElementStep.associate(db)


module.exports = db;