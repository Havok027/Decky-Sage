# Decky-Sage 0.4.47

- Melhores configurações e Analisar desempenho viraram uma opção só, **Otimizar jogo**: mesma janela, mesma medição. O sintoma (travando, FPS baixo, esquentando, bateria) é um campo opcional — com sintoma, a resposta aponta o gargalo; sem, monta as configurações para a meta.
- Timer da medição também no chat, como mensagem do sistema contando o tempo, com botão para cancelar. Ao terminar, a mesma mensagem vira o resultado: FPS, 1% low, GPU, temperatura e gargalo, antes de a IA responder.
- Correção da trava do overlay ao medir: o timer não varre mais os módulos da Steam a cada tentativa (isso congelava a interface). Se a camada do timer falhar, a medição segue sem ele, com os avisos de início e fim.
