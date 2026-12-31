# Decky-Sage 0.4.37

- Via MAKO, o MangoHud fica depois da geração de quadros e o log conta os quadros finais exibidos, os mesmos da Steam. A medição preparada pelo MAKO passa a ser marcada e a meta, a tolerância e a folga são julgadas direto pelo log, sem dobrar e sem pedir o campo "FPS total que você vê" (ele só aparece fora do modo MAKO).
- A IA recebe a conta certa nesse modo: log já é o FPS final com FG externo, base real desconhecida, sem julgar base mínima pelo log e sem sugerir ligar o FG nativo.
- Fora do MAKO, nada muda: com FG externo o log continua sendo a base e o total informado continua valendo para julgar a meta. Medição antiga, sem a marca do MAKO, não vira final retroativamente.
