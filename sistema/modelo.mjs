export const centavos = value => Math.round(Number(value || 0) * 100);
export const hoje = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
export const ultimoCodigoPedido = pedidos => pedidos.reduce((max, pedido) => Math.max(max, Number(pedido.codigo) || 0), 0);
export const itensPedido = pedido => pedido.itens ?? [pedido];

export function definirSku(produtos, informado, id) {
  const numerico = /^\d{1,5}$/;
  const chaveSku = sku => numerico.test(sku) ? String(Number(sku)) : sku.toUpperCase();
  const usados = new Set(produtos.filter(produto => produto.id !== id)
    .map(produto => chaveSku((produto.sku ?? '').trim())));
  const atual = produtos.find(produto => produto.id === id)?.sku?.trim();
  const sku = informado.trim() || atual;
  if (sku) {
    if (sku !== atual && !numerico.test(sku)) throw new Error('Use até cinco dígitos no SKU.');
    if (usados.has(chaveSku(sku))) throw new Error('Este SKU já está em uso.');
    return sku;
  }
  for (let numero = 1; numero <= 99999; numero++) {
    const codigo = String(numero);
    if (!usados.has(codigo)) return codigo;
  }
  throw new Error('Todos os SKUs sequenciais de até cinco dígitos estão em uso.');
}

export function calcular({ quantidade, gramas, kg, horas, custoHora, extras, embalagem, margem, preco }) {
  const custoProduto = centavos(gramas * kg / 1000 + horas * custoHora + extras);
  const custoEmbalagem = centavos(embalagem);
  const sugerido = Math.ceil((custoProduto + custoEmbalagem) / (1 - margem / 100));
  const valor = preco === '' ? sugerido : centavos(preco);
  return { quantidade, custoProduto, custoEmbalagem, valor, sugerido, total: quantidade * valor };
}

export function saldo(data, item) {
  return Math.round(data.movimentos.filter(mov => mov.item === item)
    .reduce((total, mov) => total + mov.quantidade, 0) * 1000) / 1000;
}

function consumoPedido(pedido) {
  const consumo = itensPedido(pedido).flatMap(item => [
    [item.produto, item.estoquePronto ? item.quantidade : 0],
    [item.filamento, item.estoquePronto ? 0 : item.gramas * item.quantidade],
    [item.insumo, item.unidadesEmbalagem * item.quantidade]
  ]);
  const totais = new Map();
  for (const [item, quantidade] of consumo) {
    if (item && quantidade) totais.set(item, Math.round(((totais.get(item) || 0) + quantidade) * 1000) / 1000);
  }
  return totais;
}

export function concluir(data, pedido, dataConclusao) {
  if (pedido.status !== 'Pendente') throw new Error('O pedido já foi processado.');
  const totais = consumoPedido(pedido);
  for (const [item, quantidade] of totais) {
    if (saldo(data, item) < quantidade) {
      const nome = [...data.produtos, ...data.materiais].find(registro => registro.id === item)?.nome;
      throw new Error('Estoque insuficiente para ' + nome + '.');
    }
  }
  for (const [item, quantidade] of totais) {
    data.movimentos.push({ item, quantidade: -quantidade, data: dataConclusao, descricao: 'Pedido ' + pedido.codigo, pedidoId: pedido.id });
  }
  pedido.status = 'Concluído';
  pedido.conclusao = dataConclusao;
}

function movimentoDoPedido(mov, pedido) {
  if (mov.pedidoId) return mov.pedidoId === pedido.id;
  return mov.sinal === undefined && mov.data === pedido.conclusao &&
    mov.descricao === 'Pedido ' + pedido.codigo && mov.quantidade === -consumoPedido(pedido).get(mov.item);
}

export function excluirRegistro(data, grupo, indice) {
  const registro = data[grupo][indice];
  if (!registro) throw new Error('Registro indisponível.');
  if (grupo === 'produtos' || grupo === 'materiais') {
    const usado = data.movimentos.some(mov => mov.item === registro.id) ||
      data.orcamentos.some(pedido => itensPedido(pedido).some(item =>
        [item.produto, item.filamento, item.insumo].includes(registro.id)));
    if (usado) throw new Error('Este item está vinculado a movimentações ou pedidos. Remova os vínculos antes de excluí-lo.');
  }
  if (grupo === 'movimentos') {
    if (registro.pedidoId || data.orcamentos.some(p => p.status === 'Concluído' && movimentoDoPedido(registro, p))) {
      throw new Error('Esta baixa pertence a um pedido. Exclua o pedido para devolver os itens ao estoque.');
    }
    if (saldo(data, registro.item) - registro.quantidade < -0.00001) {
      throw new Error('A exclusão deixaria o saldo do item negativo.');
    }
  }
  if (grupo === 'orcamentos' && registro.status === 'Concluído') {
    data.movimentos = data.movimentos.filter(mov => !movimentoDoPedido(mov, registro));
  }
  data[grupo].splice(indice, 1);
}

export function dre(data, inicio, fim) {
  const noPeriodo = valor => (!inicio || valor >= inicio) && (!fim || valor <= fim);
  const total = { receita: 0, quantidade: 0, produtos: 0, embalagens: 0, despesas: 0, compras: 0, equipamentos: 0 };
  for (const pedido of data.orcamentos) {
    if (pedido.status !== 'Concluído' || !noPeriodo(pedido.conclusao)) continue;
    total.receita += pedido.total;
    total.quantidade += pedido.quantidade;
    for (const item of itensPedido(pedido)) {
      total.produtos += item.custoProduto * item.quantidade;
      total.embalagens += item.custoEmbalagem * item.quantidade;
    }
  }
  for (const gasto of data.gastos) {
    if (noPeriodo(gasto.data)) total[gasto.tipo] += gasto.valor;
  }
  total.bruto = total.receita - total.produtos - total.embalagens;
  total.liquido = total.bruto - total.despesas;
  return total;
}
