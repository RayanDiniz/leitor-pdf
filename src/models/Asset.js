const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const Asset = sequelize.define('Asset', {
  name: { type: DataTypes.STRING, allowNull: false },
  category: { type: DataTypes.ENUM('Civil', 'Elétrico', 'Hidrossanitário', 'Incêndio') },
  status: { 
    type: DataTypes.ENUM('Verde', 'Amarelo', 'Vermelho', 'Cinza'),
    defaultValue: 'Cinza' 
  },
  location: { type: DataTypes.STRING }, // Ex: ETA Italuis
  x_pos: { type: DataTypes.FLOAT }, // Posição X na imagem da planta
  y_pos: { type: DataTypes.FLOAT }  // Posição Y na imagem da planta
});

module.exports = Asset;