# Decky-Sage

[Português](README.md) · [English](README.en.md) · [Español](README.es.md)

Assistente de IA para jogos no SteamOS, feito para o Decky Loader. Funciona com Gemini, OpenRouter, Groq e OrcaRouter, com troca automática entre eles.

> O Decky-Sage era o Decky-Gemi. Na primeira execução ele copia chave, configurações e histórico da pasta antiga.

## Capturas de tela

As fotos foram tiradas na fase Decky-Gemi, antes da troca de nome.

| | |
|---|---|
| ![Chat com print e resposta](docs/screenshots/screenshot-01-chat-print.jpg) | ![Atalhos de jogo](docs/screenshots/screenshot-02-shortcuts.jpg) |
| Pergunta com print anexado e resposta no chat | Atalhos de jogo recolhíveis e botão Sem spoilers |
| ![Questionário de configurações](docs/screenshots/screenshot-03-questionnaire.jpg) | ![Análise de desempenho](docs/screenshots/screenshot-04-performance.jpg) |
| Questionário de melhores configurações | Análise de desempenho com selo do jogo e cabeçalho fixo |

## Recursos

- Chat no menu rápido e em tela cheia, com o jogo aberto em destaque no topo.
- **Um chat por jogo**: ao abrir um jogo, o chat dele abre sozinho; ao voltar, a conversa continua de onde parou, até você tocar em Limpar. Sem jogo aberto, vale o chat geral. A IA recebe só um resumo curto das últimas mensagens, para gastar menos cota.
- Perguntas por texto, por **áudio** (gravação via PipeWire/PulseAudio; sem Gemini, o Whisper da Groq transcreve) e com **print** da tela anexado, que é apagado do aparelho depois do envio.
- **Conversas:** cada jogo tem seu chat. O botão 💬 abre o chat geral, o do jogo aberto ou o de qualquer jogo anterior, mesmo sem jogo aberto. A IA sabe de qual jogo é a conversa. Em chat de outro jogo, os atalhos e o print da tela ficam desativados (são do jogo aberto).
- Atalhos de jogo, que tiram o print sozinhos: O que é isso na tela, e o que ela faz?, Como isto funciona?, Para onde vou agora?, Como vencer isto?, Qual o próximo objetivo?
- Toda pergunta informa o aparelho real à IA (nome, SteamOS, tela e RAM), então as respostas servem para o seu modelo, não só para o Steam Deck.
- **Melhores configurações**: questionário por jogo (resolução, FPS alvo de 30 a 120, framegen, FSR 4 mod, prioridade) com TDP sugerido na resposta.
- **Analisar desempenho**: mede CPU, GPU, temperaturas, fan, consumo e bateria pelo tempo que você escolher (de 20 s a 10 min), com tendência ao longo da medição, junto com o **FPS e o 1% low do MangoHud**. Você informa a meta de FPS, o upscale (nenhum, FSR ou FSR 4 mod) e o framegen; a IA compara com o medido, aponta o gargalo, avalia o upscale e o framegen e sugere o melhor Proton.
- A análise calcula achados objetivos (temperatura de 90 °C ou mais, FPS abaixo da meta, engasgos, GPU saturada, CPU limitando, limite de energia, RAM cheia) e a IA sugere ajustes por efeito esperado. Consulta o resumo do **ProtonDB** do jogo (nível, nota e relatos) e tem um botão para abrir a página.
- Estilo de resposta (Curta, Normal ou Detalhada) e modo Sem spoilers.
- **Troca automática de modelo e de IA** quando a cota acaba, com aviso no chat e opção de escolher outro modelo.
- Botões Parar, Copiar e notificação quando a resposta chega com o menu fechado.
- **Mensagens automáticas editáveis** (aba Geral das Configurações): até 20, com restauração das padrão e print opcional nas criadas por você. Melhores configurações e Analisar desempenho são fixas.
- Idiomas: português, inglês e espanhol (automático pelo Steam ou escolhido em Configurações).

## Instalação

1. Baixe o ZIP da última release.
2. No Decky, use **Instalar plugin de ZIP** e escolha o arquivo.

## Chave da API

Obtenha uma chave grátis em https://aistudio.google.com/apikey e cole em **Configurações → Chave da API**. Também dá para importar um `.ini` em Downloads:

```
GEMINI_API_KEY=sua_chave
GEMINI_MODEL=gemini-3.8-flash
```

No plano grátis o Google pode usar o conteúdo das perguntas para melhorar os produtos, e há limite diário por modelo. A busca Google do Gemini fica desligada por padrão.

## IAs extras e fallback

No **+** das Configurações, adicione OpenRouter, Groq e OrcaRouter (chave digitada ou `.ini` com `OPENROUTER_API_KEY` / `GROQ_API_KEY` / `ORCAROUTER_API_KEY`). Sem cota, erro ou demora, o plugin passa para a próxima, na ordem definida em **Ordem de fallback**. A Busca Google só existe no Gemini. Nos planos grátis, perguntas e prints podem ser registrados ou usados pelos modelos.

### Modelos e modalidades

| IA | Modelo | Áudio | Print | Texto | Observação |
|---|---|:-:|:-:|:-:|---|
| Gemini | gemini-3.8-flash (padrão), 3.7-flash, 3.6-flash, 3.5-flash | ✅ | ✅ | ✅ | ⭐ melhores para jogos |
| Gemini | gemini-3.5-flash-lite, 3.1-flash-lite | ✅ | ✅ | ✅ | ⚡ leves |
| Gemini | gemini-2.5-flash, 2.5-flash-lite | ✅ | ✅ | ✅ | 🕘 antigos |
| OpenRouter | nvidia/nemotron-3.5-super-vl:free (padrão) | ❌ | ✅ | ✅ | grátis |
| OpenRouter | google/gemma-4-31b-it:free, gemma-4-26b-a4b-it:free | ❌ | ✅ | ✅ | grátis |
| OpenRouter | particle-ai/particle-1:free | ❌ | ✅ | ✅ | grátis |
| OpenRouter | nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free | ❌ | ✅ | ✅ | grátis, reserva multimodal leve |
| OpenRouter | nvidia/nemotron-3-ultra-550b-a55b:free | ❌ | ❌ | ✅ | 📝 grátis, raciocínio em várias etapas (builds, logs, transcrições) |
| OpenRouter | z-ai/glm-5.3:free | ❌ | ❌ | ✅ | 📝 grátis, texto com contexto acima de 1M |
| OpenRouter | DeepSeek e Kimi `:free` listados pela API (ex.: variantes grátis só de texto ou com visão) | ❌ | conforme a API | ✅ | grátis; entram sozinhos se o OpenRouter listar uma variante `:free` |
| OrcaRouter | deepseek/deepseek-v4.1-flash-1214-free, deepseek-v4.1-flash-free | ❌ | ✅ | ✅ | grátis, DeepSeek V4.1 Flash com visão nativa; cota pequena |
| OrcaRouter | z-ai/glm-5.3-flash-free | ❌ | ❌ | ✅ | 📝 grátis, só texto |
| OpenRouter | openrouter/free | ❌ | ✅ | ✅ | 🎲 roteador aleatório de modelos grátis, sempre por último |
| Groq | openai/gpt-oss-120b (padrão), gpt-oss-20b, qwen/qwen3.8-27b | ❌ | ❌ | ✅ | chat só texto |
| Groq | whisper-large-v3-turbo | STT | ❌ | ❌ | grátis, transcreve áudio em texto; não aparece no seletor de modelos |

- **Só grátis:** o OpenRouter usa apenas modelos `:free`. **Kimi K3 e DeepSeek V4.1 Flash não têm variante grátis no OpenRouter** (são cobrados por token), por isso não estão na lista. Se o OpenRouter passar a listar uma variante `:free` de DeepSeek ou Kimi, ela entra sozinha na lista e no fallback. Enquanto isso, o `openrouter/free` pode sortear um deles.
- Além da lista fixa, o OpenRouter acrescenta modelos `:free` com visão listados pela API (cache de 6 h).

### Ordem do fallback (do melhor para o pior)

É a ordem padrão; a ordem das IAs muda em **Ordem de fallback** nas Configurações. Cada IA tenta seus modelos nesta sequência e só então passa para a próxima.

**Pergunta com print (visão)**
1. Gemini: 3.8-flash → 3.7-flash → 3.6-flash → 3.5-flash → 3.5-flash-lite → 3.1-flash-lite → 2.5-flash → 2.5-flash-lite
2. OpenRouter: nemotron-3.5-super-vl → gemma-4-31b → gemma-4-26b → particle-1 → nemotron-3-nano-omni-30b-a3b-reasoning → outros `:free` com visão da API → openrouter/free
3. OrcaRouter: deepseek-v4.1-flash-1214-free → deepseek-v4.1-flash-free

**Pergunta só de texto**
1. Gemini (mesma ordem acima)
2. OpenRouter: nemotron-3.5-super-vl → glm-5.3 → nemotron-3-ultra-550b-a55b → DeepSeek/Kimi `:free` da API (se houver) → gemma-4-31b → gemma-4-26b → openrouter/free
3. Groq: gpt-oss-120b → gpt-oss-20b → qwen3.8-27b
4. OrcaRouter: deepseek-v4.1-flash-1214-free → deepseek-v4.1-flash-free → glm-5.3-flash-free

**Áudio**
1. Gemini (de 3.8-flash até 2.5-flash-lite), com o áudio bruto.
2. Sem Gemini ou sem cota: Whisper (Groq) transcreve e a pergunta segue pela lista de texto.

O OrcaRouter fica por último de propósito: no plano grátis de quem nunca pagou, a cota diária é pequena, há um limite de tamanho por pedido (prints e histórico longo podem ser recusados, e o plugin pula para a próxima IA) e a conta precisa ter um GitHub antigo vinculado. O Kimi K3 não entrou: não achei rota grátis estável para ele (OpenRouter cobra; os gateways que o oferecem de graça são promoções ou testes de uso único).

### Roteamento por modalidade

| Pergunta | Quem responde |
|---|---|
| **Áudio** | Só o **Gemini** recebe o áudio bruto (de gemini-3.8-flash até gemini-2.5-flash-lite). |
| **Áudio sem Gemini** (sem chave ou sem cota) | O **Whisper** (`whisper-large-v3-turbo`, Groq) transcreve, e o texto segue para os modelos de texto/visão (Groq, OpenRouter). Precisa da chave da Groq ativa. |
| **Print** | Só modelos com visão: Gemini, nemotron-3.5-super-vl, gemma, particle-1, nemotron-3-nano-omni-30b-a3b-reasoning e outros `:free` com visão da API. Os modelos só de texto são pulados. |
| **Texto** | Todos: Gemini, OpenRouter (inclusive glm-5.3, nemotron-3-ultra-550b-a55b e DeepSeek/Kimi grátis, se listados) e Groq. |

Regra fixa: **áudio bruto nunca é enviado a modelo sem suporte nativo a áudio** (OpenRouter, incluindo DeepSeek e Kimi, e os modelos de texto da Groq). Eles só recebem a transcrição em texto, e uma proteção em `openai_compat.py` descarta qualquer áudio que chegasse a essas IAs. Com a troca automática desligada e sem Gemini selecionado, o áudio também passa pelo Whisper.

A API da OpenAI não tem plano grátis, por isso não é usada.

## MangoHud na análise de desempenho

O FPS real vem do log do MangoHud, então ele é obrigatório para analisar. Se não estiver ativo no jogo aberto, o plugin avisa antes de iniciar e oferece **Configurar e reiniciar jogo**:

- O jogo precisa fechar e abrir de novo. O plugin pergunta se você já salvou antes de reiniciar.
- O MangoHud é encaixado nas opções de inicialização que o jogo já tem, sem apagar nada. Quem preferir pode usar o botão **Copiar** e colar o comando à mão.
- Depois de cada análise o log é esvaziado, então dá para mudar a configuração e analisar de novo sem reiniciar.
- Ao fechar ou reiniciar o jogo, as opções originais voltam e o log é apagado.

## Roadmap

**Entregue**
- [x] Chat no menu rápido e em tela cheia; áudio; print; histórico
- [x] Atalhos de jogo, questionário de configurações e análise de desempenho
- [x] Troca automática de modelo e estilo de resposta
- [x] Português, inglês e espanhol
- [x] Renomeado para Decky-Sage, com migração dos dados
- [x] Estrutura de vários provedores, mantendo o Gemini como padrão
- [x] OpenRouter e Groq com fallback automático
- [x] Troca automática entre provedores quando a cota acabar
- [x] Um chat por jogo
- [x] Configurações salvas por jogo
- [x] FPS e 1% low pelo log do MangoHud na análise de desempenho
- [x] Achados objetivos, ajustes sugeridos e resumo do ProtonDB
- [x] Transcrição de áudio (Whisper na Groq) para as IAs sem entrada de áudio
- [x] nemotron e glm grátis no OpenRouter, DeepSeek/Kimi grátis quando listados, com roteamento por modalidade
- [x] OrcaRouter com DeepSeek V4.1 Flash grátis (texto e print)
- [x] Seletor de conversas: continuar o chat de outros jogos ou o geral

**Próximos passos**
- [ ] Publicação na loja do Decky

**Ideias**
- [ ] Exportar o histórico de conversas

## Créditos

by Havok027
