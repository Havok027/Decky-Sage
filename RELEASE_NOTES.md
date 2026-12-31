# Decky-Sage 0.4.42

- Timer da medição visível por cima do jogo: o pedido de composição agora tem um segundo caminho, direto na janela principal da Steam, quando o hook interno não está alcançável pela busca em módulos. Antes o timer só aparecia quando a Steam redesenhava a tela (teclado, QAM, troca de cena).
- A busca pelo caminho de composição acontece a cada medição, sem desistir no carregamento do plugin.
- Com o QAM aberto o timer continua invisível sem derrubar a composição; ao terminar, "Medido ✓" fica alguns segundos e some sozinho.
