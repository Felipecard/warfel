import '@fontsource/cinzel/latin-700.css'
import '@fontsource/cinzel/latin-800.css'
import '@fontsource/source-sans-3/latin-400.css'
import '@fontsource/source-sans-3/latin-600.css'
import './ui/menu.css'
import './ui/game.css'
import { factionIds, factions, type Faction } from './config/factions'
import { icon } from './ui/icons'
import { Match } from './game/match'
import { Lobby } from './online/lobby'
import type { Battle } from './shared/battle'
import { launch } from './view/scene'
import { audio } from './audio'
import { eras } from './config/eras'
import { difficulties, type Difficulty } from './config/rules'

const menu = document.querySelector<HTMLElement>('#menu')!
const battle = document.querySelector<HTMLElement>('#battle')!
const dialog = document.querySelector<HTMLDialogElement>('#dialog')!
const loadingScreen = document.querySelector<HTMLElement>('#loading')!
const loadingProgress = document.querySelector<HTMLElement>('#loading-progress')!
const loading = {
  progress(value: number) { loadingProgress.textContent = Math.round(value * 100) + '%' },
  done() {
    loadingScreen.hidden = true
    audio.begin()
  },
}
let selected: Faction = 'humans'
let opponent: Faction | 'random' = 'random'
// A dificuldade escolhida fica salva entre as visitas.
let difficulty: Difficulty = localStorage.getItem('warfel-dificuldade') as Difficulty in difficulties
  ? localStorage.getItem('warfel-dificuldade') as Difficulty : 'normal'
let destroy: (() => void) | undefined
let playing = false
let current: Battle | undefined
const lobby = new Lobby(dialog,begin,showMenu)

function showMenu() {
  lobby.leave()
  dialog.close()
  destroy?.()
  destroy = undefined
  playing = false
  loadingScreen.hidden = true
  audio.menu()
  battle.hidden = true
  menu.hidden = false
  menu.innerHTML = `
    <div class="utilities">
      <button id="help">${icon('book')} Controles</button>
      <button id="full" title="Alternar tela cheia" aria-label="Alternar tela cheia">${icon('expand')}</button>
    </div>
    <section class="setup">
      <h1>Warfel</h1>
      <h2 class="rule">Escolha sua facção</h2>
      <div class="choices">
        ${factionIds.map(id => `
          <button class="banner ${id}" data-id="${id}">
            <span class="art"></span>
            <span class="frame"><i></i><i></i><i></i><i></i></span>
            <span class="chosen">${icon('check')}</span>
            <span class="crest">${icon(id)}</span>
            <strong>${factions[id].name}</strong><small>${factions[id].motto}</small>
          </button>`).join('')}
      </div>
      <div class="opponent">
        <label for="opponent">Inimigo</label>
        <div class="select">${icon('shuffle')}<select id="opponent"></select>${icon('arrow')}</div>
        <label for="difficulty">Dificuldade</label>
        <div class="select">${icon('swords')}<select id="difficulty">
          ${(Object.keys(difficulties) as Difficulty[]).map(d => `<option value="${d}"${d === difficulty ? ' selected' : ''}>${difficulties[d].name}</option>`).join('')}
        </select>${icon('arrow')}</div>
      </div>
      <div class="modes">
        <button id="play" class="primary">${icon('swords')} Jogar solo</button>
        <button id="multiplayer" class="primary">Multiplayer 1v1</button>
      </div>
    </section>
    <span class="version">Prototype 0.2</span>`
  const dropdown = menu.querySelector<HTMLSelectElement>('#opponent')!
  menu.querySelector<HTMLSelectElement>('#difficulty')!.onchange = e => {
    difficulty = (e.target as HTMLSelectElement).value as Difficulty
    localStorage.setItem('warfel-dificuldade', difficulty)
  }
  const banners = menu.querySelectorAll<HTMLButtonElement>('.banner')
  function select(id: Faction) {
    selected = id
    if (selected === opponent) opponent = 'random'
    for (const b of banners) b.setAttribute('aria-pressed', String(b.dataset.id === id))
    dropdown.innerHTML = '<option value="random">Aleatório</option>' + factionIds.filter(other => other !== id)
      .map(other => `<option value="${other}">${factions[other].name}</option>`).join('')
    dropdown.value = opponent
  }
  select(selected)
  dropdown.onchange = () => { opponent = dropdown.value as typeof opponent }
  for (const b of banners) b.onclick = () => select(b.dataset.id as Faction)
  menu.querySelector<HTMLButtonElement>('#play')!.onclick = start
  menu.querySelector<HTMLButtonElement>('#multiplayer')!.onclick = () => lobby.open(selected)
  menu.querySelector<HTMLButtonElement>('#help')!.onclick = () => controls()
  menu.querySelector<HTMLButtonElement>('#full')!.onclick = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen()
  }
}

function start() {
  const others = factionIds.filter(id => id !== selected)
  const enemy = opponent === 'random' ? others[Math.floor(Math.random() * others.length)] : opponent
  begin(new Match(selected,enemy,true,difficulty))
}

function begin(match: Battle) {
  dialog.close()
  destroy?.()
  loading.progress(0)
  loadingScreen.hidden = false
  menu.hidden = true
  battle.hidden = false
  playing = true
  current = match
  audio.start(match)
  destroy = launch(match, controls, finish, loading)
}

function controls() {
  if (playing && !lobby.match) audio.pause(true)
  dialog.innerHTML = `
    <h2>${playing && !lobby.match ? 'Partida pausada' : 'Controles'}</h2>
    <p>Destrua o centro da cidade inimigo e proteja o seu. Aos 8 minutos a zona do centro desperta: quem tiver mais tropas nela por 90 segundos, somados, também vence.</p>
    ${lobby.match ? '<p>A partida online continua. Sair conta como derrota.</p>' : ''}
    <dl>
      <dt>Clique esquerdo</dt><dd>Selecionar e confirmar construção</dd>
      <dt>Arrastar / Shift + clique</dt><dd>Selecionar várias unidades</dd>
      <dt>Clique direito</dt><dd>Mover, atacar, coletar ouro, retomar obra ou consertar</dd>
      <dt>WASD / Setas</dt><dd>Mover a câmera</dd>
      <dt>Roda do mouse</dt><dd>Ajustar zoom</dd>
      <dt>Shift + 1–9</dt><dd>Salvar a seleção como grupo</dd>
      <dt>1–9</dt><dd>Selecionar o grupo (duas vezes centraliza a câmera)</dd>
      <dt>Espaço</dt><dd>Voltar à base</dd>
      <dt>M</dt><dd id="sound-state">${audio.muted ? 'Ativar som' : 'Silenciar som'}</dd>
      <dt>Esc</dt><dd>Cancelar ação ou abrir o menu</dd>
      <dt>F2</dt><dd>Exibir dados de depuração</dd>
      ${lobby.match ? '<dt>F3</dt><dd>Exibir dados da conexão</dd>' : ''}
    </dl>
    <button class="primary" id="back">${playing ? 'Continuar' : 'Voltar'}</button>
    ${playing ? '<button id="quit">Sair da partida</button>' : ''}`
  dialog.querySelector<HTMLButtonElement>('#back')!.onclick = () => dialog.close()
  if (playing) dialog.querySelector<HTMLButtonElement>('#quit')!.onclick = showMenu
  dialog.oncancel = null
  dialog.showModal()
}

// Quadro comparativo do fim da partida. Destaca o melhor valor de cada linha.
function summary(match: Battle) {
  const me = match.players[match.side], foe = match.players[match.opponent]
  const total = (p: typeof me) => p.stats.trained.worker + p.stats.trained.melee + p.stats.trained.ranged
  const rows: [string, (p: typeof me, other: typeof me) => number, boolean?][] = [
    ['Ouro minerado', p => p.stats.mined],
    ['Operários treinados', p => p.stats.trained.worker],
    ['Infantaria treinada', p => p.stats.trained.melee],
    ['Arqueiros treinados', p => p.stats.trained.ranged],
    ['Total de unidades', total],
    ['Inimigos abatidos', (_, other) => other.stats.lost],
    ['Unidades perdidas', p => p.stats.lost, true],
    ['Prédios construídos', p => p.stats.built],
    ['Prédios perdidos', p => p.stats.razed, true],
  ]
  const cell = (value: number, other: number, lowerIsBetter?: boolean, unit = '') =>
    `<td${value !== other && (value < other) === !!lowerIsBetter ? ' class="best"' : ''}>${value.toLocaleString('pt-BR')}${unit}</td>`
  const zone = (side: number) => Math.floor(match.zone.control[side]*100)
  const time = Math.floor(match.time)
  const head = (p: typeof me, label: string) =>
    `<th style="--tone:${factions[p.faction].color}">${label}<small>${factions[p.faction].name}</small></th>`
  return `<table class="summary">
    <caption>Duração ${Math.floor(time/60)}:${String(time%60).padStart(2,'0')}</caption>
    <thead><tr><th></th>${head(me,'Você')}${head(foe,'Inimigo')}</tr></thead>
    <tbody>
      <tr><th>Era alcançada</th><td>${eras[me.era].title}</td><td>${eras[foe.era].title}</td></tr>
      <tr><th>Domínio da zona</th>${cell(zone(match.side),zone(match.opponent),false,'%')}${cell(zone(match.opponent),zone(match.side),false,'%')}</tr>
      ${rows.map(([label,get,lower]) => {
        const a = get(me,foe), b = get(foe,me)
        return `<tr><th>${label}</th>${cell(a,b,lower)}${cell(b,a,lower)}</tr>`
      }).join('')}
    </tbody>
  </table>`
}

function finish(victory: boolean) {
  audio.finish(victory)
  dialog.innerHTML = `<h2>${victory ? 'Vitória' : 'Derrota'}</h2>
    <p>${lobby.match?.disconnected ? 'Adversário desconectado.' : current?.reason === 'zone'
      ? (victory ? 'Você dominou a zona da vitória.' : 'O inimigo dominou a zona da vitória.')
      : victory ? 'O centro da cidade inimigo foi destruído.' : 'Seu centro da cidade foi destruído.'}</p>
    ${current ? summary(current) : ''}
    ${lobby.match ? '' : '<button class="primary" id="again">Jogar novamente</button>'}
    <button id="quit">Menu principal</button>`
  if (!lobby.match) dialog.querySelector<HTMLButtonElement>('#again')!.onclick = start
  dialog.querySelector<HTMLButtonElement>('#quit')!.onclick = showMenu
  dialog.oncancel = e => e.preventDefault()
  if (!dialog.open) dialog.showModal()
}
dialog.addEventListener('close', () => {
  if (playing && !lobby.match && !dialog.open) audio.pause(false)
})
window.addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement || e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
  audio.toggle()
  const label = document.getElementById('sound-state')
  if (label) label.textContent = audio.muted ? 'Ativar som' : 'Silenciar som'
})
showMenu()
const url = new URL(location.href)
const invite = url.searchParams.get('room')
if (invite) {
  url.searchParams.delete('room')
  history.replaceState(null,'',url)
  lobby.open(selected,invite)
}
window.addEventListener('pagehide',()=>lobby.leave())
