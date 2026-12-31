# Decky-Sage 0.4.43

- Janela Melhores configurações compacta: rótulo e opções na mesma linha, botões menores e as 6 perguntas (resolução, FPS alvo, framegen, FSR 4 mod, prioridade e tempo) cabem sem rolar.
- Prioridade em 4 botões numa linha só.
- Campo "FPS total que você vê" removido das janelas de configurações e de gargalo: a medição automática pelo gamescope já dá o FPS final. Se ela não der FPS, o aviso pede para tentar de novo com o jogo aberto.
- Uma linha de estado só, juntando medição salva e print, com o botão Enviar visível no fim.
- Respostas continuam lembradas por jogo.
- 1% low calculado por trechos de meio segundo, não pelo quadro isolado: com framegen externo o ritmo do quadro base não vira mais falso low (média 60 com low 34 rodando bem passa a concluir). Queda real em trecho continua aparecendo.
- Abaixo da tolerância, "Nada a mudar" não conclui: o plugin pede ajuste de novo uma vez e, se a IA não propuser nada, avisa em vez de fingir conclusão.
- "Se sobrar FPS" só aparece com folga real na média e no 1% low.
