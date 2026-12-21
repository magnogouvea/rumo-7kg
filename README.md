# Rumo aos -7 kg

App pessoal de treino, cardápio e peso, feito para o iPhone.

- **Front:** HTML/CSS/JS estático no GitHub Pages, instalável como app (PWA).
- **Back-end:** Google Apps Script (`apps-script/Code.gs`) como API JSON.
- **Banco de dados:** a planilha Google "Acompanhamento - 7kg" (abas `App_Treinos`, `App_Cardapio`, `App_Log` e `Acompanhamento`).

## Como funciona a segurança

A API do Apps Script fica com acesso "Qualquer pessoa", mas só responde se receber a **chave** certa.
A chave fica nas *Propriedades do script* do Apps Script e no `localStorage` do celular. **Ela nunca entra neste repositório.**

## Configurar a API (uma vez)

1. Abra o projeto do app em [script.google.com](https://script.google.com).
2. Substitua o conteúdo do `Código.gs` pelo de `apps-script/Code.gs`. O arquivo `index.html` do projeto pode ser apagado.
3. Em **Configurações do projeto → Propriedades do script**, adicione a propriedade `TOKEN` com uma chave longa e aleatória.
4. Opcional: rode a função `testar` no editor para conferir a leitura da planilha.
5. **Implantar → Gerenciar implantações → ✏️ → Nova versão**, com:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
6. Copie o link do App da Web (termina em `/exec`).

## Configurar o app (no iPhone)

1. Abra `https://magnogouvea.github.io/rumo-7kg/` no Safari.
2. Na aba **Ajustes**, cole o link da API e a chave, e toque em **Salvar e testar**.
3. **Compartilhar → Adicionar à Tela de Início**.

## Mudar treinos e cardápio

Edite as abas `App_Treinos` e `App_Cardapio` da planilha. Não precisa mexer no código.

## Mais de uma pessoa

O mesmo site serve várias pessoas: cada uma tem a sua planilha e a sua API.

1. Copie a planilha e troque os dados das abas `App_Treinos`, `App_Cardapio` e `Acompanhamento`.
2. Na aba `App_Config` (Chave | Valor) ponha `Titulo`, `MetaCardapio` e `DicaTreino`.
3. Crie um projeto novo no Apps Script com o `apps-script/Code.gs` e, em Propriedades do script,
   crie `TOKEN` (a chave dela) e `PLANILHA_ID` (o ID da planilha dela). Implante como App da Web.
4. No celular dela, abra o site e cole o link `/exec` e a chave em Ajustes.
