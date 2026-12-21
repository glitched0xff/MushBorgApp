/**
 * API mushElements element
 */

const express = require('express');
const router = express.Router();
const fileUpload = require('express-fileupload');
const converter = require('json-2-csv');
const fs = require('fs');
const path = require("path");
const {Jimp} = require("jimp")
const moment=require("moment")
const db = require("../../models");
const { where,fn,col,literal } = require('sequelize');
const { type } = require('os');
const { CLIENT_RENEG_LIMIT } = require('tls');
const QRCode = require('qrcode')
const {generateSync}=require("text-to-image")
const mergeImages = require('merge-base64');
const { Json } = require('sequelize/lib/utils');
const heicConverter=require("heic-convert")
const Op = db.Sequelize.Op;
const { v4: uuidv4 } = require('uuid');
const generatePdfReport= require("../../module/generatePdfReport")
const bioEfficencyLot=require ("../../module/BioEfficencyPropagation")
const stepFunc=require("../../module/stepModule")
const dropDownGenerator= require("../../module/dropDownGenerator");
const { log } = require('console');
const { diff } = require('util');


router.get('/',async  (req, res) => {
    
    let searchCode=req.query.searchCode?req.query.searchCode:false
    let filterCategory=req.query.filterCategory?req.query.filterCategory:false
    let pickReasonDD=await db.dDOption.findAll({where:{ddMenu:"pickReason"}})
    let active=req.query.active?parseInt(req.query.active):1
    let ratingStarValue=await db.dDOption.findAll({where:{ddMenu:"rankElement"},raw:true})
    res.render("management/mushElement",{searchCode:searchCode,
                                        pickReasonDD:pickReasonDD,
                                        filterCategory:filterCategory,
                                        active:active, ratingStarValue:ratingStarValue})
  });

router.get('/getAll',async  (req, res) => {
    //let filterCategory=req.query.filterCategory?req.query.filterCategory:false
     //console.log(req.query)
    let fromDate=req.query.fromDate?moment(req.query.fromDate):moment().subtract(2, 'months').startOf('month')
    let toDate=req.query.toDate?moment(req.query.toDate).endOf('day'):moment().endOf('day')
    let mushElements
    if(req.query.filterCategory || req.query.active || req.query.lotto){
        let where={}
        if (req.query.filterCategory) {
            where.type=req.query.filterCategory        
        }
        if (req.query.active) {
            where.active=req.query.active        
        }
        if (req.query.lotto) {
            where.codice= {
                [Op.like]: req.query.lotto+'%'
                }       
        }
        where.load_date={
                    [Op.between]: [fromDate.toDate(), toDate.toDate()] 
                    }
         mushElements=await db.mushElement.findAll({
                    where:where,
                    include: [{model: db.mushElementNote,attributes:[]},
                              {model: db.mushElementHarvest,attributes:[]},],
                    attributes: [
                                "id",
                                "element_code",
                                "type",
                                "stato",
                                "load_date",
                                "strainId",
                                "rank",
                                "active",
                             [fn("SUM", col("mushElementHarvests.harvest_weight")), "totalHarvestWeight"],
                                [fn("COUNT", col("mushElementNotes.id")), "totalNote"]
                    ],
                    group: ["mushElement.id"],
                    order:[['load_date', 'DESC']]
        })

    }
    // console.log(mushElements)
    if(mushElements){
        mushElements=JSON.parse(JSON.stringify(mushElements))
        
        for (let i = 0; i < mushElements.length; i++) {
            if (mushElements[i].strainId){
            let strain=await db.strain.findOne({where:{id:mushElements[i].strainId}, attributes:["species"],raw:true})
            mushElements[i].strainName=strain?strain.species:null
            }
        }
    }
    

    res.status(200).json({mushElements:mushElements,fromDate:fromDate, toDate:toDate})
});

router.put('/updateMushElement', async(req,res) => {
    // console.log(req.body)
    let idMushElement=req.body.idMushElement?req.body.idMushElement:false
    let data=req.body
    if (idMushElement!=false){
        await db.mushElement.update({
            pick_date:data.pick_date?moment(data.pick_date,"DD-MM-YYYY"):null,
            pick_reason:data.pick_reason?data.pick_reason:null,
            stato:data.stato,
            qt:data.qtElem,
            },{where:{id:idMushElement}})
        .then(result=>{
            res.status(200).json({data:result})
        })
        .catch(err =>{
            console.log(err)
            res.status(422).json({message:err}) 
        })
                
    } else {
        res.status(422).json()
    }
})

router.get('/singleMushElement',async  (req, res) => {
    //console.log(req.query)
    
    let titoloFiltro=""
    let filterCategory
    let mushElementId=false
    let ratingStarValue=await db.dDOption.findAll({where:{ddMenu:"rankElement"}})

    if(req.query.elementCode){
        let findPar=await db.mushElement.findOne({where:{element_code:req.query.elementCode}, attributes:['id','type']})
        if (findPar){
            mushElementId=findPar.id        
            filterCategory=findPar.type
        }else{
        //console.log(JSON.parse(JSON.stringify(findPar)))

            mushElementId=false
        }   
    }else{
        filterCategory=req.query.filterCategory?req.query.filterCategory.toUpperCase():null
        mushElementId=req.query.id?req.query.id:false
    }
     
    if (mushElementId!=false){
        let mushElement=await db.mushElement.findOne({where:{id:mushElementId,type:filterCategory},
                                                    include: [
                                                        {model: db.mushElementNote,attributes:[]},
                                                        {model: db.mushElementHarvest,attributes:[]}
                                                    ],
                                                    attributes: {
                                                        include: [[fn("SUM", col("mushElementHarvests.harvest_weight")), "totalHarvestWeight"],
                                                                [fn("COUNT", col("mushElementNotes.id")), "totalNote"]]
                                                    },
                                                    group: ["mushElement.id"] // serve il group by per fare l’aggregazione
                                                        })
                                                        // console.log(mushElement)
         let harvests= await db.mushElementHarvest.findAll({where:{mushElementId:mushElementId,type:mushElement.type}})
        mushElement=JSON.parse(JSON.stringify(mushElement))
        harvests=JSON.parse(JSON.stringify(harvests))
        mushElement.mushElementHarvests=harvests
                                                    
        let stageDD=await db.dDOption.findAll({where:{ddMenu:"stageMushElement"}})
        let pickReasonDD=await db.dDOption.findAll({where:{ddMenu:"pickReason"}})
        let parentElement
        let seeds
        if (filterCategory!=null)
       { switch (filterCategory) {
            case "INOCULUM":
                parentElement=await db.inoculum.findOne({where:{id:mushElement.relatedId},
                        include: [
                            {model:db.strain},
                            {model:db.substrate,include:[{model:db.substrateElement,include:[{model:db.rawMaterial}]},{model:db.recipe}]},
                            {model:db.container}
                        ]})
                titoloFiltro="inoculi"
                seeds=await db.seed.findAll({where:{relatedId:parentElement.id,typeDestination:"INOCULUM"}})
                break;
            case "SPAWN":
            parentElement=await db.spawn.findOne({where:{id:mushElement.relatedId},
                        include: [
                            {model: db.strain},
                            {model:db.substrate,include:[{model:db.substrateElement,include:[{model:db.rawMaterial}]},{model:db.recipe}]},
                            {model:db.container}
                        ]})
                titoloFiltro="spawn"
                seeds=await db.seed.findAll({where:{relatedId:parentElement.id,typeDestination:"SPAWN"}})
            break;
            case "CULTIVATION":
                parentElement=await db.propagation.findOne({where:{id:mushElement.relatedId},
                        include: [
                            // {model: db.spawn},
                            {model: db.strain},
                            {model:db.substrate,include:[{model:db.substrateElement,include:[{model:db.rawMaterial}]},{model:db.recipe}]},
                            {model:db.container}
                        ]})
                titoloFiltro="elementi coltivazione"
                seeds=await db.seed.findAll({where:{relatedId:parentElement.id,typeDestination:"CULTIVATION"}})
                break;
        }
        
        if (parentElement!=null){
            parentElement=JSON.parse(JSON.stringify(parentElement))
            mushElement=JSON.parse(JSON.stringify(mushElement))
            stageDD=JSON.parse(JSON.stringify(stageDD))
            pickReasonDD=JSON.parse(JSON.stringify(pickReasonDD))
            let pickReasonDesc="N.D."
            let stageDesc="--"
            pickReasonDD.forEach(el => {
                if (el.val===parseInt(mushElement.pick_reason)){
                    pickReasonDesc=el.txt
                }
            });
            stageDD.forEach(el => {
                if (el.val==mushElement.stage){
                    stageDesc=el.txt
                }
            });

            mushElement.pickReasonDesc=pickReasonDesc
            mushElement.stageDesc=stageDesc
            mushElement.load_date=moment(mushElement.load_date).format("DD-MM-YY")
            mushElement.expected_maturation_date=mushElement.expected_maturation_date?moment(mushElement.expected_maturation_date).format("DD-MM-YY"):"-"
            mushElement.real_maturation_date=mushElement.real_maturation_date?moment(mushElement.real_maturation_date).format("DD-MM-YY"):"-"
            mushElement.expected_fructification_date=mushElement.expected_fructification_date?moment(mushElement.expected_fructification_date).format("DD-MM-YY"):"-"
            mushElement.real_fructification_date=mushElement.real_fructification_date?moment(mushElement.real_fructification_date).format("DD-MM-YY"):"-"
            mushElement.pick_date=moment(mushElement.pick_date).format("DD-MM-YY")
            mushElement.pick_reason=mushElement.pick_reason?mushElement.pick_reason:"--"
            mushElement.stage=mushElement.stage
            mushElement.purchased=parentElement.purchased? "Sì" : "No"
            mushElement.storage= await db.storage.findAll({where:{id:mushElement.storageId}})
            switch (filterCategory) {
                case "INOCULUM":
                    mushElement.substrate_info=parentElement.substrate.name_substrate +" "+parentElement.substrate.recipe_name
                    mushElement.qt_info=mushElement.qt +" "+ parentElement.container.uom
                    mushElement.contenitore_info=parentElement.container.container_name
                case "SPAWN":
                    mushElement.substrate_info=parentElement.substrate.name_substrate +" "+parentElement.substrate.recipe_name
                    mushElement.qt_info=mushElement.qt +" "+ parentElement.container.uom
                    mushElement.contenitore_info=parentElement.container.container_name
                    break;
                case "CULTIVATION":
                    mushElement.cultivation_info=parentElement.spawn?parentElement.spawn.strain.species_code +" "+parentElement.spawn.strain.strain_name:"-"
                    mushElement.substrate_info=parentElement.substrate.name_substrate +" "+parentElement.substrate.recipe_name
                    mushElement.qt_info=mushElement.qt +" "+ parentElement.container.uom
                    mushElement.contenitore_info=parentElement.container.container_name
                    break;
            }
        }}
        let destination=await db.storage.findAll({where:{id:{
                                                    [Op.ne]: mushElement.storageId
                                                }}})
        let destinationDD=[]
        destination.forEach(elem => {
                destinationDD.push({val:elem.id,txt:elem.code_storage+" - "+elem.name_storage})
            });
        let step= await stepFunc.checkPath(mushElement.id)
        let stepConfig= await stepFunc.stepConfig() 


        res.render("management/mushElementZoom",{mushElement:mushElement,
                                                    stepConfig:stepConfig,
                                                    parentElement:parentElement,
                                                    stageDD:stageDD,
                                                    pickReasonDD:pickReasonDD,
                                                    titoloFiltro:titoloFiltro,
                                                    filterCategory:filterCategory,
                                                    destinationDD:destinationDD,
                                                    seeds:seeds,
                                                    ratingStarValue:ratingStarValue,
                                                    step:step,
                                                error:false})
    } else {
            res.render("management/mushElementZoom",{error:true,
                                                    mushElement:req.query.elementCode,
                                                    parentElement:false,
                                                    stageDD:false,
                                                    pickReasonDD:false,
                                                    titoloFiltro:false,
                                                    filterCategory:false,
                                                    destinationDD:false,
                                                    ratingStarValue:ratingStarValue,
                                                    seeds:false,
                                                    step:false
            })
        }   
  });

  /** Deprecato */
router.get('/getSingleMushElement',async  (req, res) => {
    //console.log(req.query)
    
    let mushElementId=req.query.id?req.query.id:false
    if (mushElementId!=false){
        let mushElement=await db.mushElement.findOne({where:{id:mushElementId},
                include: [
                    {model: db.mushElementNote},
                   // {model: db.mushElementHarvest}
                ]})
        let harvests= await db.mushElementHarvest.findAll({where:{mushElementId:mushElementId,type:mushElement.type}})
        
        mushElement=JSON.stringify(mushElement)
        harvests=JSON.stringify(harvests)
        //console.log("---")
        //console.log(harvests)
        mushElement.mushElementHarvests=harvests
        let propagationData=mushElement.relatedId?await db.propagation.findOne({where:{id:mushElement.relatedId},
            include: [
                {model: db.spawn,include:[{model: db.strain}]},
                {model:db.substrate,include:[{model:db.substrateElement,include:[{model:db.rawMaterial}]}]},
                {model:db.container}
            ]}):false

        res.status(200).json({mushElement:mushElement,
            propagationData:propagationData})
    } else {
            res.status(422).json()
        }   
  });
/** Cambia stato dell'elemento */
router.get('/changeStage',async (req,res)=>{
    let {stage,idElement,codElement}=req.query
    //console.log(req.query)
    await db.mushElement.update({stage:stage,real_maturation_date:moment()},{where:{id:idElement}})
    .then(async result=>{ 
        await stepFunc.saveStep(idElement,"S06")
        await db.diaryNote.create({nota:`Elemento ${codElement} messo in fruttificazione`,tag:"",area:"",dataNota:moment()}) 
        res.status(200).json({result:result})
    })
})

router.get('/getMoviementation',async (req,res)=>{
    let mushElementId=req.query.id?req.query.id:false
    let filterCategory=req.query.filterCategory?req.query.filterCategory:false
    if (mushElementId!=false){
        let mushElement= await db.mushElement.findAll({where:{id:mushElementId,type:filterCategory}})
        let movimentation= await db.movimentation.findAll({where:{relatedId:mushElementId,type:filterCategory}})
        let storages=await db.storage.findAll()
        let storageStory=[]
        // console.log(JSON.parse(JSON.stringify(movimentation)))
        // console.log(movimentation.length)
        if (movimentation.length==0){
            let to
            let from=mushElement[0].createdAt
            if (mushElement[0].active==1){
                to=moment().toISOString()
            }else{
                to=mushElement.pick_date
            }
            storageStory.push({storageId:mushElement[0].storageId,from:from,to:to})
        }else{
            for (let i = 0; i < movimentation.length; i++) {
                const el = movimentation[i];
                let to
                let from
                // gestione ultima movimentazione
                if ((i==movimentation.length-1)&&(i>0)){
                    if (mushElement[0].active==1){
                        to=moment().toISOString()
                    }else{
                        to=mushElement[0].pick_date
                    }
                    from=movimentation[i-1].createdAt
                    //console.log(movimentation[i-1].createdAt)
                    //console.log(from,to)
                    storageStory.push({storageId:el.to,from:from,to:to})
                } 
                // Prima movimentazione
                else if(i==0){
                    from=mushElement[0].createdAt
                    to=el.createdAt
                    storageStory.push({storageId:el.to,from:from,to:to})
                }
                else{
                    from=movimentation[i-1].createdAt
                    to=el.createdAt
                    storageStory.push({storageId:el.to,from:from,to:to})
                }
            }
        }
        res.status(200).json({storageStory:storageStory,storages:storages})
    } else {
            res.status(422).json()
        } 
})

// Sample dei dati
async function getSampledData(data,sampleSize) {
            if (data.length <= sampleSize) return data;
            let step = data.length / sampleSize;
            let sampled = [];
             for (let i = 0; i < sampleSize; i++) {
                sampled.push(data[Math.floor(i * step)]);
            }
            return sampled
        }

router.get('/getSensorDataHa',async (req,res)=>{
    let {storageId,from,to,sampleSize}=req.query
    // console.log(req.query)
    to= moment(new Date(to).toISOString());
    let storageData= await db.storage.findOne({where:{id:parseInt(storageId)}})
    let data=await db.sensorHomeAssistant.findAll({where:{area:storageData.area_HomeAssistant,
                                                        last_triggered  : {
                                                                [Op.between]: [from, to]
                                                                }
                                                    },
                                                    order: [['last_triggered', 'ASC']]
                                                        });
    if (data.length>0){
        let sensorData=await getSampledData(data,sampleSize)
        function raggruppaPerClasse(arrayDiOggetti) {
            return Object.groupBy(arrayDiOggetti, oggetto => oggetto.class);
        }
        let groupedData=raggruppaPerClasse( sensorData)
        res.status(200).json({sensorData:groupedData})
        
    } else{
        res.status(200).json({sensorData:null})
    }
})

  router.get('/getMushElementByRelated',async  (req, res) => {
    let relatedId=req.query.relatedId?req.query.relatedId:false
    if (relatedId!=false){
        await db.mushElement.findAll({where:{relatedId:relatedId},include: [{model: db.mushElementNote}]})
            .then((result)=>{
                res.status(200).json({mushElement:result})})
            .catch(err=>{
                console.log(err)
            })
    } else {
            res.status(422)
        }
  });

router.delete('/deleteMushElement',async  (req, res) => {
    let fructificationId=req.query.id?req.query.id:false
    if (fructificationId!=false){
        let result=await db.mushElementNote.destroy({where:{fructificationId:fructificationId}})
        result=await db.mushElement.destroy({where:{id:fructificationId},include:[{model: db.mushElementNote}]})
        res.status(200).json({result:result})
    } else {
            res.status(422).json()
        }
  });

router.get('/getMushElementOfRecipe',async  (req, res) => {
    let idRecipe=req.query.idRecipe
    let recipeMushElement=await db.mushElement.findAll({where:{recipeId:idRecipe}})
    res.status(200).json({recipeMushElement:recipeMushElement})
});

router.put('/modMushElement', async(req,res) => {
    //console.log(req.body)
    let idMushElement=req.body.idMushElement?req.body.idMushElement:false
    let data=req.body
    if (idMushElement!=false){
        await db.mushElement.update({
            stage:data.stage?data.stage:null,
            pick_date:data.pickDate?moment(data.pickDate,"DD-MM-YY hh:mm:ss").format("YYYY-MM-DD hh:mm:ss"):null,
            pick_reason:data.pickReason?data.pickReason:null,
            expected_maturation_date:data.expectedMatDate?moment(data.expectedMatDate,"DD-MM-YY").format("YYYY-MM-DD"):null,
            real_maturation_date:data.realMatDate?moment(data.realMatDate,"DD-MM-YY").format("YYYY-MM-DD"):null,
            expected_fructification_date:data.expectedFructDate?moment(data.expectedFructDate,"DD-MM-YY").format("YYYY-MM-DD"):null,
            real_fructification_date:data.realFructDate?moment(data.realFructDate,"DD-MM-YY").format("YYYY-MM-DD"):null,
            note:data.note,
            },{where:{id:idMushElement}})
        .then(async result=>{
            let obj=await db.mushElement.findOne({where:{id:idMushElement}})
                res.status(200).json({data:obj})
        })
        
        .catch(err =>{
            console.log(err)
            res.status(422).json({message:err}) 
        })            
    } else {
        res.status(422).json()
    }
})


router.put('/pickElement', async(req,res) => {
//console.log(req.body)
    let idMushElement=req.body.idMushElement?req.body.idMushElement:false
    let data=req.body
    let dumpStorage=await db.storage.findOne({where:{isDump:1}, attributes:["id"]})
    //console.log(dumpStorage)
    if (!dumpStorage){
        console.log("error")
        res.status(422).json({ dumpError: true })
        return
    }
    else if (idMushElement!=false){
        // Gestione discarica
        var element=await db.mushElement.findOne({where:{id:idMushElement}}) 

        
        if ((req.body.deleteElem!= undefined)&&(req.body.deleteElem=="1")){
            // await db.mushElementNote.destroy({where:{mushElementId:idMushElement}})
            await db.mushElement.destroy({where:{id:idMushElement}})
            .then(()=>{
                res.status(200).json({message:"ok"})
            })
            .catch(err =>{
                console.log(err)
                res.status(422).json({message:err}) 
            }) 
        } else {
            await db.mushElement.update({
                pick_date:data.pickDate?moment(data.pickDate,"DD/MM/YY hh:mm:ss").format("YYYY-MM-DD hh:mm:ss"):null,
                pick_reason:data.pickReason,
                storageId:dumpStorage.id,
                lastMove:moment(data.pickDate,"DD/MM/YY hh:mm:ss").format("YYYY-MM-DD hh:mm:ss"),
                active:0
            },{where:{id:idMushElement}})
            .then(async result=>{
                let pickReasonDesc=""
                let pickReasonDD=await db.dDOption.findAll({where:{ddMenu:"pickReason"}})
                pickReasonDD=JSON.parse(JSON.stringify(pickReasonDD))
                // Salvo la movimentazione
                let mushElementCode=element.element_code
                let to=dumpStorage.id
                let from=element.storageId
                let movType=element.type
                let movIdElement=element.id
                let nMov=await db.movimentation.count({where:{relatedId:movIdElement}})
                //console.log(nMov)
                // Se l'elemento non ha movimentazioni precedenti
                if (nMov==0){
                    await db.movimentation.create({relatedId:movIdElement,
                                                to:element.storageId,
                                                type:movType,
                                                mushElement:element.element_code,
                                            movimentationDate: moment(element.createdAt).format("YYYY-MM-DD hh:mm:ss")})
                }
                await db.movimentation.create({relatedId:movIdElement,
                                    from:from,
                                    to:to,
                                    type:movType,
                                    mushElement:mushElementCode,
                                    movimentationDate: moment().format("YYYY-MM-DD hh:mm:ss")})

                pickReasonDD.forEach(el => {
                    if (el.val===parseInt(data.pickReason)){
                        pickReasonDesc=el.txt
                    }
                });
                element=await db.mushElement.findOne({where:{id:idMushElement}}) 
                 await stepFunc.saveStep(element.id,"S13",element.pick_date,{source:"system"})
                await db.diaryNote.create({nota:`Pick dell'elemento ${element.element_code} motivazione: ${pickReasonDesc}`,tag:"",area:"",dataNota:moment()}) 
                res.status(200).json({message:"ok"})
            })
            .catch(err =>{
                console.log(err)
                res.status(422).json({message:err}) 
            }) 
        }
                   
    } else {
        res.status(422).json()
    }
})

/** Prima versione di movimentazione */
router.put('/movimentazioneElement',async (req,res)=>{
    //console.log(req.body)
    let movimentaAll_Ckb=req.body.movimentaAll_Ckb?req.body.movimentaAll_Ckb:false
    let movimentaTypeElement=req.body.movimentaTypeElement
    let movimentaIdElement=req.body.movimentaIdElement
    //console.log(movimentaAll_Ckb)
    if (movimentaAll_Ckb=="moveAll"){
        let movimentaAll_Sel=req.body.movimentaAll_Sel
        let movimentaFrom_Sel=req.body.movimentaFrom_Sel
        let mushElement=await db.mushElement.findAll({where:{relatedId:movimentaIdElement,type:movimentaTypeElement}})
        for (let i = 0; i < mushElement.length; i++) {
            const elem = mushElement[i];
            let insertMove=await db.mushElement.update({storageId:movimentaAll_Sel},
                                                       {where:{
                                                        id:elem.id,
                                                        type:movimentaTypeElement,
                                                        active:1,
                                                        storageId: { [Op.ne]: movimentaAll_Sel }}})
            if(insertMove[0]!=0){
                //console.log(movimentaIdElement,movimentaFrom_Sel,movimentaAll_Sel,movimentaTypeElement)
                await db.movimentation.create({relatedId:elem.id,
                                                mushElement:mushElement.element_code,
                                                from:movimentaFrom_Sel,
                                                to:movimentaAll_Sel,
                                                type:movimentaTypeElement})
            }
        }
        switch (movimentaTypeElement) {
            case "INOCULUM":
                await db.inoculum.update({storageId:movimentaAll_Sel},{where:{id:movimentaIdElement}})
                break;
            case "SPAWN":
                await db.spawn.update({storageId:movimentaAll_Sel},{where:{id:movimentaIdElement}})
                break;
            case "CULTIVATION":
                await db.propagation.update({storageId:movimentaAll_Sel},{where:{id:movimentaIdElement}})
                break;
        }
    }else{
        let destinationDD=req.body.destinationDD
        
        for (let i = 0; i < destinationDD.length; i++) {
            const elem = destinationDD[i];
            let idElement=elem.split("|")[1]
            let toStorageId=elem.split("|")[0]
            let fromStorageId=elem.split("|")[2]
            let mushElement=await db.mushElement.findAll({where:{relatedId:movimentaIdElement,type:movimentaTypeElement}})
            let insertMove=await db.mushElement.update({storageId:toStorageId},
                                                       {where:{
                                                        id:idElement,
                                                        active:1,
                                                        type:movimentaTypeElement,
                                                        storageId: { [Op.ne]:toStorageId  }}})  
            if(insertMove[0]!=0){
                //console.log(movimentaIdElement,fromStorageId,toStorageId,movimentaTypeElement)
                await db.movimentation.create({relatedId:idElement,
                                                from:fromStorageId,
                                                to:toStorageId,
                                                type:movimentaTypeElement})
            }
        }
    }
    res.status(200).json(req.body)
})

/** Versione movimentazione per singolo elemento */
router.post('/movimentazioneSingleElement',async (req,res)=>{
    //console.log(req.body)
    let mushElementCode=req.body.movElementCode
    let to=req.body.toStorage
    let from=req.body.fromStorage
    let movType=req.body.movType
    let movIdElement=req.body.movIdElement
    let nMov=await db.movimentation.count({where:{relatedId:movIdElement}})
    //console.log(nMov)
    // Se l'elemento non ha movimentazioni precedenti
    let mushElement=await db.mushElement.findOne({where:{id:movIdElement,type:movType}})
    if (nMov==0){
        await db.movimentation.create({relatedId:movIdElement,
                                    to:mushElement.storageId,
                                    type:movType,
                                    mushElement:mushElement.element_code,
                                movimentationDate: moment(mushElement.createdAt).format("YYYY-MM-DD hh:mm:ss")})
    }
    await db.mushElement.update({storageId:to,
                                 lastMove:moment().format("YYYY-MM-DD hh:mm:ss")},
                                {where:{id:movIdElement,type:movType}})
    await db.movimentation.create({relatedId:movIdElement,
                                    from:from,
                                    to:to,
                                    type:movType,
                                    mushElement:mushElementCode,
                                    movimentationDate: moment().format("YYYY-MM-DD hh:mm:ss")})

    res.status(200).json(req.body)
})

/** Mushroom element note */
router.post('/newMushElementNote', async(req,res) => {
    const data=req.body
    //console.log(req.body)
    let imgMushElementNote=null
    let nomeFile= uuidv4()+".jpg";
    //console.log(nomeFile)
    const array_of_allowed_file_types = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif','image/heic'];
    const allowed_file_size = 5;
    // Deprecated use element_code and not id
    // let letterElement="" // identifica il postfisso della cartella in base alla tipologia di elemento
    // switch (req.query.type) {
    //     case "INOCULUM":
    //         letterElement="_I"
    //         break;
    //     case "SPAWN":
    //         letterElement="_S"
    //         break;
    //     case "CULTIVATION":
    //         letterElement="_C"
    //         break;
        
    // }
    let mushElementCode= await db.mushElement.findOne({where:{id:data.idMushElementNote}})
    const dirname=mushElementCode.element_code
    const pathToDir = path.join(__dirname, "../../public/imgMushEleNote",dirname);
    let uploadFlag=true
    let uploadError=""
    
    if (req.files!=null){
        imgMushElementNote  = req.files.imgMushElementNote?req.files.imgMushElementNote:null;
        //nomeFile = imgMushElementNote.name
        //console.log(uploadFlag,uploadError)
        if (!array_of_allowed_file_types.includes(imgMushElementNote.mimetype)) {
            uploadFlag=false
            uploadError="Il tipo di file non è consentito"
        }
        //console.log(uploadFlag,uploadError)
        // if ((imgMushElementNote.size / (1024 * 1024)) > allowed_file_size) {                  
        //      uploadFlag=false
        //     uploadError="File troppo grande, dimensione massima 2Mb"
        // }
        if( (uploadFlag)&&(!fs.existsSync(pathToDir))) {
                    fs.mkdirSync(pathToDir);
                    if (fs.existsSync(pathToDir+"/"+nomeFile)) {
                        uploadFlag=false
                        uploadError="E' già presente un file con questo nome nella directory dell'elemento"
                        }           
                } 
        //console.log(uploadFlag,uploadError)
        
    }
    if(uploadFlag==true){
        //console.log(nomeFile)
        await db.mushElementNote.create({
            mushElementId:data.idMushElementNote,
            check_date:data.check_date?moment(data.check_date,"DD-MM-YYYY"):null,
            stato:data.statoMushElementNote,
            pict:nomeFile,
            note:data.noteMushElementNote,
            type:data.filterCategoryNote.trim()
            })
        .then(async result=>{
            //console.log(result)
            await db.mushElement.update({stato:data.statoMushElementNote},{where:{id:result.mushElementId,type:result.type}})
            .then(result=>{
                console.log(result)
            })
            let err=false
            if (imgMushElementNote!=null){
                // if (imgMushElementNote.mimetype=="image/heic"){
                //     const outputBuffer = await heicConverter({
                //             buffer: imgMushElementNote.data, // the HEIC file buffer
                //             format: 'JPEG',      // output format
                //             quality: 1           // the jpeg compression quality, between 0 and 1
                //         });
                //         console.log("BUF")
                //         console.log(outputBuffer)
                //     imgMushElementNote.data=outputBuffer
                //     imgMushElementNote.mimetype = "image/jpeg";
                //     imgMushElementNote.name = imgMushElementNote.name.replace(/\.heic$/i, ".jpg");
                // }
                const outputPath = path.join(pathToDir, nomeFile);
                let image = await Jimp.read(imgMushElementNote.data)
                image.resize({
                            w: 1024,
                            })
                image.write(outputPath);
            }
            
            res.status(200).json({error:false,data:result})
        })
        .catch(err =>{
            console.log(err)
            res.status(422).json({message:err}) 
        })}
    else{
        res.status(200).json({error:true,data:uploadError})
    }
})

router.get('/getMushElementNote',async  (req, res) => {
    let idElement=req.query.idElement
    let filterCategoryNote=req.query.filterCategoryNote
    let mushElementNotes=await db.mushElementNote.findAll({where:{mushElementId:idElement,type:filterCategoryNote}})
    res.status(200).json({mushElementNotes:mushElementNotes})
});

router.delete('/deleteMushElementNote',async  (req, res) => {
    let mushElementNoteId=req.query.id?req.query.id:false
    //console.log("delete")
    //console.log(req.query)
    if (mushElementNoteId!=false){

        let elemData=await db.mushElementNote.findOne({where:{id:mushElementNoteId}})
        let mushElementCode= await db.mushElement.findOne({where:{id:elemData.mushElementId}})
        //console.log(JSON.parse(JSON.stringify(mushElementCode)))
        const dirname=mushElementCode.element_code
        //console.log(JSON.parse(JSON.stringify(elemData)))
        if (elemData.pict){
             const pathToDir = path.join(__dirname, "../../public/imgMushEleNote",dirname,elemData.pict);
            fs.unlink(pathToDir, (err) => {
                    if (err) {
                        console.error(`Error removing file: ${err}`);
                        return;
                    }//console.log(`File "../../public/imgMushEleNote/${dirname}" has been successfully removed.`);
                    });
        }
        let result=await db.mushElementNote.destroy({where:{id:mushElementNoteId}})
        res.status(200).json({result:result})
    } else {
            res.status(422).json()
        }
  });

/** Mushroom element harvest */
router.post('/insertHarvest',async (req,res)=>{
    let data=req.body
    //console.log(data)
    let mushElementId=data.idMushElementHarvest
    let countHarvest=await db.mushElementHarvest.count({where:{mushElementId:mushElementId}})
    console.log(countHarvest)
    let step = await stepFunc.checkPath(mushElementId)
    console.log(JSON.parse(JSON.stringify(step)))
    if (countHarvest==0){
        await db.mushElement.update({real_fructification_date:moment(data.harvest_date,"DD-MM-YY")},
                              {where:{id:mushElementId}})
        await stepFunc.saveStep(mushElementId,"S08a",moment(data.harvest_date,"DD-MM-YY")) // Inserisco step di inizio flush
        await stepFunc.saveStep(mushElementId,"S08b",moment(data.harvest_date,"DD-MM-YY")) // Inserisco step di fine flush
    }
    else {

        let stepS08a= step.find((item) => item.step_code === "S08a")
        console.log(stepS08a)
        let diffDat = moment(data.harvest_date,"DD-MM-YY").diff(moment(stepS08a.recorded_at), 'days', true);
        console.log(diffDat)
        if (diffDat<5){
            console.log("aggiorno")
            await db.mushElementStep.update({recorded_at:moment(data.harvest_date,"DD-MM-YY")},{where:{id:stepS08a.event_id}})
        
        }else{
            console.log("PAsso a S10")
            if(!await stepFunc.checkStep(mushElementId,"S10a")){
                await stepFunc.saveStep(mushElementId,"S10a",moment(data.harvest_date,"DD-MM-YY"),{source:"system"}) // Inserisco step di inizio flush
                await stepFunc.saveStep(mushElementId,"S10b",moment(data.harvest_date,"DD-MM-YY"),{source:"system"}) // Inserisco step di fine flush
            } else {
                let stepS10a= step.find((item) => item.step_code === "S10a")
                let diffDat = moment(data.harvest_date,"DD-MM-YY").diff(moment(stepS10a.recorded_at), 'days', true);
                if (diffDat<5){
                    console.log("aggiorno S10")
                    await db.mushElementStep.update({recorded_at:moment(data.harvest_date,"DD-MM-YY")},{where:{id:stepS10a.event_id}})
                }else{
                    console.log("PAsso a S12")
                    if(!await stepFunc.checkStep(mushElementId,"S12a")){
                        await stepFunc.saveStep(mushElementId,"S12a",moment(data.harvest_date,"DD-MM-YY"),{source:"system"}) // Inserisco step di inizio flush
                        await stepFunc.saveStep(mushElementId,"S12b",moment(data.harvest_date,"DD-MM-YY"),{source:"system"}) // Inserisco step di fine flush
                    } else {
                        let stepS12b= step.find((item) => item.step_code === "S12b")
                        await db.mushElementStep.update({recorded_at:moment(data.harvest_date,"DD-MM-YY")},{where:{id:stepS12b.event_id}})
                    }
                }
            }
        }
    }
    await db.mushElementHarvest.create({mushElementId:mushElementId,
                        harvest_date:moment(data.harvest_date,"DD-MM-YY"),
                        harvest_weight:data.harvest_weight,
                        type:data.filterCategoryHarvest,
                        note:data.harvest_note?data.harvest_note:""})
                    .then(async result=>{
                        let harvest=await db.mushElementHarvest.findAll({where:{mushElementId:mushElementId,type:data.filterCategoryHarvest},limit: 300})
                        res.status(200).json({harvest:harvest})
                    })
})

/***
 * Gestione step
 */
/** ricostruisce gli step principali */
router.get('/rebuildStep',async (req,res)=>{
    //let id=req.query.id
    let mushElements=await db.mushElement.findAll()
    //console.log(JSON.parse(JSON.stringify(mushElements)))
    for (let i = 0; i < mushElements.length; i++) {

        const el = mushElements[i];
        console.log(JSON.parse(JSON.stringify(el)))
        let id=el.id
        //console.log(id)
        let stepElement=await stepFunc.giveElementStep(id)
        if (stepElement){
            await db.mushElementStep.destroy({where:{element_id:id}})
        }
        let elementData= await db.mushElement.findOne({where:{id:id}})
        let step= await stepFunc.giveElementStep(id)
        let flush= await db.mushElementHarvest.findAll({where:{mushElementId:id},order:[["harvest_date","ASC"]]})
        
        /** manca lo step di creazione S01 */
        if (step.length==0){
            await stepFunc.saveStep(id,"S01",elementData.load_date,{source:"system"})
        }
        /** manca la data di fruttificazione S06 */
        if (elementData.real_maturation_date && stepFunc.checkStep(id,"S06")){
                    await stepFunc.saveStep(id,"S06",elementData.real_maturation_date,{source:"system"})
                }
        step= await stepFunc.giveElementStep(id)
        
        // Inserimento flush
        if (flush.length>0){
            let exitflag=false
            //console.log(await stepFunc.checkStep(id,"S08a"))
            if (!await stepFunc.checkStep(id,"S08a")){
                    //console.log("Inserisco S08a")
                    await stepFunc.saveStep(id,"S08a",new Date(flush[0].harvest_date),{source:"system"})
            }
            

        if (await stepFunc.checkStep(id,"S08a") && !await stepFunc.checkStep(id,"S08b")){
            step= await stepFunc.giveElementStep(id)
            //console.log("Inserisco S08b")
            let stepS08a= step.find((item) => item.step_code === "S08a")
            //console.log(stepS08a)
            let firstFlushDt = moment(stepS08a.recorded_at);
            let lastItem=null
            for (let i = 0; i < flush.length; i++) {
                const fl = flush[i];
                let now = moment(fl.harvest_date);
                let diffDat = now.diff(firstFlushDt, 'days', true);
                if (diffDat<=5){
                    lastItem=fl
                } 
            }
            if (lastItem){
                await stepFunc.saveStep(id,"S08b",lastItem.harvest_date,{source:"system"})
            } else {
                await stepFunc.saveStep(id,"S08b",stepS08a.recorded_at,{source:"system"})
            }
        }
        
        step= await stepFunc.giveElementStep(id)

        if (await stepFunc.checkStep(id,"S08b") && !await stepFunc.checkStep(id,"S10a")){
            //console.log("S10a")
            let stepS08b=step.find((item) => item.step_code === "S08b")
            //console.log(stepS08b)
            let flushTemp=flush.filter((item) =>
                    moment(item.harvest_date).isAfter(moment(stepS08b.recorded_at))
                );
            if (flushTemp.length>0){
                await stepFunc.saveStep(id,"S10a",flushTemp[0].harvest_date,{source:"system"})
            } else{
                exitflag=true
            }
        }

        step= await stepFunc.giveElementStep(id)
        
        if (await stepFunc.checkStep(id,"S10a") && !await stepFunc.checkStep(id,"S10b") && !exitflag){
            //console.log("Inserisco S10b")
            let stepS10a=step.find((item) => item.step_code === "S10a")
            let secondFlushDt = moment(stepS10a.recorded_at);
            let lastItem=null
            for (let i = 0; i < flush.length; i++) {
                const fl = flush[i];
                let now = moment(fl.harvest_date);
                let diffDat = now.diff(secondFlushDt, 'days', true);
                if (diffDat<=5){
                    lastItem=fl
                } 
            }
            if (lastItem){
                await stepFunc.saveStep(id,"S10b",lastItem.harvest_date,{source:"system"})
            } else {
                await stepFunc.saveStep(id,"S10b",stepS10a.recorded_at,{source:"system"})
            }
        }

        step= await stepFunc.giveElementStep(id)

        if (await stepFunc.checkStep(id,"S10b") && !await stepFunc.checkStep(id,"S12a")){
            //console.log("S12a")
            let stepS10b=step.find((item) => item.step_code === "S10b")
            //console.log(stepS10b)
            let flushTemp=flush.filter((item) =>
                    moment(item.harvest_date).isAfter(moment(stepS10b.recorded_at))
                );
            //console.log(JSON.parse(JSON.stringify(flushTemp)))
            if (flushTemp.length>0){
                await stepFunc.saveStep(id,"S12a",flushTemp[0].harvest_date,{source:"system"})
            } else{
                exitflag=true
            }
        }

        step= await stepFunc.giveElementStep(id)

        if (await stepFunc.checkStep(id,"S12a") && !await stepFunc.checkStep(id,"S12b") && !exitflag){
            //console.log("Inserisco S12b")
            let stepS12a=step.find((item) => item.step_code === "S12a")
            let thirdFlushDt = moment(stepS12a.recorded_at);
            let lastItem=null
            for (let i = 0; i < flush.length; i++) {
                const fl = flush[i];
                let now = moment(fl.harvest_date);
                let diffDat = now.diff(thirdFlushDt, 'days', true);
                if (diffDat<=5){
                    lastItem=fl
                } 
            }
            if (lastItem){
                await stepFunc.saveStep(id,"S12b",lastItem.harvest_date,{source:"system"})
            } else {
                await stepFunc.saveStep(id,"S12b",stepS10a.recorded_at,{source:"system"})
            }
        }
    } 

    // Elemento eliminato
    if (elementData.active==0){
         await stepFunc.saveStep(id,"S13",elementData.pick_date,{source:"system"})
    }
    }
    //step= await stepFunc.giveElementStep(id)
    //res.status(200).json({elementData:elementData,step:step})
    res.status(200).json({message:"completato"})
})
/** Elimina gli step di un id elemento */
router.get('/clearPath',async (req,res)=>{
    let id=req.query.id
    let stepElement=await stepFunc.giveElementStep(id)
    if (stepElement){
        await db.mushElementStep.destroy({where:{element_id:id}})
    }
    res.status(200).json({message:"Elementi cancellati"})
})
router.get('/giveElementPath',async (req,res)=>{
    let elementId=req.query.id?req.query.id:false
    if(elementId!=false){
        let step=await stepFunc.checkPath(elementId)
        res.status(200).json({step:step})
    }
})
router.get('/avaibleStepList',async (req,res)=>{
    let elementId=req.query.id?req.query.id:false
    if(elementId!=false){
        let avaibleStepList=await stepFunc.getAvailableSteps(elementId)
        res.status(200).json({avaibleStepList:avaibleStepList})
    }
    
})
router.post('/insertStep',async (req,res)=>{
    console.log(req.body)
    let id=req.body.id
    let step=req.body.stepManual_FLD
    await stepFunc.saveStep(id,step,new Date(),{source:"maual"})
    res.status(200).json({id:id,step:step})
})
router.get('/getStepBenchmarks',async (req,res)=>{
    let result= await stepFunc.getStepBenchmarks(46)
    res.status(200).json({result:result})
})

/**
 * gestione raccolti
 */
router.post('/insertBulkHarvest',async (req,res)=>{
    let {weightBulk,elementCode,filterCategoryHarvest,harvestBulk_date_DT,harvest_note}=req.body
    let weightSingle=weightBulk/elementCode.length
    weightSingle=Number(weightSingle.toFixed(2))

    elementCode.forEach(async elem=>{
        await db.mushElementHarvest.create({mushElementId:elem,
                            harvest_date:moment(harvestBulk_date_DT),
                            harvest_weight:weightSingle,
                            type:filterCategoryHarvest,
                            note:harvest_note?harvest_note:""})
    })
    res.status(200).json({result:true})
    
})

router.get('/getHarvest',async (req,res)=>{
    let data=req.query
    //console.log(data)
    let harvest=await db.mushElementHarvest.findAll({where:{mushElementId:data.id,type:data.filterCategoryHarvest},limit: 300})
    res.status(200).json({harvest:harvest})
})

router.delete('/deleteHarvest',async (req,res)=>{
    let idMushElementHarvest=req.query.idMushElementHarvest?req.query.idMushElementHarvest:false
    if(idMushElementHarvest!=false){
        await db.mushElementHarvest.destroy({where:{id:idMushElementHarvest}})
        .then(result=>{
            res.status(200).json({result})
        })
    }
})


//   DEPRECATE
router.put("/changeVal",async (req,res)=>{
    let field=req.query.field
    let val=req.query.val
    let id=req.query.id
    let result = await db.mushElement.update({ [field]: moment(val,"YYYY-MM-DD HH:mm:ss") },{where: {id: id}});
     result = await db.mushElement.findOne({where: {id: id},attributes:[field]});
    //console.log(result)
    res.status(200).json({result:JSON.parse(JSON.stringify(result))})

})


router.get('/csv',async (req,res)=>{
    let mushElements=await db.mushElement.findAll()
    const csv = await converter.json2csv(mushElements);
    res.set('Content-Type', 'application/octet-stream');
    res.attachment('filename.csv');
    res.status(200).send(csv);
}) 

router.get('/csvIotData',async (req,res)=>{

    let {storageId,from,to}=req.query
    let sampleSize=9999
    to= moment(new Date(to).toISOString());
    let storageData= await db.storage.findOne({where:{id:parseInt(storageId)}})
    let data=await db.sensorHomeAssistant.findAll({where:{area:storageData.area_HomeAssistant,
                                                        last_triggered  : {
                                                                [Op.between]: [from, to]
                                                                }
                                                    },
                                                    order: [['last_triggered', 'ASC']]
                                                        });
    if (data.length>0){
        let sensorData=await getSampledData(data,sampleSize)
        const csv = await converter.json2csv(sensorData);
        res.set('Content-Type', 'application/octet-stream');
        res.attachment('filename.csv');
        res.status(200).send(csv);
    } else{
        res.status(200).json({sensorData:null})
    }

}) 

router.get('/csvLotto',async (req,res)=>{
    //console.log(req.query)
    let {relatedId,filterCategory}=req.query
    let mushElements=await db.mushElement.findAll({where:{relatedId:relatedId,type:filterCategory},attributes:["load_date","element_code"]})
    mushElements=JSON.parse(JSON.stringify(mushElements))
    let csvObj=[]
    for (let i = 0; i < mushElements.length; i++) {
        let elem=mushElements[i]
        csvObj.push({
            element_code:elem.element_code,
            createAt:moment( elem.load_date).format("DD-MM-YY"),
            //qrCode:"/mushElement/mushElementLanding?elementCode="+elem.element_code
            qrCode:"/m/"+elem.element_code
        })
    }
    const csv = await converter.json2csv(csvObj,{prependHeader:false});
    res.set('Content-Type', 'application/octet-stream');
    res.attachment('filename.csv');
    res.status(200).send(csv);
}) 
// Creazione QR code
router.get('/getQrElement',async  (req, res) => {   
    let elementCode=req.query.elementCode
    let element=await db.mushElement.findOne({where:{element_code:elementCode}})
    //console.log(JSON.parse(JSON.stringify(element)))
    //console.log(element )
    let string="/m/"+elementCode
    //let string="/mushElement/mushElementLanding?elementCode="+elementCode
    let url=await QRCode.toDataURL(string,{ errorCorrectionLevel: 'H',margin: 3})
    let textDAta = generateSync(elementCode,{
                maxWidth: 188,
                fontSize: 16,
                textAlign:'center', 
                fontFamily: 'Arial',
                lineHeight: 16,
                });
    textDAta=textDAta.replace(/^data:image\/[a-z]+;base64,/, "")
    url=url.replace(/^data:image\/[a-z]+;base64,/, "")
    const mergedImage = await mergeImages([url, textDAta],{direction:true});
    res.status(200).json({qrCode:mergedImage})
    // QRCode.toDataURL(JSON.toString(string), function (err, url) {
    //     console.log(url)
    //     res.status(200).json({qrCode:url})
    //   })
    
});
// Landing page qr code
router.get('/mushElementLanding',async (req,res)=>{
    let elementCode=req.query.elementCode?req.query.elementCode:false
    
    if (elementCode){
        
        let mushElement=await db.mushElement.findOne({where:{element_code:elementCode}})
        let pickReasonDD=await db.dDOption.findAll({where:{ddMenu:"pickReason"}})
        let ratingStarValue=await db.dDOption.findAll({where:{ddMenu:"rankElement"}})
        let pickReasonDesc
        mushElement=JSON.parse(JSON.stringify(mushElement))
        pickReasonDD.forEach(el => {
                if (el.val===parseInt(mushElement.pick_reason)){
                    pickReasonDesc=el.txt
                }
            });
        mushElement.pick_date=mushElement.pick_date?moment(mushElement.pick_date).format("DD-MM-YY"):null
        mushElement.pick_reason=pickReasonDesc
        mushElement.storage= await db.storage.findAll({where:{id:mushElement.storageId}})

        let destination=await db.storage.findAll({where:{id:{
                                                    [Op.ne]: mushElement.storageId
                                                }}})
        let destinationDD=[]
        destination.forEach(elem => {
                destinationDD.push({val:elem.id,txt:elem.code_storage+" - "+elem.name_storage})
            });

        res.render("management/mushElementLanding",{mushElement:mushElement,
                                                    pickReasonDD:pickReasonDD,
                                                    destinationDD:destinationDD,
                                                    ratingStarValue:ratingStarValue})
    } else {
                res.status(422).json()
            }
    
})

// Biological Efficency = peso fresco totale dei funghi raccolti ÷ peso secco del substrato × 100
router.get('/efficency',async (req,res)=>{
    let elementCode=req.query.elementCode?req.query.elementCode:false
    
    if (elementCode){
        let mushElement= await db.mushElement.findOne({where:{element_code:elementCode},raw:true})
        console.log(mushElement)
        let efficencyLot=await bioEfficencyLot(mushElement.relatedId)
        console.log(efficencyLot)
        let dryInBag=efficencyLot.totalQtDry/efficencyLot.propagation
        const totalHarvestWeight = await db.mushElementHarvest.sum('harvest_weight', {
                                        where: {mushElementId: mushElement.id,
                                                type: mushElement.type},
                                        });
        let bEf=(totalHarvestWeight/1000)/dryInBag*100
        res.status(200).json({bEf:bEf.toFixed(2),totalHarvestWeight:totalHarvestWeight})
    } else {
            res.status(522).json()
        }
})



// Set Rank
router.put('/setRate',async (req,res)=>{
    let idElement=req.query.id?req.query.id:false
    let rateValue=req.query.rateValue?req.query.rateValue:false
    //..console.log(idElement,rateValue)
    if (idElement && rateValue){
        db.mushElement.update({rank:rateValue},{where:{id:idElement}})
                        .then(result=>{
                            res.status(200).json(result)
                        })
                        .catch(err=>{
                            console.log(err)
                            res.status(422).json(err)
                        })
    }
})
/**
 * @route GET /mushElement/liveSearch
 * @group MushElement - Operazioni relative agli elementi seed
 * @summary Ricerca rapida per elementi di seeding
 * @param {string} str Stringa da ricercare
 * @returns 200 - Elenco primi 50 risultati
 */
router.get('/liveSearch',async (req,res)=>{
    let str=req.query.str
    let strainFilerterId=req.query.strainFilterId?req.query.strainFilterId:null
    let whereSql={element_code:{[Op.like]:str+"%"},active:1,strainId:strainFilerterId}
    if (strainFilerterId==null){
        whereSql={element_code:{[Op.like]:str+"%"},active:1}
    }
    //{element_code:{[Op.like]:str+"%"},active:1}
    let list=await db.mushElement.findAll({where:whereSql,
                                            limit:50,
                                        order:[["element_code","DESC"],["type","DESC"]]})
    res.status(200).json({list:list})
})


// router.get('/singleMushElement',async  (req, res) => {
//     //console.log(req.query)
    
    
//   });


router.get('/generatePdf',async (req,res)=>{
   // console.log(req.query)
    const publicPath = path.join(__dirname, '../../public/'); 
    let titoloFiltro=""
    let filterCategory
    let mushElementId=false
    let getHtml=req.query.getHtml?req.query.getHtml:false
    let areaView={}
    areaView.datiLotto=req.query.datiLotto_Chk?true:false
    areaView.raccolti=req.query.raccolti_Chk?true:false
    areaView.note=req.query.note_Chk?true:false
    areaView.strain=req.query.strain_Chk?true:false
    areaView.movimentation=req.query.movimentation_Chk?true:false
   
    if(req.query.elementCode){
        let findPar=await db.mushElement.findOne({where:{element_code:req.query.elementCode}, attributes:['id','type']})
        if (findPar){
            mushElementId=findPar.id        
            filterCategory=findPar.type
        }else{
            mushElementId=false
        }   
    }else{
        filterCategory=req.query.filterCategory?req.query.filterCategory.toUpperCase():null
        mushElementId=req.query.id?req.query.id:false
    }
    let mushElement=await db.mushElement.findOne({where:{id:mushElementId,type:filterCategory},
                                                    include: [
                                                        {model: db.mushElementNote,attributes:[]},
                                                        {model: db.mushElementHarvest,attributes:[]}
                                                    ],
                                                    attributes: {
                                                        include: [[fn("SUM", col("mushElementHarvests.harvest_weight")), "totalHarvestWeight"],
                                                                [fn("COUNT", col("mushElementNotes.id")), "totalNote"]]
                                                    },
                                                    group: ["mushElement.id"] // serve il group by per fare l’aggregazione
                                                        })

    let harvests= await db.mushElementHarvest.findAll({where:{mushElementId:mushElementId,type:mushElement.type}})
    let notes= await db.mushElementNote.findAll({where:{mushElementId:mushElementId,type:mushElement.type}})

    mushElement=JSON.parse(JSON.stringify(mushElement))
    mushElement.mushElementHarvests=JSON.parse(JSON.stringify(harvests))
    mushElement.notes=JSON.parse(JSON.stringify(notes))

    let stageDD=await db.dDOption.findAll({where:{ddMenu:"stageMushElement"}})
    let pickReasonDD=await db.dDOption.findAll({where:{ddMenu:"pickReason"}})
    let parentElement
    let seeds
    let includeQuery=[
                            // {model: db.spawn},
                            {model: db.strain},
                            {model:db.substrate,include:[{model:db.substrateElement,include:[{model:db.rawMaterial}]},{model:db.recipe}]},
                            {model:db.container},
                        ]
    switch (filterCategory) {
        case "INOCULUM":
            parentElement=await db.inoculum.findOne({where:{id:mushElement.relatedId},
                    include: includeQuery})
            titoloFiltro="inoculi"
            seeds=await db.seed.findAll({where:{relatedId:parentElement.id,typeDestination:"INOCULUM"}})
            break;
        case "SPAWN":
        parentElement=await db.spawn.findOne({where:{id:mushElement.relatedId},
                    include: includeQuery})
            titoloFiltro="spawn"
            seeds=await db.seed.findAll({where:{relatedId:parentElement.id,typeDestination:"SPAWN"}})
        break;
        case "CULTIVATION":
            parentElement=await db.propagation.findOne({where:{id:mushElement.relatedId},
                    include: includeQuery})
            titoloFiltro="elementi coltivazione"
            seeds=await db.seed.findAll({where:{relatedId:parentElement.id,typeDestination:"CULTIVATION"}})
            break;
    }
    
        parentElement=JSON.parse(JSON.stringify(parentElement))
        parentElement.exp_date=moment(parentElement.exp_date).format("DD-MM-YY")
        parentElement.expected_maturation_date=moment(parentElement.expected_maturation_date).format("DD-MM-YY")
        mushElement=JSON.parse(JSON.stringify(mushElement))
        let storage= await db.storage.findAll()
        let mushStorage=storage.find(el=> el.id == mushElement.storageId)
            mushElement.storage=JSON.parse(JSON.stringify(mushStorage))
        

        //console.log(mushElement.storage)
        stageDD=JSON.parse(JSON.stringify(stageDD))
        pickReasonDD=JSON.parse(JSON.stringify(pickReasonDD))
        let pickReasonDesc="N.D."
        let stageDesc="--"
        pickReasonDD.forEach(el => {
            if (el.val===parseInt(mushElement.pick_reason)){
                pickReasonDesc=el.txt
            }
        });
        stageDD.forEach(el => {
            if (el.val==mushElement.stage){
                stageDesc=el.txt
            }
        });
        mushElement.pickReasonDesc=pickReasonDesc
        mushElement.stageDesc=stageDesc
        mushElement.load_date=moment(mushElement.load_date).format("DD-MM-YY")
        mushElement.expected_maturation_date=mushElement.expected_maturation_date?moment(mushElement.expected_maturation_date).format("DD-MM-YY"):"-"
        mushElement.real_maturation_date=mushElement.real_maturation_date?moment(mushElement.real_maturation_date).format("DD-MM-YY"):"-"
        mushElement.expected_fructification_date=mushElement.expected_fructification_date?moment(mushElement.expected_fructification_date).format("DD-MM-YY"):"-"
        mushElement.real_fructification_date=mushElement.real_fructification_date?moment(mushElement.real_fructification_date).format("DD-MM-YY"):"-"
        mushElement.pick_date=moment(mushElement.pick_date).format("DD-MM-YY")
        mushElement.pick_reason=mushElement.pick_reason?mushElement.pick_reason:"--"
        mushElement.stage=mushElement.stage
        //mushElement.storage= await db.storage.findAll({where:{id:mushElement.storageId}})
        switch (filterCategory) {
            case "INOCULUM":
                mushElement.substrate_info=parentElement.substrate.name_substrate +" "+parentElement.substrate.recipe_name
                mushElement.qt_info=mushElement.qt +" "+ parentElement.container.uom
                mushElement.contenitore_info=parentElement.container.container_name
                parentElement.code_parent=parentElement.code_inoculum
                parentElement.parent_name=parentElement.inoculum_name
            case "SPAWN":
                mushElement.substrate_info=parentElement.substrate.name_substrate +" "+parentElement.substrate.recipe_name
                mushElement.qt_info=mushElement.qt +" "+ parentElement.container.uom
                mushElement.contenitore_info=parentElement.container.container_name
                parentElement.code_parent=parentElement.code_spawn
                parentElement.parent_name=parentElement.spawn_name
                break;
            case "CULTIVATION":
                mushElement.cultivation_info=parentElement.spawn?parentElement.spawn.strain.species_code +" "+parentElement.spawn.strain.strain_name:"-"
                mushElement.substrate_info=parentElement.substrate.name_substrate +" "+parentElement.substrate.recipe_name
                mushElement.qt_info=mushElement.qt +" "+ parentElement.container.uom
                mushElement.contenitore_info=parentElement.container.container_name
                parentElement.code_parent=parentElement.code_propagation
                parentElement.parent_name=parentElement.propagation_name
                break;
        
    }
    // console.log("mushEle")
    // console.log(mushElement)
    let destination=await db.storage.findAll({where:{id:{
                                                [Op.ne]: mushElement.storageId
                                            }}})
    let destinationDD=[]
    destination.forEach(elem => {
            destinationDD.push({val:elem.id,txt:elem.code_storage?elem.code_storage:"-"+" - "+elem.name_storage?elem.name_storage:"-"})
        });
    // Movimentazioni
    let movimentation= await db.movimentation.findAll({where:{relatedId:mushElement.id,type:mushElement.type}})
    let storageStory=[]
   // console.log(mushElement)
    if (movimentation.length==0){
        let to
        let from=moment(mushElement.createdAt).format("DD-MM-YY")
        if (mushElement.active==1){
            to=moment().toISOString()
        }else{
            to=mushElement.pick_date
        }
        let movStorage=storage.find(el=> el.id == mushElement.storageId)

        storageStory.push({storage:movStorage.code_storage+" - "+movStorage.name_storage,from:from,to:to})
        console.log(storageStory)
    }else{
        for (let i = 0; i < movimentation.length; i++) {
            const el = movimentation[i];
            let to
            let from
            // gestione ultima movimentazione
            if ((i==movimentation.length-1)&&(i>0)){
                if (mushElement.active==1){
                    to=moment().toISOString()
                }else{
                    to=mushElement.pick_date
                }
                from=movimentation[i-1].createdAt
                //console.log(movimentation[i-1].createdAt)
                //console.log(from,to)
                storageStory.push({storageId:el.to,from:from,to:to})
            } 
            // Prima movimentazione
            else if(i==0){
                from=mushElement.createdAt
                to=el.createdAt
                storageStory.push({storageId:el.to,from:from,to:to})
            }
            else{
                from=movimentation[i-1].createdAt
                to=el.createdAt
                storageStory.push({storageId:el.to,from:from,to:to})
            }
        }
    }

    // Recupero immagini note e le converto in base64
    if((mushElement.notes)&&(mushElement.notes.length)){
        for (let i = 0; i < mushElement.notes.length; i++) {
            const el = mushElement.notes[i];
            if(el.pict){
                const percorsoImmagine = path.join(
                    __dirname,
                    '..', '..', 
                    'public', 
                    'imgMushEleNote', 
                    String(mushElement.element_code), 
                    el.pict
                );
                let base64Image = null;
                try {
                    if (fs.existsSync(percorsoImmagine)) {
                        //const imageBuffer = fs.readFileSync(percorsoImmagine);
                        
                        const estensione = path.extname(el.pict).replace('.', '').toLowerCase();
                        const mimeType = estensione === 'jpg' ? 'jpeg' : estensione;
                        const image = await Jimp.read(percorsoImmagine);
                        if (image.width > image.height) {
                            image.resize({ w: 113 });
                        } else {
                            image.resize({ h: 113 });
                        } 
                        base64Image = await image.getBase64(`image/${mimeType}`);
                        mushElement.notes[i].pict=base64Image
                    } else {
                        console.warn(`File non trovato al percorso: ${percorsoImmagine}`);
                    }
                } catch (error) {
                    console.error("Errore durante la conversione dell'immagine:", error);
                }
            }
        }
    }

    let mushElementObj= {mushElement:mushElement,
                        parentElement:parentElement,
                        titoloFiltro:titoloFiltro,
                        filterCategory:filterCategory,
                        seeds:seeds,
                        areaView:areaView,
                        storageStory:storageStory,
                        publicPath:publicPath}

    try {
        const pdf=await generatePdfReport({mushElementObj:mushElementObj},"mushElementReport.ejs")
        if (getHtml==false){
            res.setHeader("Content-Type", "application/pdf");
            res.setHeader("Content-Disposition", "inline; filename=report_"+mushElement.element_code+".pdf");
            res.end(pdf); 
        } else {
            res.send(html)
        }
    } catch (err) {
        console.error(err);
        res.status(500).send("Errore durante la generazione del PDF");
    }
    
})



module.exports=router;
