const express = require('express');
const path = require('path');

const app = express();

app.use(express.static(path.join(__dirname, 'public')));

const PORT = 3838;
app.listen(PORT, () => {
  console.log(`网格关卡界面服务运行在端口 ${PORT}`);
});
