const express = require('express');
const router = express.Router();
const db = require("../models");
const dropDownGenerator= require("../module/dropDownGenerator");
const { where } = require('sequelize');
const moment=require('moment');
const { create } = require('qrcode');

const Storage = db.storage;

router.get('/',async  (req, res) => {
    let redirectId=req.query.redirectId?req.query.redirectId:null
    const stages=await dropDownGenerator("dropDown","stageMushElement")
    let pickReasonDD=await db.dDOption.findAll({where:{ddMenu:"pickReason"}})
    res.render("storage",{redirectId:redirectId,stages:stages,pickReasonDD:pickReasonDD})
});

router.get('/getAll',async (req,res)=>{
    const storages=await Storage.findAll()
    res.status(200).json({storages:storages})
})

router.get('/storageZoom',async  (req, res) => {
    let storageId=req.query.storageId?req.query.storageId:null
    if(storageId!=null){
        const storageData=await Storage.findOne({where:{id:storageId},order:[["lastMove","ASC"]]})
        let pickReasonDD=await db.dDOption.findAll({where:{ddMenu:"pickReason"}})
        res.render("storageZoom",{storageData:storageData,pickReasonDD:pickReasonDD})
    }
    else{
        res.redirect('/storage');
    }
});

router.post('/newStorage',async (req,res)=>{
    console.log(req.body)
    await db.storage.create({
        name_storage:req.body.name_storage,
        code_storage:req.body.code_storage,
        area_HomeAssistant:req.body.area_HomeAssistant,
        isDump:req.body.isDump,
        note:req.body.note,
        rawmaterial:req.body.rawmaterial?req.body.rawmaterial:0,
        inoculum:req.body.inoculum?req.body.inoculum:0,
        spawn:req.body.spawn?req.body.spawn:0,
        propagation:req.body.propagation?req.body.propagation:0,
        container:req.body.container?req.body.container:0,
        indoor:req.body.indoor?req.body.indoor:0,
        province:req.body.province,
        address:req.body.address,
        city:req.body.city,
        cap: req.body.cap,
        lat: req.body.lat,
        long: req.body.long
    }).then(result=>{
        res.status(200).json(result)
    }).catch(err=>{
        console.log(err)
    })
})

router.post('/modStorage',async (req,res)=>{
    console.log(req.body)
    if (req.body.idStorage){
        await db.storage.update({
        name_storage:req.body.name_storage,
        code_storage:req.body.code_storage,
        area_HomeAssistant:req.body.area_HomeAssistant,
        isDump:req.body.isDump,
        note:req.body.note,
        rawmaterial:req.body.rawmaterial?req.body.rawmaterial:0,
        inoculum:req.body.inoculum?req.body.inoculum:0,
        spawn:req.body.spawn?req.body.spawn:0,
        propagation:req.body.propagation?req.body.propagation:0,
        container:req.body.container?req.body.container:0,
        indoor:req.body.indoor?req.body.indoor:0,
        province:req.body.province,
        address:req.body.address,
        city:req.body.city,
        cap: req.body.cap,
        lat: req.body.lat,
        long: req.body.long,
        },{where:{id:req.body.idStorage}}).then(result=>{
            res.status(200).json(result)
        }).catch(err=>{
            console.log(err)
        })
    } else {
        res.status(433).json({message:"idStorage missed"})
    }
    
})

router.delete('/deleteStorage',async (req,res)=>{
    let idStorage=req.query.idStorage?req.query.idStorage:false
    if (idStorage){
     await db.storage.destroy({where:{id:idStorage}})
     .then(result=>{
             res.status(200).json(result)
         }).catch(err=>{
             console.log(err)
         })
    }
})

router.get('/getOneStorage',async (req,res)=>{
    let storageId=req.query.storageId?req.query.storageId:null
    console.log(storageId)
    const storage=await Storage.findOne({where:{id:storageId}})
    const elements=await db.mushElement.findAll({where:{storageId:storageId},order:[["lastMove","DESC"]]})
    // INSERIRE ULTIMA MOVIMENTAZIONE
    res.status(200).json({storage:storage,elements:elements})
})

// Inserisce last move per allineare i record alla versione del 01-12
router.get('/inserisciLastMove',async (req,res)=>{
    const mushElements=await db.mushElement.findAll({order:[["createdAt","DESC"]]})
    for (let index = 0; index < mushElements.length; index++) {
        const el = mushElements[index];
        let movimentation= await db.movimentation.findAll({where:{relatedId:el.id},order:[["id","ASC"]]})
        let dataMagazzino= el.createdAt
        if(movimentation.length>0){
            const lastItem = movimentation.pop();
            dataMagazzino=lastItem.createdAt
        }
        if(el.id==1282){
            console.log(dataMagazzino,el.id)
        }

        let updateElement=await db.mushElement.update({lastMove:dataMagazzino},{where:{id:el.id}})
        console.log(updateElement)
    }
    res.status(200).json({messgae:"completato"})
})

// Sposta tutti gli elementi nel magazino di scarico
router.get('/spostaInactiveDiscarica',async (req,res)=>{
    try {
        const mushElements=await db.mushElement.findAll({where:{active:0},order:[["createdAt","DESC"]]})
    let dumpStorage=await db.storage.findOne({where:{isDump:1}, attributes:["id"]})
    for (let index = 0; index < mushElements.length; index++) {
         const el = mushElements[index];
        // if(el.element_code=="CPOS25M20IS1S310"){ // <-- Debuggare e rimuovere il limite
        if (el.storageId!=dumpStorage.id){
            await db.mushElement.update({lastMove:moment(el.pick_date).format("YYYY-MM-DD hh:mm:ss"),
                                        storageId:dumpStorage.id},{where:{id:el.id}})
            // Salvo la movimentazione
            let mushElementCode=el.element_code
            let to=dumpStorage.id
            let from=el.storageId
            let movType=el.type
            let movIdElement=el.id
            let nMov=await db.movimentation.count({where:{relatedId:movIdElement}})
            //console.log(nMov)
            // Se l'elemento non ha movimentazioni precedenti
            if (nMov==0){
                let newMove=await db.movimentation.create({relatedId:movIdElement,
                                            to:el.storageId,
                                            type:movType,
                                            mushElement:el.element_code,
                                movimentationDate: moment(el.createdAt).format("YYYY-MM-DD hh:mm:ss")})
            }
            let newMove=await db.movimentation.create({relatedId:movIdElement,
                                from:from,
                                to:to,
                                type:movType,
                                mushElement:mushElementCode,
                                movimentationDate: moment(el.pick_date).format("YYYY-MM-DD hh:mm:ss")
        })
            
        //}
    }
    }
    res.status(200).json({messgae:"completato"})
    } catch (error) {
        console.log(error)
    res.status(433).json({messgae:error})
        
    }
    
})

router.get('/getRawMaterial',async (req,res)=>{
    let storageId=req.query.storageId?req.query.storageId:null
    const rawMaterial=await db.rawMaterial.findAll({where:{storageId:storageId}})
    res.status(200).json({item:rawMaterial})
})

router.get('/getMushElement',async (req,res)=>{
    let storageId=req.query.storageId?req.query.storageId:null
    const rawMaterial=await db.mushElement.findAll({where:{storageId:storageId,active:1}})
    res.status(200).json({item:rawMaterial})
})

module.exports=router;