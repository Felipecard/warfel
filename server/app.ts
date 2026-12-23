import { matchMaker, Server } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { roomName } from '../src/shared/protocol'
import { GameRoom } from './GameRoom'

export function createServer() {
  const prod = process.env.NODE_ENV === 'production'
  const origin = process.env.FRONTEND_URL ? new URL(process.env.FRONTEND_URL).origin : ''
  if (prod && !origin) throw Error('Defina FRONTEND_URL em produção.')
  const allowed = (value: string | null) => !!value &&
    (value === origin || (!prod && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(value)))

  // O núcleo lê esta variável ao iniciar, inclusive quando usamos setFixedTimestep.
  if (prod) delete process.env.COLYSEUS_LATENCY
  const { controller } = matchMaker
  controller.exposedMethods = ['create','joinById']
  controller.standardHttpStatus = true
  controller.DEFAULT_CORS_HEADERS['Access-Control-Allow-Origin'] = origin || 'http://localhost:5173'
  controller.getCorsHeaders = headers => {
    const requested = headers.get('origin')
    return { 'Access-Control-Allow-Origin': allowed(requested) ? requested! : controller.DEFAULT_CORS_HEADERS['Access-Control-Allow-Origin'], Vary:'Origin' }
  }

  const server = new Server({
    greet: false,
    transport: new WebSocketTransport({
      maxPayload: 16384,
      beforeUpgrade(request) {
        const requested = request.headers.get('origin')
        if (requested && !allowed(requested)) return new Response('Origin denied',{status:403})
      }
    }),
    express(app) {
      app.get('/health', (_req,res) => { res.json({status:'ok'}) })
    }
  })
  server.define(roomName,GameRoom)
  return server
}
