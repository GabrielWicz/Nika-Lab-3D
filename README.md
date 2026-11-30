# Nika Lab 3D

- [Catálogo público](catalogo/index.html) · página de produtos, imagens publicadas, originais e arquivo ZIP.
- [Sistema interno](sistema/) · produtos, estoque, calculadora, orçamentos, pedidos, gastos e DRE.
- [Calculadora avulsa](Calculadora/index.html) · precificação por lote para uso separado.
- [Calculadora da gestão](sistema/calculadora.html) · cópia integrada que transfere o cálculo para o orçamento.

A gestão e as duas calculadoras usam a paleta em `sistema/identidade.css` e a logo em `sistema/nika-lab-logo.png`. Os arquivos de referência ficam em `Dados Nika Lab/`. Ao alterar os cálculos, confira as duas versões para manter os resultados alinhados.

Se o catálogo estiver publicado a partir da raiz do repositório, a nova rota é `/catalogo/`. Em serviços com configuração de diretório de publicação, use `catalogo` para servir a página na raiz do site.

## Adicionar produtos ao catálogo público

Na execução local do sistema, entre com sua senha e abra **Catálogo público**. Preencha nome, categoria, subcategoria e descrição. Você pode anexar até cinco fotos em PNG, JPEG ou WebP de até 5 MB cada. Clique em **Salvar** e abra `catalogo/index.html` para conferir o produto.

O cadastro atualiza `catalogo/produtos-adicionados.js` e salva as fotos em `catalogo/assets/`. Se o catálogo estiver hospedado, publique novamente a pasta `catalogo/` com esses arquivos para disponibilizar o produto online.

## Sistema interno · V1

A gestão da Nika Lab 3D está disponível em [sistema-nika-lab.web.app](https://sistema-nika-lab.web.app). A V1 usa Firebase Hosting para servir a interface, Firebase Authentication para o login individual e Firestore para armazenar os registros. É possível instalar a interface como app no celular ou no computador. As operações de gestão exigem conexão à internet.

### Fluxo de trabalho

1. Em **Produtos**, cadastre os itens, seus preços e custos unitários. Em **Estoque**, cadastre os insumos e registre as entradas. Use gramas para filamento e unidades para produtos e embalagens.
2. Em **Calculadora**, informe custos, quantidade e preço ou margem desejada. Ao selecionar um produto cadastrado, use o custo preenchido ou substitua-o pelos custos detalhados da produção. Em **Calculadora avançada**, o botão **Usar no orçamento do sistema** transfere quantidade, peso por peça, custo unitário e preço de consumidor. O custo transferido já inclui os acessórios da calculadora avançada, então confira os valores antes de lançar embalagens separadamente.
3. Em **Orçamentos**, use **PDF** e selecione **Salvar como PDF** no diálogo de impressão. O documento para o cliente inclui descrição, quantidade, preço e condições comerciais. Use **Criar pedido** quando o orçamento for aceito.
4. Em **Pedidos**, use **Concluir** para registrar a venda e baixar os itens vinculados. A versão online salva o pedido e as movimentações na mesma transação.
5. Em **Gastos**, lance despesas operacionais, compras de insumos e equipamentos. Registre as quantidades adquiridas em **Estoque**. Em **DRE**, selecione o período para consultar receita, unidades vendidas, custos, lucros e margens.

A DRE gerencial reconhece receita e custos na data de conclusão do pedido. O lucro bruto desconta os custos de produção e embalagem. O lucro líquido desconta também as despesas operacionais. Compras de insumos e equipamentos aparecem separadamente. Para equipamento, a V1 registra o desembolso sem calcular depreciação.

### Acesso, instalação e publicação

O deploy da gestão usa o projeto `sistema-nika-lab`. O pacote preparado por `scripts/preparar-firebase.mjs` inclui a interface e a calculadora. O catálogo público tem publicação própria.

Para autorizar alguém, crie a conta em **Authentication → Usuários** e copie o UID. Em **Firestore → Dados**, adicione um documento na coleção `membros` usando o próprio UID no campo **ID do documento**. O campo `nome`, do tipo texto, pode identificar a pessoa no console. Para revogar o acesso ao banco, remova o documento. [Console do projeto](https://console.firebase.google.com/project/sistema-nika-lab/overview)

Para instalar, abra o sistema em um navegador compatível e escolha **Instalar app** ou **Adicionar à tela de início**. Para publicar uma atualização, use Node.js 24 e execute na raiz do repositório.

```powershell
npx.cmd --yes firebase-tools login
npx.cmd --yes firebase-tools deploy --project sistema-nika-lab --only firestore:rules,hosting
```

Após publicar, confira o login de uma conta autorizada e teste o fluxo de orçamento até a baixa de estoque com dados de teste.

### Migração, backup e relatórios

1. Se já tiver dados no SQLite, inicie a versão local como descrito abaixo e, na aba **Dados**, clique em **Baixar backup JSON**.
2. No sistema Firebase, faça login e importe o JSON em **Dados → Importar backup para o banco vazio**. O importador grava tudo em uma transação e aceita até 450 registros no total. Para bases maiores, faça a migração antes de usar a versão online com dados reais, usando lotes administrativos em um projeto vazio. O arquivo local continua disponível como cópia.
3. Use **Baixar backup JSON** periodicamente e guarde as cópias em um local privado fora do Firebase. Use **Exportar Excel** para baixar a DRE do período selecionado e os registros operacionais em abas separadas.

### Execução local com SQLite

Requer Node.js 24 ou mais recente. No PowerShell, na raiz do repositório:

```powershell
$credencial = Read-Host 'Senha do sistema (mínimo de 12 caracteres)' -AsSecureString
$env:NIKA_SENHA = [System.Net.NetworkCredential]::new('', $credencial).Password
node sistema/server.mjs
```

Abra [o sistema local](http://127.0.0.1:3000) e entre com a senha definida. O servidor local usa um acesso de administrador e grava em `sistema/dados/empresa.sqlite`, fora do Git. Esse banco é independente do Firestore. Para copiar o arquivo SQLite como backup, pare o servidor e guarde a cópia em um local privado.
