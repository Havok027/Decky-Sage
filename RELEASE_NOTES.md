# Decky-Sage 0.4.32

- Critério de parada: o plugin decide o final. Meta atingida ou perto dela (tolerância) conclui a sessão sem chamar a IA, mostrando o antes/depois.
- Mudança obrigatória só com ganho real ou para corrigir gargalo/temperatura; melhoria opcional vem separada.
- Trava anti-volta entre rodadas e fases, e limite de 3 verificações para atingir a meta.
- Botão Melhorar gráfico quando sobra folga: até 3 passos usando a folga como orçamento; se cair abaixo da tolerância, volta só a última mudança e conclui.
