# Decky-Sage 0.4.41

- Timer da medição corrigido: o pedido de composição fica montado a medição inteira, sem remontar. Antes ele era renovado a cada poucos segundos e cada renovação derrubava a camada, então o timer só aparecia quando a Steam redesenhava (teclado, QAM, troca de cena).
- Com o QAM aberto o timer fica invisível, mas a composição continua montada: ao fechar, ele volta na hora, sem depender de redesenho da Steam.
- Ao terminar, "Medido ✓" continua por alguns segundos e some sozinho.
