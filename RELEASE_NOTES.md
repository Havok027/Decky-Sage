# Decky-Sage 0.4.44

- Correção do reenvio quando a IA responde "Nada a mudar" abaixo da tolerância: a ordem de correção agora vai no começo do pedido, citando a resposta anterior. Antes ela ia no fim e caía fora do corte de tamanho, e a IA respondia genérico só pelas fotos, sem o log da medição nem o formato.
- Log da medição antes do histórico da sessão nos pedidos de configurações e de gargalo: o crítico vem primeiro.
- Corte de tamanho do pedido guarda começo e fim (regras, log e formato da resposta) e só remove o meio. Mesmo limite de antes, sem gastar mais tokens.
