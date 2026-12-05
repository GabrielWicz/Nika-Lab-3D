import { grupos, semChave } from './dados.mjs';
import { dre, hoje, itensPedido } from './modelo.mjs';

export function baixarBackup(dados) {
  const registros = Object.fromEntries(grupos.map(grupo => [grupo, dados[grupo].map(semChave)]));
  const blob = new Blob([JSON.stringify({ formato: 'nika-lab-3d/1', dados: registros }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'nika-backup-' + hoje() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const camposEmCentavos = new Set(['custo', 'preco', 'valor', 'total', 'sugerido', 'custoProduto', 'custoEmbalagem']);
let sheetJs;
export function carregarPlanilha() {
  sheetJs ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.onload = () => resolve(window.XLSX);
    script.onerror = () => reject(new Error('Não foi possível carregar a biblioteca de planilhas. Confira sua conexão.'));
    document.head.append(script);
  }).catch(error => { sheetJs = undefined; throw error; });
  return sheetJs;
}

export async function baixarExcel(dados, inicio, fim) {
  const XLSX = await carregarPlanilha();
  const livro = XLSX.utils.book_new();
  const resumo = dre(dados, inicio, fim);
  const margem = valor => resumo.receita ? valor / resumo.receita : null;
  const linhasDre = [
    ['Data inicial', inicio || 'Todos os registros'], ['Data final', fim || 'Todos os registros'],
    ['Receita (R$)', resumo.receita / 100], ['Unidades vendidas', resumo.quantidade],
    ['Custo dos produtos (R$)', resumo.produtos / 100], ['Embalagens (R$)', resumo.embalagens / 100],
    ['Lucro bruto (R$)', resumo.bruto / 100], ['Margem bruta', margem(resumo.bruto)],
    ['Despesas operacionais (R$)', resumo.despesas / 100], ['Lucro líquido (R$)', resumo.liquido / 100],
    ['Margem líquida', margem(resumo.liquido)], ['Compras de insumos (R$)', resumo.compras / 100],
    ['Equipamentos (R$)', resumo.equipamentos / 100]
  ];
  const dreSheet = XLSX.utils.aoa_to_sheet(linhasDre);
  for (const cell of ['B8', 'B11']) if (dreSheet[cell]) dreSheet[cell].z = '0.0%';
  XLSX.utils.book_append_sheet(livro, dreSheet, 'DRE');
  for (const grupo of grupos) {
    const linhas = dados[grupo].map(registro => Object.fromEntries(Object.entries(semChave(registro))
      .filter(([key]) => key !== 'itens').map(([key, value]) => [
      camposEmCentavos.has(key) ? key + ' (R$)' : key,
      camposEmCentavos.has(key) && typeof value === 'number' ? value / 100 : value
    ])));
    const planilha = linhas.length ? XLSX.utils.json_to_sheet(linhas) : XLSX.utils.aoa_to_sheet([['Sem registros']]);
    XLSX.utils.book_append_sheet(livro, planilha, grupo);
  }
  const itens = dados.orcamentos.flatMap(pedido => itensPedido(pedido).map(item => ({
    'Nº': pedido.codigo, Cliente: pedido.cliente, Descrição: item.descricao, Quantidade: item.quantidade,
    'Preço unitário (R$)': item.valor / 100, 'Total (R$)': item.total / 100,
    'Custo unitário (R$)': item.custoProduto / 100, 'Embalagem unitária (R$)': item.custoEmbalagem / 100
  })));
  XLSX.utils.book_append_sheet(livro, itens.length ? XLSX.utils.json_to_sheet(itens) :
    XLSX.utils.aoa_to_sheet([['Sem registros']]), 'Itens dos pedidos');
  XLSX.writeFile(livro, 'nika-relatorios-' + hoje() + '.xlsx');
}
