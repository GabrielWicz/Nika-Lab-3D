export const grupos = ['produtos', 'materiais', 'movimentos', 'orcamentos', 'gastos'];
export const vazio = () => Object.fromEntries(grupos.map(grupo => [grupo, []]));
export const conflito = () => Object.assign(new Error('Outra sessão salvou alterações. Atualize os dados e tente novamente.'), { status: 409 });
export const semChave = ({ _doc, ...registro }) => registro;

export function alteracoes(antes, depois, versao) {
  const writes = [];
  const prefixo = 'v' + String(versao).padStart(16, '0') + '-';
  for (const grupo of grupos) {
    const existentes = new Map(antes[grupo].map(registro => [registro._doc, registro]));
    depois[grupo].forEach((registro, index) => {
      const anterior = existentes.get(registro._doc);
      registro._doc ??= prefixo + String(index).padStart(10, '0');
      existentes.delete(registro._doc);
      if (JSON.stringify(registro) !== JSON.stringify(anterior)) {
        writes.push({ grupo, id: registro._doc, registro: semChave(registro) });
      }
    });
    for (const id of existentes.keys()) writes.push({ grupo, id });
  }
  return writes;
}

export function validarBackup(backup) {
  const data = backup?.dados;
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const texto = value => typeof value === 'string' && value.trim().length > 0;
  const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
  const valor = value => Number.isSafeInteger(value) && value >= 0;
  const dataIso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (backup?.formato !== 'nika-lab-3d/1' || !object(data) ||
      grupos.some(grupo => !Array.isArray(data[grupo]) || data[grupo].some(item => !object(item)))) {
    throw new Error('Selecione um backup JSON da Nika Lab 3D.');
  }
  const ids = [...data.produtos, ...data.materiais].map(item => item.id);
  const pedidoIds = data.orcamentos.map(item => item.id);
  const itemValido = p => object(p) && texto(p.descricao) && valor(p.quantidade) && p.quantidade > 0 &&
    valor(p.valor) && valor(p.total) && p.total === p.quantidade * p.valor &&
    valor(p.custoProduto) && valor(p.custoEmbalagem) && Number.isFinite(p.gramas) && Number.isFinite(p.unidadesEmbalagem) &&
    [p.produto, p.filamento, p.insumo].every(ref => !ref || ids.includes(ref));
  const itensValidos = p => p.itens === undefined ? itemValido(p) :
    Array.isArray(p.itens) && p.itens.length > 0 && p.itens.every(itemValido) &&
    p.quantidade === p.itens.reduce((soma, item) => soma + item.quantidade, 0) &&
    p.total === p.itens.reduce((soma, item) => soma + item.total, 0);
  const valid = ids.every(id) && new Set(ids).size === ids.length &&
    pedidoIds.every(id) && new Set(pedidoIds).size === pedidoIds.length &&
    data.produtos.every(p => texto(p.nome) && typeof p.sku === 'string' && valor(p.custo) && valor(p.preco)) &&
    data.materiais.every(m => texto(m.nome) && ['Filamento', 'Embalagem', 'Outro'].includes(m.tipo)) &&
    data.movimentos.every(m => ids.includes(m.item) && Number.isFinite(m.quantidade) && dataIso(m.data) && texto(m.descricao)) &&
    data.orcamentos.every(p => texto(p.cliente) && texto(p.descricao) && /^\d+$/.test(p.codigo) &&
      ['Orçamento', 'Pendente', 'Concluído', 'Cancelado'].includes(p.status) &&
      dataIso(p.criado) && (p.status !== 'Concluído' || dataIso(p.conclusao)) && (!p.validade || dataIso(p.validade)) &&
      valor(p.quantidade) && valor(p.total) && itensValidos(p)) &&
    data.gastos.every(g => texto(g.descricao) && dataIso(g.data) && valor(g.valor) &&
      ['despesas', 'compras', 'equipamentos'].includes(g.tipo));
  if (!valid) throw new Error('O backup contém registros inválidos ou referências ausentes.');
  return Object.fromEntries(grupos.map(grupo => [grupo, data[grupo].map(semChave)]));
}
