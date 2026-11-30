# Nika Lab 3D

- [Catálogo público](catalogo/index.html) · página de produtos, imagens publicadas, originais e arquivo ZIP.
- [Sistema interno](sistema/) · produtos, estoque, calculadora, orçamentos, pedidos, gastos e DRE.
- [Calculadora avulsa](Calculadora/index.html) · precificação por lote para uso separado.
- [Calculadora da gestão](sistema/calculadora.html) · cópia integrada que transfere o cálculo para o orçamento.

A gestão e as duas calculadoras usam a paleta e a logo da Nika Lab 3D. A pasta `Calculadora/` contém os arquivos de marca necessários para abrir a calculadora avulsa separadamente. Os originais ficam em `Dados Nika Lab/`. Ao alterar os cálculos, confira as duas versões para manter os resultados alinhados.

Se o catálogo estiver publicado a partir da raiz do repositório, a nova rota é `/catalogo/`. Em serviços com configuração de diretório de publicação, use `catalogo` para servir a página na raiz do site.

## Adicionar produtos ao catálogo público

O catálogo público é uma vitrine de fotos e descrições para clientes. A aba **Produtos** da gestão cuida dos códigos internos, estoque e custos. O cadastro da vitrine é feito separadamente.

O cadastro de novos itens da vitrine fica em `catalogo/produtos-adicionados.js`. Cada item contém `cat` (categoria), `sub` (subcategoria), `name` (nome), `desc` (descrição) e `images` (lista de caminhos relativos, como `assets/chaveiro.webp`). Coloque as fotos em `catalogo/assets/` e abra `catalogo/index.html` para conferir o resultado.

Para disponibilizar o produto aos clientes, publique novamente a pasta `catalogo/` na hospedagem da vitrine. O cadastro de um SKU na aba **Produtos** fica restrito à gestão.

## Calculadora avulsa

Abra `Calculadora/index.html` diretamente no navegador. Mantenha a pasta completa ao copiar ou hospedar a calculadora para que a logo, a paleta e o favicon do sol carreguem no mesmo endereço. A calculadora estima custos de impressão por lote, sugere preços de consumidor e lojista e permite reunir orçamentos da sessão para exportar em Excel. A exportação carrega a biblioteca pela internet.

## Sistema interno · V1

A gestão da Nika Lab 3D está disponível em [sistema-nika-lab.web.app](https://sistema-nika-lab.web.app). A V1 usa Firebase Hosting para servir a interface, Firebase Authentication para o login individual e Firestore para armazenar os registros. É possível instalar a interface como app no celular ou no computador. As operações de gestão exigem conexão à internet.

### Fluxo de trabalho

1. Em **Produtos**, cadastre os itens, seus preços e custos unitários. Deixe o SKU em branco para receber o próximo número livre, de `1` a `99999`. Para gerar um SKU em um produto antigo sem código, edite e salve. Se informar o próprio código, use até cinco dígitos. Em **Estoque**, cadastre os insumos e registre as entradas. Use gramas para filamento e unidades para produtos e embalagens.
2. Em **Calculadora**, informe custos, quantidade e preço ou margem desejada. Ao selecionar um produto cadastrado, use o custo preenchido ou substitua-o pelos custos detalhados da produção. Em **Calculadora avançada**, o botão **Usar no orçamento do sistema** transfere quantidade, peso por peça, custo unitário e preço de consumidor. O custo transferido já inclui os acessórios da calculadora avançada, então confira os valores antes de lançar embalagens separadamente.
3. Em **Orçamentos**, use **PDF** e selecione **Salvar como PDF** no diálogo de impressão. O documento para o cliente inclui descrição, quantidade, preço e condições comerciais. Use **Criar pedido** quando o orçamento for aceito.
4. Em **Pedidos**, use **Concluir** para registrar a venda e baixar os itens vinculados. A versão online salva o pedido e as movimentações na mesma transação.
5. Em **Gastos**, lance despesas operacionais, compras de insumos e equipamentos. Registre as quantidades adquiridas em **Estoque**. Em **DRE**, selecione o período para consultar receita, unidades vendidas, custos, lucros e margens.

A DRE gerencial reconhece receita e custos na data de conclusão do pedido. O lucro bruto desconta os custos de produção e embalagem. O lucro líquido desconta também as despesas operacionais. Compras de insumos e equipamentos aparecem separadamente. Para equipamento, a V1 registra o desembolso sem calcular depreciação.

Use **Excluir** nas tabelas de produtos, insumos, movimentações, orçamentos, pedidos e gastos. Excluir um pedido concluído retira a venda da DRE e devolve ao estoque os itens baixados por ele. Produtos e insumos vinculados a pedidos ou movimentações exigem remover os vínculos primeiro. Em movimentações manuais, a exclusão deve preservar um saldo igual ou superior a zero.

### Acesso, instalação e publicação

Na raiz `Nika-Lab-3D/`, o arquivo `.firebaserc` seleciona o projeto `sistema-nika-lab`. O `firebase.json` configura o deploy, e `firestore.rules` e `firestore.indexes.json` definem as regras e os índices do banco. O script `scripts/preparar-firebase.mjs` copia a interface e a calculadora de `sistema/` para o pacote gerado em `.firebase-public/`. O catálogo público tem publicação própria.

Para autorizar alguém, crie a conta com e-mail e senha em **Authentication → Usuários** e copie o UID. Em **Firestore → Dados**, adicione um documento na coleção `membros` usando o próprio UID no campo **ID do documento**. O campo `nome`, do tipo texto, pode identificar a pessoa no console. A V1 dá o mesmo acesso aos dados de gestão para todos os membros autorizados. Para revogar o acesso ao banco, remova o documento. [Console do projeto](https://console.firebase.google.com/project/sistema-nika-lab/overview)

Para instalar, abra o sistema em um navegador compatível e escolha **Instalar app** ou **Adicionar à tela de início**. Para publicar uma atualização, use Node.js 24 e execute na raiz do repositório.

```powershell
npx.cmd --yes firebase-tools login
npx.cmd --yes firebase-tools deploy --only hosting
```

Quando houver alteração em `firestore.rules`, publique as regras com `npx.cmd --yes firebase-tools deploy --only firestore:rules`. Após publicar, confira o login de uma conta autorizada e o fluxo de orçamento até a baixa de estoque em um ambiente de teste.

### Backup e relatórios

- **Baixar backup JSON**, na aba **Dados**, exporta produtos, materiais, movimentações, orçamentos, pedidos e gastos. Guarde a cópia em um local privado fora do Firebase.
- **Importar backup para o banco vazio** restaura um JSON da gestão em uma única transação, com limite de 450 registros pela interface.
- **Exportar Excel** gera a DRE do período selecionado e os registros operacionais em abas separadas. Para restaurar dados, use o backup JSON.
