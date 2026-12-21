/** Modello per la definizione degli step */
const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Step = sequelize.define(
    'Step',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      step_code: {
        type: DataTypes.STRING(15),
        allowNull: false,
        unique: true,
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      phase: {
        type: DataTypes.STRING(30),
        allowNull: false,
      },
      sort_order: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      is_required: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      color:{
        type: DataTypes.STRING,
      },
      borderColor:{
        type: DataTypes.STRING,
      },
    },
    {
      tableName: 'steps',
      freezeTableName: true,
      timestamps: false,
    }
  );

  Step.associate = (models) => {
    Step.hasMany(models.mushElementStep, {
      foreignKey: {
        name: 'step_id',
        allowNull: false,
      },
      as: 'elementSteps',
    });
  };

  return Step;
};