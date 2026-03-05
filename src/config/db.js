const { Sequelize } = require('sequelize');
require('dotenv').config();

// configuração exigida para o Render
const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASS,
  {
    host: process.env.DB_HOST,
    port: 4000,
    dialect: 'mysql',
    dialectOptions: {
      ssl: {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true, // TiDB exige SSL seguro
      },
    },
    logging: false,
  }
);

module.exports = sequelize;