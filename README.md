# Revezza

Planejador de escalas para restaurantes. Monte a semana, veja a cobertura por função, registre faltas, encontre substitutos e compartilhe o texto da escala com a equipe.

## Como usar

Baixe o `index.html` e abra no navegador. A versão atual funciona localmente e inclui uma demonstração. Os dados ficam no navegador. Use **Dados e backup** para exportar ou restaurar um backup.

- **Escala e Planejador** mostram a semana e permitem revisar sugestões antes de aplicá-las.
- **Hoje** mostra os turnos do dia e ajuda a encontrar substitutos.
- **Publicação e histórico** guarda versões localmente e gera um texto para copiar no WhatsApp.
- **Custos e vendas** estima mão de obra e compara a escala com o histórico de vendas importado por CSV.

## Desenvolvimento

Execute `python build.py` para gerar o HTML autocontido a partir de `base.html` e dos arquivos de código e estilos.

Para rodar os testes de navegador, instale Playwright com `python -m pip install playwright` e `python -m playwright install chromium`. Depois execute `python tests/test_core.py` e `python tests/test_operations.py`.
