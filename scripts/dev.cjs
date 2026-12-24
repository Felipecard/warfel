// Este arquivo também precisa abrir com o Node antigo do terminal.
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')
const { homedir } = require('os')

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 12)) {
  const version = fs.readFileSync(path.join(__dirname, '..', '.nvmrc'), 'utf8').trim()
  const nvm = process.env.NVM_DIR || path.join(homedir(), '.nvm')
  const bin = path.join(nvm, 'versions', 'node', 'v' + version, 'bin')
  const node = path.join(bin, 'node')
  if (!fs.existsSync(node) || node === process.execPath) {
    console.error('Warfel requer Node.js 22.12 ou superior. Na pasta do jogo, rode nvm install e nvm use.')
    process.exit(1)
  }
  console.log('Warfel · Usando Node.js ' + version + ' apenas para esta execução.')
  process.env.PATH = bin + path.delimiter + process.env.PATH
  const child = spawnSync(node, [__filename], { stdio: 'inherit' })
  if (child.error) throw child.error
  process.exitCode = child.status ?? 1
} else {
  const concurrently = require('concurrently')
  const { scripts } = require('../package.json')
  const { result } = concurrently([
    { name: 'server', command: scripts['dev:server'] },
    { name: 'client', command: scripts['dev:client'] }
  ], { killOthersOn: ['failure', 'success'] })
  result.catch(() => { process.exitCode = 1 })
}
