# Decky-Sage 0.4.46

- Detalhe extra opcional nas duas janelas (Melhores configurações e Analisar desempenho): campo de texto aberto e botão de áudio que grava, transcreve e preenche o campo para conferir antes de enviar. Vazio, o fluxo é o normal. O detalhe vale só naquele envio: pedir para manter uma opção (ex.: sombra no alto) faz a IA compensar nas outras e avisar o custo em FPS se a meta não fechar; pedir uma troca (ex.: TSR em vez de FSR) faz a IA avaliar peso e qualidade.
- Print e log valem só na sessão atual do jogo: fechar e reabrir pede print e medição novos, garantindo opções recentes. O histórico de rodadas, os ajustes já testados e o estado concluído ficam salvos.
- Erro da IA depois da medição não pede dado de novo: cota troca modelo/provedor no fallback e reenvia print e log salvos; erro inesperado espera um pouco e tenta de novo com os mesmos dados. Se tudo falhar, aparece o botão Tentar de novo, ainda com print e log salvos.
