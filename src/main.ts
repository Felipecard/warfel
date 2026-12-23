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

const menu = document.querySelector<HTMLElement>('#menu')!
const battle = document.querySelector<HTMLElement>('#battle')!
const dialog = document.querySelector<HTMLDialogElement>('#dialog')!
let selected: Faction = 'humans'
let opponent: Faction | 'random' = 'random'
let destroy: (() => void) | undefined
let playing = false
const lobby = new Lobby(dialog,begin,showMenu)

function showMenu() {
  lobby.leave()
  dialog.close()
  destroy?.()
  destroy = undefined
  playing = false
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
      </div>
      <div class="modes">
        <button id="play" class="primary">${icon('swords')} Jogar solo</button>
        <button id="multiplayer" class="primary">Multiplayer 1v1</button>
      </div>
    </section>
    <span class="version">Prototype 0.2</span>`
  const dropdown = menu.querySelector('select')!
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
  begin(new Match(selected,enemy))
}

function begin(match: Battle) {
  dialog.close()
  destroy?.()
  menu.hidden = true
  battle.hidden = false
  playing = true
  audio.start(match)
  destroy = launch(match, controls, finish)
}

function controls() {
  if (playing && !lobby.match) audio.pause(true)
  dialog.innerHTML = `
    <h2>${playing && !lobby.match ? 'Partida pausada' : 'Controles'}</h2>
    <p>Destrua o centro da cidade inimigo e proteja o seu.</p>
    ${lobby.match ? '<p>A partida online continua. Sair conta como derrota.</p>' : ''}
    <dl>
      <dt>Clique esquerdo</dt><dd>Selecionar e confirmar construção</dd>
      <dt>Arrastar / Shift + clique</dt><dd>Selecionar várias unidades</dd>
      <dt>Clique direito</dt><dd>Mover, atacar, coletar ouro ou retomar obra</dd>
      <dt>WASD / Setas</dt><dd>Mover a câmera</dd>
      <dt>Roda do mouse</dt><dd>Ajustar zoom</dd>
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

function finish(victory: boolean) {
  audio.finish()
  dialog.innerHTML = `<h2>${victory ? 'Vitória' : 'Derrota'}</h2>
    <p>${lobby.match?.disconnected ? 'Adversário desconectado.' : victory ? 'O centro da cidade inimigo foi destruído.' : 'Seu centro da cidade foi destruído.'}</p>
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
