# Decky-Sage 0.4.36

- Com MAKO/Lossless Scaling, o Avaliar liga o MangoHud depois do mako-run (env colado no jogo), sem depender da configuração do MAKO e sem quebrar a abertura. Sem MAKO, continua o wrapper de sempre.
- O botão Avaliar relê o comando real do jogo ao abrir a página e ao voltar a ela: ON/OFF nunca mostra estado velho. Ligar e desligar partem do comando atual, preservando edições manuais nas opções de inicialização.
- O formulário pergunta a fonte da geração de quadros: Não, Nativo do jogo ou Externo (Lossless/MAKO). Com FG externo, o plugin nunca sugere ligar o FG nativo, trata o log como FPS base e usa o campo opcional "FPS total que você vê" para julgar a meta pelo FPS final.
- A IA recebe a conta pronta (base, total e meta) e não pode prometer a meta se a conta não fecha.
- "Se sobrar FPS" e "Se faltar FPS" continuam como dica opcional, no máximo uma de cada, seguindo a prioridade escolhida e sem exagero. Ajuste obrigatório só dentro do bloco Ajustar/De → Para/Por quê.
