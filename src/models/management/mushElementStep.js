/** Modello per l'archiviazione dei singoli step per elemento */
const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const MushElementStep = sequelize.define(
    'MushElementStep',
    {
      id: {
        type: DataTypes.BIGINT,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      element_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
      },
      step_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      recorded_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      source: {
        type: DataTypes.STRING(20),
        allowNull: true,
      },
      daypassed: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: 0,
      },
      notes: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      tableName: 'mushElementSteps',
      freezeTableName: true,
      timestamps: false,
      indexes: [
        {
          name: 'idx_mes_element_step_time',
          fields: ['element_id', 'step_id', 'recorded_at'],
        },
        {
          name: 'idx_mes_step_time',
          fields: ['step_id', 'recorded_at'],
        },
      ],
    }
  );

  MushElementStep.associate = (models) => {
    MushElementStep.belongsTo(models.mushElement, {
      foreignKey: {
        name: 'element_id',
        allowNull: false,
      },
      as: 'element',
    });

    MushElementStep.belongsTo(models.step, {
      foreignKey: {
        name: 'step_id',
        allowNull: false,
      },
      as: 'step',
    });
  };

  return MushElementStep;
};