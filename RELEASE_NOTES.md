# Decky-Sage 0.4.38

- Qualidade visual: média na meta com 1% low a partir de 70% do alvo conclui como tolerância (ex.: 60 FPS com 1% low 42 em meta de 60). Equilibrado, Desempenho e bateria mantêm o critério atual.
- A sessão lista os ajustes já aplicados como valores atuais, acima da foto guardada, que ainda mostra os valores antigos. A IA não deve repetir ajuste já feito; só degrau novo, com ganho relevante.
- Conferência antes de mostrar: bloco repetido do ajuste já aplicado é cortado. Se a resposta só trouxer repetição, a sessão conclui sem ajuste novo, sem salvar rodada repetida.
- Quando a média já está na meta e o 1% low está abaixo da tolerância, a conta pronta para a IA aponta estabilidade/queda como problema, não a média.
