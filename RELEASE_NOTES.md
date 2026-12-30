# Decky-Sage 0.4.31

- **Foto das configurações guardada por jogo:** você captura uma vez; o plugin guarda, mostra a miniatura para checar (toque para ver grande) e reenvia a foto guardada sem recaptura, nas sessões de configuração e de gargalo.
- **Segunda vez sem repetir foto:** o plugin pergunta se você ajustou só o que foi pedido, captura um log novo e informa à IA só o que você alterou, com a comparação antes/depois (FPS, 1%/0.1% low, temperaturas e gargalo) calculada no plugin.
- **Gargalo com a mesma foto:** a foto guardada serve para a IA saber as opções a alterar e informar apenas o que mudar, no formato `parâmetro | antes | depois | motivo`; sem foto guardada, a análise pede a captura antes.
- **Histórico da sessão separado:** o que foi pedido e respondido em cada fluxo fica guardado por jogo, fora do histórico curto do chat, e só entra nos pedidos de otimização/gargalo.
- **Reiniciar captura:** apaga a sessão e as fotos guardadas do jogo e volta a exigir fotos novas; ajustar outras coisas ou mudar resolução, FPS alvo ou prioridade também exige fotos novas.
