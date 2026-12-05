import { centavos, hoje, ultimoCodigoPedido } from './modelo.mjs';
import { carregarPlanilha } from './relatorios.mjs';

export const limitePedidos = 450;
const obrigatorias = ['referencia', 'cliente', 'descricao', 'quantidade', 'preco_unitario'];
export const colunasPedidos = [...obrigatorias, 'sku', 'origem', 'custo_unitario', 'embalagem_unitaria', 'data_pedido', 'condicoes'];
const texto = valor => String(valor ?? '').trim();
const comparar = valor => texto(valor).toUpperCase();
const compararSku = valor => /^\d{1,5}$/.test(texto(valor)) ? String(Number(valor)) : comparar(valor);

function dinheiro(valor, campo, padrao = '') {
  const entrada = texto(valor);
  if (!entrada && padrao !== '') return padrao;
  if (typeof valor !== 'number' && !/^\d+(?:[.,]\d{1,2})?$/.test(entrada)) {
    throw new Error(campo + ' deve ser um valor em reais, como 12,50.');
  }
  const numero = Number(entrada.replace(',', '.'));
  const cents = centavos(numero);
  if (!Number.isSafeInteger(cents) || cents < 0 || Math.abs(numero * 100 - cents) > 0.0001) {
    throw new Error(campo + ' deve ter até duas casas decimais.');
  }
  return cents;
}

function dataPedido(valor, hojeIso) {
  if (!valor) return hojeIso;
  const iso = valor instanceof Date ? valor.toISOString().slice(0, 10) :
    texto(valor).replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1');
  const parsed = new Date(iso + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== iso) {
    throw new Error('data_pedido inválida. Use AAAA-MM-DD ou DD/MM/AAAA.');
  }
  return iso;
}

export async function lerPlanilhaPedidos(arquivo) {
  if (!arquivo?.size || arquivo.size > 2_000_000 || !/\.(csv|xlsx)$/i.test(arquivo.name)) {
    throw new Error('Selecione um CSV UTF-8 ou um Excel .xlsx de até 2 MB.');
  }
  const XLSX = await carregarPlanilha();
  const csv = /\.csv$/i.test(arquivo.name);
  const livro = XLSX.read(csv ? await arquivo.text() : await arquivo.arrayBuffer(), {
    type: csv ? 'string' : 'array', raw: true, cellDates: true, sheetRows: limitePedidos + 2,
    sheets: 0, WTF: true
  });
  const primeira = livro.Sheets[livro.SheetNames[0]];
  if (!primeira) throw new Error('O arquivo está sem planilha.');
  return XLSX.utils.sheet_to_json(primeira, { header: 1, raw: true, defval: '', blankrows: true });
}

export function prepararPedidos(linhas, dados, hojeIso = hoje()) {
  const cabecalho = (linhas[0] ?? []).map(valor => texto(valor).toLowerCase().replace(/^\ufeff/, ''));
  if (obrigatorias.some(nome => !cabecalho.includes(nome)) ||
      cabecalho.filter(Boolean).length !== new Set(cabecalho.filter(Boolean)).size) {
    throw new Error('Confira a primeira linha e use os cabeçalhos do modelo.');
  }
  if (linhas.length - 1 > limitePedidos) throw new Error('Use até ' + limitePedidos + ' linhas de pedidos por arquivo.');
  const vistos = new Set(dados.orcamentos.map(pedido => comparar(pedido.referenciaImportacao)).filter(Boolean));
  const grupos = new Map(), erros = [];
  for (const [index, linha] of linhas.slice(1).entries()) {
    if (!linha.some(valor => texto(valor))) continue;
    const campos = Object.fromEntries(cabecalho.filter(Boolean).map(nome => [nome, linha[cabecalho.indexOf(nome)]]));
    try {
      const referenciaImportacao = texto(campos.referencia);
      const cliente = texto(campos.cliente), descricao = texto(campos.descricao), condicoes = texto(campos.condicoes);
      if (!referenciaImportacao || referenciaImportacao.length > 80 || !cliente || cliente.length > 160 ||
          !descricao || descricao.length > 240 || condicoes.length > 1500) {
        throw new Error('Confira referência (até 80 caracteres), cliente (160), descrição (240) e condições (1500).');
      }
      const chave = comparar(referenciaImportacao);
      if (vistos.has(chave)) throw new Error('Esta referência já está cadastrada na gestão.');
      const quantidade = Number(campos.quantidade);
      if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 1_000_000) {
        throw new Error('Quantidade deve ser um inteiro entre 1 e 1000000.');
      }
      const origem = texto(campos.origem).toLowerCase() || 'producao';
      if (!['estoque', 'producao'].includes(origem)) throw new Error('Origem deve ser estoque ou producao.');
      const sku = compararSku(campos.sku);
      const encontrados = sku ? dados.produtos.filter(item => compararSku(item.sku) === sku) : [];
      if ((sku || origem === 'estoque') && encontrados.length !== 1) throw new Error('Informe um SKU existente e único.');
      const produto = encontrados[0];
      const valor = dinheiro(campos.preco_unitario, 'preco_unitario');
      const total = valor * quantidade;
      if (valor < 1 || !Number.isSafeInteger(total)) throw new Error('Preço ou total inválido.');
      const custoProduto = dinheiro(campos.custo_unitario, 'custo_unitario', produto?.custo ?? '');
      const custoEmbalagem = dinheiro(campos.embalagem_unitaria, 'embalagem_unitaria', 0);
      if (![custoProduto, custoEmbalagem].every(custo => Number.isSafeInteger(custo * quantidade))) {
        throw new Error('O custo total está acima do limite.');
      }
      const criado = dataPedido(campos.data_pedido, hojeIso);
      const pedido = grupos.get(chave) ?? {
        referenciaImportacao, cliente, condicoes, criado, status: 'Pendente', descricao, quantidade: 0, total: 0, itens: []
      };
      if (pedido.cliente !== cliente || pedido.criado !== criado || pedido.condicoes !== condicoes) {
        throw new Error('Repita o mesmo cliente, data e condições nas linhas da referência ' + referenciaImportacao + '.');
      }
      if (!Number.isSafeInteger(pedido.total + total)) throw new Error('O total do pedido está acima do limite.');
      pedido.itens.push({ descricao, quantidade, valor, total, produto: produto?.id ?? '', estoquePronto: origem === 'estoque',
        custoProduto, custoEmbalagem, filamento: '', gramas: 0, insumo: '', unidadesEmbalagem: 0 });
      pedido.quantidade += quantidade;
      pedido.total += total;
      grupos.set(chave, pedido);
    } catch (error) {
      erros.push('Linha ' + (index + 2) + ' · ' + error.message);
    }
  }
  if (!grupos.size && !erros.length) throw new Error('Inclua pelo menos um pedido abaixo dos cabeçalhos.');
  return { pedidos: [...grupos.values()], erros };
}

export function importarPedidos(linhas, dados, hojeIso, statusManual) {
  const { pedidos, erros } = prepararPedidos(linhas, dados, hojeIso);
  if (erros.length) throw new Error(erros[0]);
  let ultimo = ultimoCodigoPedido(dados.orcamentos);
  for (const pedido of pedidos) {
    const id = crypto.randomUUID();
    const { referenciaImportacao, ...campos } = pedido;
    dados.orcamentos.push({ ...campos, ...(!statusManual && { referenciaImportacao }),
      status: statusManual ?? pedido.status, codigo: String(++ultimo).padStart(4, '0'), id });
  }
}
