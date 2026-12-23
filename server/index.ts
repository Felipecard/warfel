import { createServer } from './app'

const port = Number(process.env.PORT || 2567)
const server = createServer()
server.listen(port,'0.0.0.0').then(()=>{
  console.info('Warfel 0.2 · Colyseus · porta', port)
}).catch(error=>{
  console.error(error)
  process.exit(1)
})
