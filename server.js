const { fork } = require('child_process');
const path = require('path');

console.log('🚀 启动园区动线判定游戏服务...\n');

const server9838 = fork(path.join(__dirname, 'server-9838.js'));
const server3838 = fork(path.join(__dirname, 'server-3838.js'));

server9838.on('exit', (code) => {
  console.log(`\n❌ 动线判定服务 (9838端口) 已退出，退出码: ${code}`);
});

server3838.on('exit', (code) => {
  console.log(`\n❌ 网格关卡界面服务 (3838端口) 已退出，退出码: ${code}`);
});

process.on('SIGINT', () => {
  console.log('\n\n🛑 正在停止服务...');
  server9838.kill();
  server3838.kill();
  process.exit(0);
});

setTimeout(() => {
  console.log('\n✅ 服务启动完成！');
  console.log('   网格关卡界面: http://localhost:3838');
  console.log('   动线判定API:   http://localhost:9838');
  console.log('\n💡 打开浏览器访问 http://localhost:3838 开始游戏');
}, 500);
