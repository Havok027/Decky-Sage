# Decky-Sage 0.4.30

- **Cronômetro do MangoHud:** a pasta do timer é criada antes de escrever e erro de escrita não é mais silencioso; caminho inseguro cai para só o marcador "Sage".
- **Telemetria mais completa:** janela inicial de loading/shader descartada, variância de frametime, picos de stutter, VRAM usada/total e gargalo dominante único (CPU, GPU, VRAM, thermal ou power) no resumo enviado à IA.
- **Frame generation:** estimativa de FPS base vs. total a partir do padrão de frametimes, rotulada como estimativa.
- **Cancelamento limpo:** sair do jogo, abortar ou descarregar o plugin cancela timers/capturas sem envio duplicado e sem apagar o cronômetro de uma medição nova.
- **Resposta compacta:** mudanças pedidas no formato `parâmetro | antes | depois | motivo`, com metadados curtos nas até 4 capturas.
- **Botão Otimizar:** desvio recalculado sem acumular e trava contra toque duplo ao preparar.
