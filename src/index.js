const express = require('express');
const cors = require('cors');
const sequelize = require('./config/db');
const Asset = require('./models/Asset');

const app = express();
app.use(cors());
app.use(express.json());

// Rota para listar ativos (Usada na Planta Baixa)
app.get('/assets', async (req, res) => {
  const assets = await Asset.findAll();
  res.json(assets);
});

// Rota para atualizar status (Após inspeção no Mobile)
app.patch('/assets/:id/status', async (req, res) => {
  const { status } = req.body;
  await Asset.update({ status }, { where: { id: req.params.id } });
  res.sendStatus(200);
});

const PORT = process.env.PORT || 10000;
sequelize.sync().then(() => {
  app.listen(PORT, () => console.log(`SIMMPA API rodando na porta ${PORT}`));
});