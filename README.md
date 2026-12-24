# Warfel — Prototype 0.2

RTS medieval 2D para navegador. Jogue **Multiplayer 1v1** em sala privada ou **Jogar solo** contra a IA. Humanos, Orcs e Elfos começam com um centro da cidade, quatro operários e 500 de ouro. Destrua o centro adversário para vencer.

## Como rodar localmente

Use Node.js 22.12 ou superior e npm. Com nvm, rode `nvm install` e `nvm use` na raiz para usar o Node 22.22.3 testado. Depois execute

```sh
npm install
npm run dev
```

O comando inicia o Vite e o Colyseus juntos. Se o terminal estiver com um Node antigo, `npm run dev` procura a versão do `.nvmrc` já instalada pelo nvm e a usa apenas nesta execução. Para instalar dependências, testar ou compilar, use `nvm use` antes.

Abra o endereço exibido pelo Vite, normalmente [localhost:5173](http://localhost:5173). Para conferir o servidor, abra [localhost:2567/health](http://localhost:2567/health). A resposta esperada é `{"status":"ok"}`. Use mouse e teclado, de preferência em 1280×720 ou mais.

Para jogar sozinho, selecione sua facção, escolha o adversário ou mantenha **Aleatório** e clique em **Jogar solo**. Este modo funciona mesmo sem o servidor.

## Como testar usando duas abas

1. **Criar sala** — Na primeira aba, escolha **Multiplayer 1v1 → Criar sala**. Clique em **Copiar código** ou **Copiar link**.
2. **Entrar** — Na segunda aba, abra o link e clique em **Entrar**. Também pode abrir o menu **Multiplayer 1v1**, colar o código no campo **Entrar em sala** e confirmar. Preserve maiúsculas e minúsculas. O link usa `?room=ID`.
3. **Começar** — Cada pessoa escolhe a facção no lobby e clica em **Pronto**. Vale escolher a mesma facção. Trocar de facção cancela o próprio pronto. Quando os dois confirmam, o servidor inicia a partida.
4. **Conferir** — Cada aba mostra “Você” ao lado da sua facção e começa na sua base. P1 fica à esquerda e P2 à direita. Use **Espaço** para voltar à base. O minimapa online usa verde para aliados e vermelho para inimigos. **F3** alterna os dados da conexão, sala, sessão, tick e contagem de entidades.
5. **Jogar** — Colete ouro, construa os dois prédios militares e treine tropas. Confira o mesmo combate nas duas abas. Quando um centro cair, compare as telas de vitória e derrota. Abrir o menu com Esc ou mudar de aba mantém a simulação online em andamento.

![Sala privada de Warfel com humanos e orcs](docs/multiplayer.jpg)

## Arquitetura e estado autoritativo

- **CLIENT** · [Lobby e OnlineMatch](src/online) usam o [SDK do Colyseus](https://docs.colyseus.io/getting-started/typescript). O cliente mantém câmera, seleção, prévia da obra, interface, sons e animações locais. Recebe os dados da sala e interpola posições até a última amostra recebida. O Phaser desenha as entidades.
- **SERVER** · [GameRoom](server/GameRoom.ts) cria a partida, identifica o lado pela sessão e executa [Match](src/game/match.ts) com a IA desativada. O relógio fixo preserva os 30 passos por segundo da simulação original. [A sala](https://docs.colyseus.io/room) transmite diferenças de estado a 15 Hz por [Schema](https://docs.colyseus.io/state). Efeitos e sons pontuais vão em mensagens separadas.
- **SHARED** · [Estado, contrato da cena e protocolo](src/shared), [configurações](src/config) e [tipos](src/game/types.ts) são comuns aos dois ambientes. O modo solo executa a mesma simulação no navegador, com IA.

Cada intenção passa pelo [formato estrito](src/shared/protocol.ts) e pelas [validações do servidor](server/commands.ts). A sala aceita `SELECT_FACTION` e `READY` no lobby. Em jogo aceita `MOVE`, `ATTACK`, `GATHER`, `BUILD`, `RESUME_BUILD`, `TRAIN_UNIT` e `ADVANCE_ERA`. A retomada de obras e as eras já faziam parte do jogo. Um grupo com um ID inválido é recusado por inteiro. A sala limita mensagens a 40 por segundo por cliente.

O servidor calcula rotas, colisões, ordens, extração e entrega de ouro, custos, filas, população, eras, danos, mortes e resultado. [A sincronização](server/sync.ts) mantém os objetos do Schema por ID. O navegador recebe os jogadores por sessão e as entidades por ID, sem enviar sprites nem a seleção.

## Variáveis de ambiente

| Variável | Onde definir | Valor |
| --- | --- | --- |
| `VITE_GAME_SERVER_URL` | Vite, antes do build | Em desenvolvimento usa `http://localhost:2567` por padrão. Em produção informe a URL HTTPS pública do Web Service, sem `/health`. |
| `FRONTEND_URL` | Servidor | Origem do site, por exemplo `https://warfel-client.onrender.com`. Obrigatória em produção. Em desenvolvimento também aceita localhost e loopback. |
| `PORT` | Servidor | Porta atribuída pelo Render. Padrão local 2567. |
| `NODE_ENV` | Servidor | `production` no Render. |
| `COLYSEUS_LATENCY` | Servidor local | Opcional, latência de ida e volta em ms. Ignorada em produção. |

O Vite lê `.env.local`, conforme o [.env.example](.env.example). Para o servidor, exporte as variáveis no terminal ou configure no painel de hospedagem. Uma alteração em `VITE_GAME_SERVER_URL` exige novo build do frontend. Mantenha somente valores públicos nas variáveis `VITE_*`. O SDK usa WebSocket local e [WSS no Render](https://render.com/docs/websocket) a partir das respectivas URLs HTTP e HTTPS. O backend verifica a origem do navegador para CORS e para a abertura do WebSocket.

## Como fazer deploy no Render

Use um repositório GitHub com a raiz deste projeto, inclusive `package-lock.json`, `public/`, `src/`, `tests/` e `server/`. O deploy usa uma única instância e salas em memória.

1. Crie uma conta no [Render](https://dashboard.render.com/) ou entre na sua conta.
2. Conecte o GitHub e autorize acesso ao repositório do jogo. Escolha a mesma branch nos dois serviços.
3. Em **New → Web Service**, selecione o repositório, runtime **Node**, plano **Free** e um nome disponível como `warfel-server`. Deixe a raiz do projeto como diretório de trabalho.
4. Em **Build Command**, use `npm ci --include=dev && npm run typecheck && npm run build:server`.
5. Em **Start Command**, use `npm start`. O Node executa `build/index.mjs`. Defina **Health Check Path** como `/health`. O [Web Service](https://render.com/docs/web-services) escuta em `0.0.0.0` na porta fornecida pelo Render.
6. Defina `NODE_VERSION=22.22.3`, `NODE_ENV=production` e `FRONTEND_URL` com a origem HTTPS prevista para o site, por exemplo `https://warfel-client.onrender.com`. Crie o serviço, aguarde o deploy e anote a URL HTTPS atribuída ao backend.
7. Em **New → Static Site**, use o mesmo repositório, nome como `warfel-client`, **Build Command** `npm ci --include=dev && npm run build:client` e **Publish Directory** `dist`.
8. No site, defina `NODE_VERSION=22.22.3`, `SKIP_INSTALL_DEPS=true` (o comando já instala as dependências) e `VITE_GAME_SERVER_URL` com a URL real do backend, por exemplo `https://warfel-server.onrender.com`. Consulte as opções de [Static Sites](https://render.com/docs/static-sites) e [Node](https://render.com/docs/node-version).
9. Publique o site. Confira as duas URLs reais, pois o Render pode acrescentar sufixos. Ajuste `FRONTEND_URL` no backend para a origem exata do site e faça novo deploy caso tenha mudado. Se corrigir a URL do servidor no site, faça novo build do site.
10. Abra `/health` no domínio do backend. Em dois computadores, abra a URL pública do **site**, crie uma sala e compartilhe o link. Confira o mesmo ID e ticks em avanço com F3. Um link de localhost só funciona na própria máquina.

**Alternativa com Blueprint** — Use **New → Blueprint** e selecione o repositório com [render.yaml](render.yaml). Informe as duas URLs pedidas na criação e confira os domínios como no passo 9. Use esse caminho ou a configuração manual para evitar serviços duplicados. A [especificação do Render](https://render.com/docs/blueprint-spec) descreve os campos e as variáveis solicitadas na criação.

## Verificação

| Comando | Resultado |
| --- | --- |
| `npm run dev:client` / `npm run dev:server` | Inicia apenas o componente escolhido |
| `npm run typecheck` | Verifica cliente, servidor e testes |
| `npm test` | Executa a simulação solo e a integração online em porta local temporária |
| `npm run test:online` | Abre conexões reais, valida o lobby, mensagens inválidas, movimento e economia, luta até destruir um centro e compara os resultados |
| `npm run build` | Verifica tipos e produz `dist/` e `build/index.mjs` |
| `npm start` / `npm run preview` | Inicia o servidor compilado ou serve o site compilado |

Para testar a versão compilada localmente, rode `VITE_GAME_SERVER_URL=http://localhost:2567 npm run build`. Em um terminal, rode `NODE_ENV=production FRONTEND_URL=http://localhost:4173 npm start`. Em outro, rode `npm run preview -- --port 4173 --strictPort` e abra [localhost:4173](http://localhost:4173).

[O teste online](tests/multiplayer.ts) usa a [simulação de latência do Colyseus](https://docs.colyseus.io/server) a 50, 100 e 200 ms para movimento e interpolação. Para testar manualmente em desenvolvimento, use por exemplo `COLYSEUS_LATENCY=200 npm run dev`. Reinicie sem a variável para desativar.

## PROTOTYPE 0.2 LIMITATIONS

- Salas privadas para dois jogadores com link ou código, sem matchmaking, contas, ranking ou histórico.
- Um único processo guarda as partidas em memória. Reiniciar o servidor ou fazer deploy encerra as salas.
- Sair do lobby libera a vaga. Durante a partida, sair, recarregar ou perder a conexão encerra o duelo assim que o servidor detectar a queda. O adversário recebe a vitória. Sem reconexão automática.
- O [plano gratuito do Render](https://render.com/docs/free) pode suspender o servidor após 15 minutos sem tráfego de entrada. Aguarde a primeira conexão. A interface espera até 90 segundos e oferece **Tentar novamente**.
- O cliente interpola as posições recebidas. Em conexões lentas, há um intervalo entre o clique e o movimento. A visão do mapa continua completa.

## Primeira partida

1. Arraste o mouse em volta dos quatro operários. Clique com o botão direito na mina mais próxima da base. Cada operário recolhe até 10 de ouro por viagem. O saldo só aumenta quando ele volta e termina o depósito.
2. Selecione seu centro da cidade e treine outro operário. Os custos são cobrados ao entrar na fila.
3. Selecione um operário, clique em **Construir** e escolha o prédio pela tropa indicada. Confirme com o **botão esquerdo** em uma área verde. Cada prédio militar custa 150 de ouro e leva 10 segundos para ficar pronto após a chegada do operário. Se ele parar ou morrer, selecione outro e clique com o botão direito na obra.
4. Treine guerreiros no quartel e atiradores no campo ou na tenda de arqueiros. As filas funcionam ao mesmo tempo e compartilham as vagas de população. Use **Construir → Casa** antes de atingir o limite. Se todas as saídas estiverem ocupadas, mova as tropas próximas.
5. Selecione o exército e clique com o **botão direito** no terreno livre para avançar. Use o minimapa para enxergar a base inimiga.
6. Clique com o botão direito no centro da cidade inimigo para concentrar o ataque. Sua destruição encerra a partida. Se o seu cair primeiro, o adversário vence.

## Eras

[Veja o painel do centro da cidade](docs/avancar-era.jpg) e [acompanhe a evolução das três facções](docs/eras.webm).

Selecione o **Centro da Cidade** e clique em **Avançar para a Era II** ou **Avançar para a Era III**. O custo é descontado no início. A barra superior mostra o tempo que falta mesmo com outra unidade selecionada. Você pode continuar treinando operários e soldados durante o avanço.

| Era | Custo | Duração | Vida dos prédios | Vida e dano de guerreiros e atiradores |
| --- | ---: | ---: | ---: | ---: |
| I · Acampamento | Inicial | — | Base | Base |
| II · Vila | 500 de ouro | 20 s | +20% | +20% |
| III · Fortaleza | 1.000 de ouro | 35 s | +40% | +40% |

Os bônus são totais em relação à Era I, com os atributos arredondados para o inteiro mais próximo. O avanço inclui as tropas existentes, as obras em andamento e tudo que for criado depois. A vida atual conserva a mesma porcentagem. Por exemplo, um centro com 625 de 1.250 pontos de vida passa a 750 de 1.500. Os operários e a capacidade das casas permanecem iguais.

A IA paga os mesmos preços. Depois da primeira e da segunda ofensivas, pode poupar para a próxima era se tiver operários suficientes e a base estiver segura.

### Equipamento por era

Quando o avanço termina, os humanos e orcs em campo e seus retratos mudam de aparência sem interromper as ordens. Quem sai da fila já usa o equipamento da era atual. Cada jogador evolui separadamente. As unidades caídas conservam o equipamento que usavam ao morrer.

#### Humanos

![Espadachim, arqueiro e camponês nas três eras](docs/humanos-eras.jpg)

| Animações no jogo | Espadachim | Arqueiro | Camponês |
| --- | --- | --- | --- |
| [Era I](docs/humanos-era-1.webm) | Espada curta, sem armadura ou escudo | Arco de madeira e aljava | Picareta e roupa rústica |
| [Era II](docs/humanos-era-2.webm) | Espada maior, capacete e túnica azul | Capuz azul e botas | Bandana azul e botas |
| [Era III](docs/humanos-animacao.webm) | Armadura completa e escudo | Túnica e capuz | Túnica e capuz |

#### Orcs

![Guerreiro, arqueiro e peão orcs nas três eras](docs/orcs-eras.jpg)

| Animações no jogo | Guerreiro | Arqueiro | Peão |
| --- | --- | --- | --- |
| [Era I](docs/orcs-era-1.webm) | Tacape curto de madeira | Arco e aljava com uma tira de couro | Picareta simples e cinto de corda |
| [Era II](docs/orcs-era-2.webm) | Ombreira de couro e tacape reforçado | Capuz vermelho e braçadeiras | Bandana, botas e braçadeiras |
| [Era III](docs/orcs-oito-animacao.webm) | Duas ombreiras com espinhos | Colete de couro e capuz | Colete com tiras cruzadas |

## Casas e população

O contador ao lado do ouro começa em **4/7**. Cada operário, guerreiro ou atirador ocupa uma vaga. O painel indica separadamente as reservas das filas. Quando as vagas acabam, o contador fica vermelho e o jogo recusa novos pedidos sem descontar ouro.

Cada casa custa **60 de ouro**, leva **6 segundos** de obra e acrescenta **5 vagas** quando fica pronta. O limite sobe para 12, 17, 22 e assim por diante. A IA segue as mesmas regras.

Se uma casa cair, você mantém todos os habitantes. Quando a população alcança ou supera o novo limite, o treinamento pausa. A fila mantém o progresso e retoma automaticamente quando outra casa fica pronta ou uma baixa libera espaço.

Veja as casas dos [Humanos](docs/casas-humans.png), [Orcs](docs/casas-orcs.png) e [Elfos](docs/casas-elves.png). Para ajustar o limite inicial e as vagas por casa, altere `economy.initialPopulationLimit` e `buildings.house.housing` em [rules.ts](src/config/rules.ts).

## Controles

| Entrada | Ação |
| --- | --- |
| Clique esquerdo em um alvo | Seleciona uma unidade, prédio ou mina |
| Clique esquerdo no chão | Limpa a seleção |
| Clique direito no chão | Move as unidades selecionadas em formação |
| Arrastar com o botão esquerdo | Seleciona um grupo de unidades aliadas |
| Shift + clique | Adiciona ou remove uma unidade aliada |
| Botão esquerdo em área verde ao construir | Confirma a posição do prédio |
| Botão direito ao escolher o local da obra | Cancela a colocação do prédio |
| Botão direito em inimigo | Ordena aos soldados que ataquem o alvo |
| Botão direito na mina ou obra | Ordena aos operários que coletem ou retomem a construção |
| WASD ou setas | Desloca a câmera |
| Roda do mouse | Ajusta o zoom |
| Clique no minimapa | Centraliza a câmera no ponto escolhido |
| Espaço | Volta à base |
| M | Silencia ou reativa a música e os efeitos |
| Esc | Cancela o modo de construção ou abre os controles. Pausa somente no modo solo |
| F2 | Alterna FPS, detalhes de colisões, alcance e dados da partida |
| F3 | Alterna o diagnóstico de rede no multiplayer |

A seta indica o trajeto para a mina. A picareta indica extração, a moeda e a seta de retorno indicam transporte e o sinal de mais indica depósito. Ao selecionar um operário, o painel também descreve a tarefa. Barras verdes identificam aliados e vermelhas identificam inimigos.

## Som

A música do menu começa no primeiro clique ou toque de tecla se o navegador bloquear a reprodução automática. A partida tem sua própria trilha. Pausar a partida ou ocultar a aba interrompe o áudio temporariamente.

Os 14 MP3 ficam em [public/art/som](public/art/som). Cada facção tem um som de golpe corpo a corpo. Os arqueiros das três facções compartilham o som de disparo.

[Ouça os efeitos em uma batalha de demonstração sem música](docs/sons.webm).

- O clique toca nos botões do menu, da pausa e do painel de ações, inclusive ao pedir novas tropas. Outro aviso toca quando a unidade fica pronta.
- Os seus operários respondem uma vez por ordem de movimento, coleta, construção ou retomada de obra, mesmo em grupo. Cada carga de ouro tem três batidas de picareta sincronizadas com as faíscas.
- Uma obra sua emite um aviso ao ficar pronta.
- O som de morte toca no início da queda de uma unidade de qualquer lado.
- Uma construção concluída emite um estalo ao chegar a 50% de vida. O desabamento usa a gravação longa e continua na tela de vitória ou derrota.
- A vinheta de fim de jogo começa logo após o impacto inicial da queda do centro da cidade, tanto na vitória quanto na derrota.

Sons idênticos simultâneos são agrupados. Os volumes, os pontos de início e os intervalos entre repetições ficam em [src/audio.ts](src/audio.ts).

## Facções

| Facção | Centro da cidade na Era III | Treino corpo a corpo | Treino à distância |
| --- | --- | --- | --- |
| Humanos | Castelo → Camponês | Quartel → Espadachim | Campo de Tiro → Arqueiro |
| Orcs | Castelo da Horda → Peão Orc | Quartel da Horda → Guerreiro Orc | Tenda dos Arqueiros → Arqueiro Orc |
| Elfos | Castelo Ancestral → Servo Élfico | Quartel dos Guardiões → Guardião Élfico | Campo dos Arqueiros → Arqueira Élfica |

Operários têm estatísticas iguais e não atacam. Orcs treinam tropas baratas e rápidas. Elfos pagam mais por soldados resistentes e arqueiros de maior alcance. Humanos ficam entre os dois. Soldados parados detectam adversários próximos e têm um limite de perseguição. Uma ordem explícita de ataque mantém o alvo até sua destruição ou nova ordem.

## Código e balanceamento

O projeto usa TypeScript estrito, Vite e Phaser 3 com Canvas. A interface usa HTML e CSS. A simulação avança em passos fixos e pode rodar sem o navegador. No modo online a partida fica na memória do servidor.

| Local | Responsabilidade |
| --- | --- |
| [src/config/eras.ts](src/config/eras.ts) | Custos, tempos de avanço e bônus de cada era |
| [src/config/factions.ts](src/config/factions.ts) | Nomes, cores e estatísticas por função. Em cada unidade, altere `cost`, `time`, `hp`, `damage`, `speed`, `interval`, `range` e `radius`. As funções no início do arquivo definem valores compartilhados. |
| [src/config/rules.ts](src/config/rules.ts) | `economy` controla ouro, carga e coleta. `buildings` define vida, tamanho, custo, tempo das obras e a função treinada em cada prédio. `world` guarda as posições do mapa. `rules` reúne movimento, percepção e câmera. |
| [src/game/ai.ts](src/game/ai.ts) | Prioridades da IA, escolha de mina, construção, treinamento e ataques. O objeto `ai` em `rules.ts` define trabalhadores, frequência das decisões, posições das obras e composição da onda. O padrão é quatro soldados corpo a corpo e três atiradores. |
| [src/game/match.ts](src/game/match.ts) e [types.ts](src/game/types.ts) | Estado, comandos, entidades, ordens, recursos, remoção de mortos e fim da partida |
| [src/game/economy.ts](src/game/economy.ts) | Transporte, depósito, construção e produção |
| [src/game/movement.ts](src/game/movement.ts) e [combat.ts](src/game/combat.ts) | Rotas, separação de unidades, perseguição e dano |
| [src/view](src/view) | Cena do Phaser, mouse, teclado, câmera, sprites, efeitos e indicadores |
| [src/main.ts](src/main.ts) e [src/ui](src/ui) | Menu, pausa, resultado, painel de seleção, minimapa e estilos |
| [public/art](public/art) | Imagens originais, com ferramenta e prompts em [CREDITOS.md](public/art/CREDITOS.md) |
| [tests/simulation.ts](tests/simulation.ts) | Cenários de economia, rotas, combate, ondas, vitória, derrota e limpeza de alvos |

Tempos e intervalos estão em segundos, velocidades em unidades do mapa por segundo e distâncias em unidades do mapa. O alcance de ataque é medido entre as bordas das colisões. As facções compartilham os mesmos sistemas. Ao criar uma nova facção, adicione também retrato, símbolo e quadros de sprites correspondentes.

## Limites do protótipo

Há um mapa simétrico, três minas finitas de 10.000 de ouro e visão completa do terreno. A IA conhece a posição da sua base e usa uma composição fixa de tropas. A navegação contorna obstáculos circulares e aplica separação local. Grupos grandes ainda podem se comprimir junto a prédios. O ritmo foi pensado para testes rápidos e o balanceamento é inicial. Recarregar a página ou voltar ao menu descarta a partida.

## Sprites direcionais

Os humanos têm oito direções na [Era I](public/art/movimento/humanos-1.png), na [Era II](public/art/movimento/humanos-2.png) e na [Era III](public/art/movimento/humanos.png). O jogo espelha três vistas laterais e usa a pose frontal no retrato da unidade. Os ajustes de ângulo e de alinhamento ficam em [directionalSprites.ts](src/view/directionalSprites.ts).

![Arqueiro, espadachim e camponês em oito direções](docs/humanos-oito-direcoes.jpg)

Os orcs usam oito direções na [Era I](public/art/movimento/orcs-1.png), na [Era II](public/art/movimento/orcs-2.png) e na [Era III](public/art/movimento/orcs-oito.png). Ao parar, cada orc mantém a direção da última passada ou se volta para o alvo.

![Arqueiro, guerreiro e peão orcs em oito direções no mapa](docs/orcs-oito-direcoes.jpg)

Os [elfos](public/art/movimento/elfos.png) usam oito direções. As três linhas mostram a arqueira, o guardião e o servo. Ao chegar, cada unidade mantém a última direção ou se volta para o alvo da tarefa.

![Arqueira, guardião e servo em oito direções](docs/elfos-oito-direcoes.jpg)

O Phaser cria 24 quadros de caminhada por direção para as três facções. Em [actors.ts](src/view/actors.ts), `stride` controla a distância de um ciclo completo, sem alterar a velocidade das unidades.

[Veja as nove unidades respirando em uma demonstração ampliada](docs/respiracao.webm).

Em repouso, cada personagem respira em um ciclo de 3,1 a 4 segundos. Os ombros e o equipamento acompanham o tronco e os pés ficam fixos. O ritmo varia por unidade e acompanha o relógio da partida. Ao receber uma ordem, o personagem interrompe a respiração e passa à ação correspondente.

## Ações das unidades

[Ver as animações dos elfos no jogo, ampliadas e em câmera lenta](docs/elfos-animacao.webm)

A [arqueira](public/art/acao/elfos-arco.png), o [guardião](public/art/acao/elfos-espada.png) e o [servo](public/art/acao/elfos-picareta.png) têm cinco poses por ação em cada direção. A [folha de queda dos elfos](public/art/queda/elfos.png) contém quatro etapas por unidade.

Cada ação humana tem cinco poses em oito direções. A queda tem quatro etapas por unidade.

| Era | Mineração | Golpe | Disparo | Queda |
| --- | --- | --- | --- | --- |
| I | [Picareta](public/art/acao/humanos-1-picareta.png) | [Espada](public/art/acao/humanos-1-espada.png) | [Arco](public/art/acao/humanos-1-arco.png) | [Queda](public/art/queda/humanos-1.png) |
| II | [Picareta](public/art/acao/humanos-2-picareta.png) | [Espada](public/art/acao/humanos-2-espada.png) | [Arco](public/art/acao/humanos-2-arco.png) | [Queda](public/art/queda/humanos-2.png) |
| III | [Picareta](public/art/acao/humanos-picareta.png) | [Espada](public/art/acao/humanos-espada.png) | [Arco](public/art/acao/humanos-arco.png) | [Queda](public/art/queda/humanos.png) |

Cada ação dos orcs tem cinco poses em oito direções. A queda tem quatro etapas por unidade.

| Era | Mineração | Golpe | Disparo | Queda |
| --- | --- | --- | --- | --- |
| I | [Picareta](public/art/acao/orcs-1-picareta.png) | [Tacape](public/art/acao/orcs-1-tacape.png) | [Arco](public/art/acao/orcs-1-arco.png) | [Queda](public/art/queda/orcs-1.png) |
| II | [Picareta](public/art/acao/orcs-2-picareta.png) | [Tacape](public/art/acao/orcs-2-tacape.png) | [Arco](public/art/acao/orcs-2-arco.png) | [Queda](public/art/queda/orcs-2.png) |
| III | [Picareta](public/art/acao/orcs-oito-picareta.png) | [Tacape](public/art/acao/orcs-oito-tacape.png) | [Arco](public/art/acao/orcs-oito-arco.png) | [Queda](public/art/queda/orcs-oito.png) |

Nas três facções, o quarto quadro coincide com o golpe, a soltura da flecha ou a faísca e o som da picareta. Se o primeiro ataque for imediato, a animação começa no impacto.

Cada ataque usa a direção do alvo no instante do golpe ou do disparo. O operário dá três picaretadas por carga, com duração proporcional a `economy.gatherTime`. O deslocamento interrompe a mineração.

## Danos e quedas

[Ver uma batalha de demonstração](docs/queda.webm)

Com 50% de vida ou menos, construções concluídas mostram [paredes quebradas e telhados danificados](public/art/danos.png), com fumaça e brasas. O retrato da construção acompanha a mudança. As casas ainda abrigam moradores e os prédios de treinamento continuam funcionando até a destruição.

Cada unidade tem [quatro poses de queda](public/art/queda). Ao morrer, libera a vaga imediatamente e deixa de ser alvo ou obstáculo. A queda leva 0,45 segundo. O corpo fica no chão por 5 segundos e desaparece aos poucos no segundo seguinte. A pausa no modo solo congela esses tempos, configuráveis em `fall` em [src/config/rules.ts](src/config/rules.ts).
