const { Sequelize } = require('sequelize');
require('dotenv').config();

// O Render exige que usemos variáveis de ambiente para segurança
const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST,
  dialect: 'mysql',
  port: process.env.DB_PORT || 3306,
  logging: false,
});

module.exports = sequelize;