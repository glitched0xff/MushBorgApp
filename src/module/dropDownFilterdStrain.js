
const moment=require("moment")
const { Op,where,fn,col,literal } = require('sequelize');
const db = require("../models");

module.exports=async ()=>{
    const strains = await db.strain.findAll({
        where: {
            id: {
            [Op.in]: literal(`(
                SELECT DISTINCT strainId 
                FROM mushElements 
                WHERE active = 1 AND strainId IS NOT NULL
            )`)
            }
        },
        order:[['strain_name', 'DESC']]
        });

    const strainUnused = await db.strain.findAll({
        where: {
            id: {
            [Op.notIn]: literal(`(
                SELECT DISTINCT strainId 
                FROM mushElements 
                WHERE active = 1 AND strainId IS NOT NULL
            )`)
            }
        }
        });

    let strainDD=[]
    strains.forEach(elem => {
        strainDD.push({val:elem.id+"|"+elem.species_code+"|"+elem.sub_code,txt:elem.strain_name+" - "+elem.species_code})
    });
    strainDD.push({val:"",txt:""})
    strainDD.push({val:"",txt:"-- Non utilizzati"})
    strainUnused.forEach(elem => {
        strainDD.push({val:elem.id+"|"+elem.species_code+"|"+elem.sub_code,txt:elem.strain_name+" - "+elem.species_code})
    });
    // console.log(strainDD)
    // console.log(strainDD.length)
    return strainDD
}