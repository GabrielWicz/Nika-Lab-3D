import { calcular, centavos, concluir, definirSku, dre, excluirRegistro, hoje, itensPedido, saldo, ultimoCodigoPedido } from './modelo.mjs';
import { grupos, validarBackup } from './dados.mjs';
import { baixarBackup, baixarExcel } from './relatorios.mjs';
import { colunasPedidos, importarPedidos, lerPlanilhaPedidos, limitePedidos, prepararPedidos } from './importar-pedidos.mjs';

const $ = selector => document.querySelector(selector);
const view = $('#conteudo');
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = value => brl.format(value / 100);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const date = value => esc(typeof value === 'string' && value ? value.split('-').reverse().join('/') : '—');
const input = (label, name, attrs = '') => '<label>' + label + '<input name="' + name + '" ' + attrs + '></label>';
const num = (label, name, attrs = '') => input(label, name, 'type="number" min="0" step=".01" ' + attrs);
const select = (label, name, options) => '<label>' + label + '<select name="' + name + '">' +
  options.map(([id, title]) => '<option value="' + esc(id) + '">' + esc(title) + '</option>').join('') + '</select></label>';
const records = list => list.map(item => [item.id, item.nome]);
const button = (label, attrs = '') => '<button class="primary" ' + attrs + '>' + label + '</button>';
const table = (columns, rows) => rows.length ? '<div class="table"><table role="table"><thead role="rowgroup"><tr role="row">' +
  columns.map(label => '<th scope="col">' + label + '</th>').join('') +
  '</tr></thead><tbody role="rowgroup">' + rows.map(row => '<tr role="row">' + row.map((cell, index) =>
    '<td role="cell"><span class="cell-label" aria-hidden="true">' + columns[index] +
    '</span><div class="cell-value">' + cell + '</div></td>').join('') + '</tr>').join('') +
  '</tbody></table></div>' : '<p class="card">Nenhum registro.</p>';
const details = (title, id, fields) => '<details><summary>' + title + '</summary><form id="' + id + '">' +
  fields + button('Salvar') + '</form></details>';
const categories = { despesas: 'Despesa operacional', compras: 'Compra de insumos', equipamentos: 'Equipamentos' };
const nuvem = Boolean($('meta[name="nika-ambiente"]'));
const pages = ['DRE', 'Produtos', 'Estoque', 'Calculadora', 'Orçamentos', 'Pedidos', 'Gastos', 'Dados'];
let page = 'DRE';
let snapshot;
let firebase;
let rascunho;
let observadorCalculadora;
let busy = false;
let inicio = hoje().slice(0, 7) + '-01';
let fim = hoje();

async function api(path, method = 'GET', data) {
  const res = await fetch('/api/' + path, {
    method, headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(data ?? {})
  });
  const result = await res.json();
  if (!res.ok) throw Object.assign(new Error(result.error), { status: res.status });
  return result;
}

const carregar = () => nuvem ? firebase.carregar() : api('empresa');

function message(value = '') {
  $('#mensagem').textContent = value;
  $('#mensagem').hidden = !value;
}

async function action(work, success) {
  if (busy) return;
  busy = true;
  message();
  try {
    await work();
    message(success);
  } catch (error) {
    if (error.status === 401 && snapshot) {
      snapshot = undefined;
      render();
    }
    if (error.status === 409) {
      const latest = await carregar().catch(() => null);
      if (latest) {
        snapshot = latest;
        render();
        message('Outra sessão salvou alterações. Os dados foram atualizados. Tente novamente.');
        return;
      }
    }
    message(error.code === 'permission-denied' ? 'Esta conta precisa ser autorizada no cadastro de membros do Firestore.' :
      error.code === 'unavailable' ? 'Conecte-se à internet para acessar os registros e salvar alterações.' : error.message);
  } finally {
    busy = false;
  }
}

async function change(mutate, next = page) {
  const data = structuredClone(snapshot.data);
  mutate(data);
  const { version } = nuvem ? await firebase.salvar(snapshot, data) :
    await api('empresa', 'PUT', { data, version: snapshot.version });
  snapshot = { version, data };
  page = next;
  render();
}

function onForm(id, callback, success = 'Registro salvo.') {
  $(id).onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    if (Object.values(fields).some(value => typeof value === 'string' && value !== '' && !value.trim())) {
      message('Preencha os campos com valores válidos.');
      return;
    }
    action(() => callback(fields), success);
  };
}

const botaoExcluir = (grupo, indice) => '<button type="button" class="danger" data-excluir="' +
  grupo + '" data-indice="' + indice + '">Excluir</button>';

function vincularExclusao(data) {
  view.querySelectorAll('[data-excluir]').forEach(el => el.onclick = () => {
    if (busy) return;
    const grupo = el.dataset.excluir;
    const indice = Number(el.dataset.indice);
    const registro = data[grupo][indice];
    const aviso = grupo === 'orcamentos' && registro.status === 'Concluído'
      ? 'Excluir este pedido concluído? A venda sairá da DRE e o estoque vinculado será devolvido.'
      : 'Excluir este registro?';
    if (window.confirm(aviso)) {
      action(() => change(store => excluirRegistro(store, grupo, indice)), 'Registro excluído.');
    }
  });
}

function renderDre(data) {
  view.innerHTML += '<section class="card"><form id="periodo">' +
    input('Data inicial', 'inicio', 'type="date" value="' + inicio + '"') +
    input('Data final', 'fim', 'type="date" value="' + fim + '"') + button('Aplicar período') + '</form></section>';
  const result = dre(data, inicio, fim);
  const percent = value => result.receita ? (100 * value / result.receita).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—';
  const metrics = [
    ['Receita', money(result.receita)], ['Unidades vendidas', result.quantidade],
    ['Lucro bruto', money(result.bruto)], ['Margem bruta', percent(result.bruto)],
    ['Lucro líquido', money(result.liquido)], ['Margem líquida', percent(result.liquido)]
  ];
  view.innerHTML += '<div class="cards">' + metrics.map(([title, value]) =>
    '<div class="card">' + title + '<strong>' + value + '</strong></div>').join('') + '</div><h2>Custos e gastos do período</h2>' +
    table(['Conta', 'Valor'], [
      ['Custo dos produtos vendidos', money(result.produtos)], ['Sacolas e embalagens', money(result.embalagens)],
      ['Despesas operacionais', money(result.despesas)], ['Compras de insumos', money(result.compras)],
      ['Compras de equipamentos', money(result.equipamentos)]
    ]) + '<p>A DRE gerencial reconhece receita e custos ao concluir o pedido. Compras de insumos e equipamentos aparecem como desembolsos separados.</p>';
  onForm('#periodo', fields => {
    if (fields.inicio && fields.fim && fields.inicio > fields.fim) throw new Error('A data final deve ser igual ou posterior à inicial.');
    ({ inicio, fim } = fields);
    render();
  }, '');
}

function renderProducts(data) {
  view.innerHTML += details('Cadastrar produto', 'produto',
    input('Nome', 'nome', 'required maxlength="160"') +
    input('SKU (código interno)', 'sku', 'inputmode="numeric" placeholder="Gerado se estiver vazio" aria-describedby="sku-ajuda"') +
    num('Custo de produção por unidade (R$)', 'custo', 'required') + num('Preço de venda (R$)', 'preco', 'required')) +
    table(['Produto', 'SKU', 'Custo unitário', 'Preço', 'Em estoque', 'Ações'], data.produtos.map((product, indice) => [
      esc(product.nome), esc(product.sku), money(product.custo), money(product.preco), saldo(data, product.id),
      '<button data-edit="' + esc(product.id) + '">Editar</button>' + botaoExcluir('produtos', indice)
    ]));
  let editId;
  $('#produto').insertAdjacentHTML('beforeend', '<p class="wide" id="sku-ajuda">Use até cinco dígitos ou deixe em branco para gerar o próximo número livre.</p>');
  view.querySelectorAll('[data-edit]').forEach(el => el.onclick = () => {
    editId = el.dataset.edit;
    const product = data.produtos.find(item => item.id === editId);
    const form = $('#produto');
    form.closest('details').open = true;
    form.closest('details').querySelector('summary').textContent = 'Editar produto';
    for (const key of ['nome', 'sku', 'custo', 'preco']) {
      form.elements[key].value = ['custo', 'preco'].includes(key) ? product[key] / 100 : (product[key] ?? '');
    }
    form.elements.nome.focus();
  });
  onForm('#produto', fields => change(store => {
    const sku = definirSku(store.produtos, fields.sku, editId);
    const product = { id: editId || crypto.randomUUID(), nome: fields.nome.trim(), sku, custo: centavos(fields.custo), preco: centavos(fields.preco) };
    if (editId) Object.assign(store.produtos.find(item => item.id === editId), product);
    else store.produtos.push(product);
  }));
}

function renderStock(data) {
  const items = [...data.produtos, ...data.materiais];
  const unit = item => item?.tipo === 'Filamento' ? 'g' : 'un.';
  view.innerHTML += details('Cadastrar insumo', 'material', input('Nome / cor', 'nome', 'required maxlength="160"') +
    select('Tipo', 'tipo', ['Filamento', 'Embalagem', 'Outro'].map(type => [type, type]))) +
    (items.length ? details('Registrar entrada ou saída', 'movimento',
      select('Item', 'item', records(items)) + select('Movimento', 'sinal', [['1', 'Entrada'], ['-1', 'Saída']]) +
      input('Quantidade em g ou un.', 'quantidade', 'type="number" required min=".001" step=".001"') +
      input('Data', 'data', 'type="date" required value="' + hoje() + '"') +
      input('Descrição', 'descricao', 'required maxlength="160"')) : '') +
    table(['Item', 'Tipo', 'Saldo', 'Ações'], items.map((item, indice) => [
      esc(item.nome), esc(item.tipo || 'Produto'), saldo(data, item.id) + ' ' + unit(item),
      indice < data.produtos.length ? botaoExcluir('produtos', indice) : botaoExcluir('materiais', indice - data.produtos.length)
    ])) + '<h2>Movimentações</h2>' + table(['Data', 'Item', 'Quantidade', 'Descrição', 'Ações'],
    data.movimentos.slice().reverse().map((mov, indice) => {
      const item = items.find(record => record.id === mov.item);
      return [date(mov.data), esc(item?.nome), esc(mov.quantidade) + ' ' + unit(item), esc(mov.descricao),
        botaoExcluir('movimentos', data.movimentos.length - indice - 1)];
    }));
  onForm('#material', fields => change(store => store.materiais.push({ id: crypto.randomUUID(), ...fields, nome: fields.nome.trim() })));
  if (items.length) {
    onForm('#movimento', fields => change(store => {
      const quantidade = Number(fields.quantidade) * Number(fields.sinal);
      if (unit(items.find(item => item.id === fields.item)) !== 'g' && !Number.isInteger(quantidade)) {
        throw new Error('Informe uma quantidade inteira para itens em unidades.');
      }
      if (saldo(store, fields.item) + quantidade < -0.00001) throw new Error('Saldo insuficiente para esta saída.');
      store.movimentos.push({ ...fields, quantidade });
    }));
  }
}

function renderCalculator(data) {
  view.innerHTML += '<details><summary>Calculadora avançada</summary>' +
    '<iframe id="calculadora-avancada" title="Calculadora de preços 3D" src="/calculadora.html?integrada=1" loading="lazy"></iframe></details>';
  view.innerHTML += '<section class="card"><form id="calculo">' +
    input('Cliente', 'cliente', 'required maxlength="160"') +
    select('Produto cadastrado', 'produto', [['', 'Personalizado'], ...records(data.produtos)]) +
    input('Descrição para o cliente', 'descricao', 'required maxlength="240"') +
    select('Origem do produto', 'origem', [['producao', 'Produzir sob encomenda'], ['estoque', 'Usar estoque de produtos']]) +
    input('Quantidade', 'quantidade', 'type="number" required min="1" max="1000000" step="1" value="1"') +
    select('Filamento para baixar', 'filamento', [['', 'Sem baixa'], ...records(data.materiais.filter(item => item.tipo === 'Filamento'))]) +
    input('Filamento por peça (g)', 'gramas', 'type="number" min="0" step=".001"') + num('Preço do filamento (R$/kg)', 'kg') +
    num('Horas por peça', 'horas') + num('Custo por hora (R$)', 'custoHora') +
    num('Outros custos por peça (R$)', 'extras') +
    select('Insumo para baixar', 'insumo', [['', 'Sem baixa'], ...records(data.materiais.filter(item => item.tipo !== 'Filamento'))]) +
    input('Unidades de insumo por peça', 'unidadesEmbalagem', 'type="number" min="0" step="1"') +
    num('Sacolas e embalagens por peça (R$)', 'embalagem') + num('Margem bruta desejada (%)', 'margem', 'value="30" max="99.99"') +
    num('Preço final por peça (R$)', 'preco', 'placeholder="Usar valor sugerido"') +
    input('Validade', 'validade', 'type="date"') +
    '<label class="wide">Condições comerciais<textarea name="condicoes" maxlength="1500" placeholder="Prazo, pagamento ou entrega"></textarea></label>' +
    '<output id="resultado" class="wide" aria-live="polite"></output>' + button('Salvar orçamento') + '</form></section>';
  const form = $('#calculo');
  const frame = $('#calculadora-avancada');
  frame.addEventListener('load', () => {
    const body = frame.contentDocument?.body;
    if (!body || !frame.isConnected) return;
    observadorCalculadora?.disconnect();
    observadorCalculadora = new ResizeObserver(() => {
      const height = Math.ceil(body.getBoundingClientRect().height);
      if (height > 0) frame.style.height = height + 2 + 'px';
    });
    observadorCalculadora.observe(body);
  });
  if (rascunho) {
    for (const [key, value] of Object.entries(rascunho)) form.elements[key].value = value;
  }
  const fieldsFor = fields => ({
    ...fields,
    quantidade: Number(fields.quantidade), gramas: Number(fields.gramas),
    unidadesEmbalagem: Number(fields.unidadesEmbalagem), estoquePronto: fields.origem === 'estoque'
  });
  const preview = () => {
    const fields = fieldsFor(Object.fromEntries(new FormData(form)));
    const result = calcular(fields);
    $('#resultado').textContent = result.quantidade > 0 && Number(fields.margem) < 100
      ? 'Custo por peça ' + money(result.custoProduto + result.custoEmbalagem) +
        ' · Preço sugerido ' + money(result.sugerido) + ' · Total do orçamento ' + money(result.total)
      : 'Revise a quantidade e a margem.';
  };
  form.oninput = preview;
  form.elements.produto.onchange = () => {
    const product = data.produtos.find(item => item.id === form.elements.produto.value);
    if (product) {
      form.elements.descricao.value = product.nome;
      form.elements.extras.value = product.custo / 100;
      form.elements.preco.value = product.preco / 100;
      for (const key of ['gramas', 'kg', 'horas', 'custoHora']) form.elements[key].value = '';
    }
    preview();
  };
  preview();
  onForm('#calculo', values => change(store => {
    const fields = fieldsFor(values);
    if (fields.estoquePronto && !fields.produto) throw new Error('Selecione um produto cadastrado para usar o estoque.');
    if (!fields.estoquePronto && fields.filamento && !fields.gramas) throw new Error('Informe o consumo de filamento por peça.');
    if (fields.insumo && !fields.unidadesEmbalagem) throw new Error('Informe o consumo de insumo por peça.');
    const result = calcular(fields);
    if (result.valor <= 0 || !Number.isSafeInteger(result.total)) throw new Error('Informe um preço de venda válido.');
    const ultimo = ultimoCodigoPedido(store.orcamentos);
    const codigo = String(ultimo + 1).padStart(4, '0');
    store.orcamentos.push({ ...fields, ...result, codigo, id: crypto.randomUUID(), criado: hoje(), status: 'Orçamento' });
  }, 'Orçamentos').then(() => { rascunho = undefined; }));
}

window.addEventListener('message', event => {
  const frame = $('#calculadora-avancada');
  const form = $('#calculo');
  if (!snapshot || !frame || !form || event.origin !== location.origin ||
      event.source !== frame.contentWindow || event.data?.tipo !== 'nika-orcamento') return;
  const { nome, quantidade, peso, custo, preco } = event.data;
  if (typeof nome !== 'string' || !Number.isSafeInteger(quantidade) || quantidade < 1 || quantidade > 1_000_000 ||
      ![peso, custo, preco].every(value => Number.isFinite(value) && value >= 0) || preco <= 0) {
    message('Revise a quantidade e o preço na calculadora avançada.');
    return;
  }
  rascunho = { descricao: nome.slice(0, 240), quantidade, gramas: (peso / quantidade).toFixed(3),
    extras: custo.toFixed(2), preco: preco.toFixed(2), origem: 'producao',
    produto: '', kg: '', horas: '', custoHora: '' };
  for (const [key, value] of Object.entries(rascunho)) form.elements[key].value = value;
  frame.closest('details').open = false;
  form.dispatchEvent(new Event('input'));
  form.elements.cliente.focus();
  message('Cálculo importado. Informe o cliente e confira as embalagens e o filamento para baixa.');
});

function printQuote(order) {
  const page = $('#impressao');
  page.innerHTML = '<h1>Nika Lab 3D</h1><h2>Orçamento ' + esc(order.codigo) + '</h2><p>Cliente · ' +
    esc(order.cliente) + '</p><p>Emissão · ' + date(order.criado) + (order.validade ? ' | Validade · ' + date(order.validade) : '') +
    '</p>' + table(['Descrição', 'Quantidade', 'Valor unitário', 'Total'], itensPedido(order).map(item => [
      esc(item.descricao), esc(item.quantidade), money(item.valor), money(item.total)
    ])) + '<p><strong>Total ' + money(order.total) + '</strong></p>' +
    (order.condicoes ? '<h2>Condições comerciais</h2><p>' + esc(order.condicoes).replace(/\r?\n/g, '<br>') + '</p>' : '');
  const title = document.title;
  document.title = 'Nika Lab 3D - Orçamento ' + order.codigo;
  page.hidden = false;
  try {
    window.print();
  } finally {
    page.hidden = true;
    document.title = title;
  }
}

function renderCadastroManual(data, quotes) {
  const titulo = quotes ? 'Novo orçamento manual' : 'Novo pedido manual';
  view.querySelector('h1').insertAdjacentHTML('afterend', '<details><summary>' + titulo + '</summary>' +
    '<form id="cadastro-manual">' + input('Cliente', 'cliente', 'required maxlength="160"') +
    input('Data', 'data_pedido', 'type="date" value="' + hoje() + '"') +
    '<label class="wide">Condições comerciais<textarea name="condicoes" maxlength="1500"></textarea></label>' +
    '<datalist id="skus-manuais">' + data.produtos.filter(p => p.sku).map(p =>
      '<option value="' + esc(p.sku) + '">' + esc(p.nome) + '</option>').join('') + '</datalist>' +
    '<div id="itens-manuais" class="wide"></div><button type="button" id="adicionar-item">Adicionar item</button>' +
    button(quotes ? 'Salvar orçamento' : 'Salvar pedido') + '</form></details>');
  const lista = $('#itens-manuais');
  const adicionar = $('#adicionar-item');
  function inserirItem(focar = false) {
    const item = document.createElement('fieldset');
    item.className = 'item-manual';
    item.innerHTML = '<legend>Item</legend>' + input('Descrição', 'descricao', 'required maxlength="240"') +
      input('Quantidade', 'quantidade', 'type="number" min="1" max="1000000" step="1" value="1" required') +
      num('Preço unitário (R$)', 'preco_unitario', 'required') +
      input('SKU (opcional)', 'sku', 'list="skus-manuais"') +
      select('Origem', 'origem', [['producao', 'Produzir sob encomenda'], ['estoque', 'Usar estoque']]) +
      num('Custo unitário (R$)', 'custo_unitario', 'placeholder="Usar custo do SKU"') +
      num('Embalagem por unidade (R$)', 'embalagem_unitaria') +
      '<button type="button" class="danger">Remover item</button>';
    lista.append(item);
    item.querySelector('button').onclick = () => {
      if (lista.children.length === 1) return;
      item.remove();
      atualizarItens();
      adicionar.focus();
    };
    atualizarItens();
    if (focar) item.querySelector('input').focus();
  }
  function atualizarItens() {
    [...lista.children].forEach((item, index) => {
      item.querySelector('legend').textContent = 'Item ' + (index + 1);
      item.querySelector('button').hidden = lista.children.length === 1;
    });
    adicionar.disabled = lista.children.length >= limitePedidos;
  }
  inserirItem();
  adicionar.onclick = () => inserirItem(true);
  onForm('#cadastro-manual', () => {
    const campos = new FormData($('#cadastro-manual'));
    const referencia = crypto.randomUUID();
    const coletados = colunasPedidos.map(coluna => campos.getAll(coluna));
    const linhas = Array.from({ length: lista.children.length }, (_, indice) => colunasPedidos.map((coluna, index) =>
      coluna === 'referencia' ? referencia : coletados[index].length === 1 ? coletados[index][0] : coletados[index][indice]));
    return change(store => importarPedidos([colunasPedidos, ...linhas], store, hoje(), quotes ? 'Orçamento' : 'Pendente'));
  });
}

function renderImportacao(data) {
  const aberto = window.matchMedia('(max-width: 640px)').matches ? '' : ' open';
  view.querySelector('h1').insertAdjacentHTML('afterend', '<details class="importacao-pedidos"' + aberto + '>' +
    '<summary>Importar pedidos por planilha</summary>' +
    '<p><a href="/modelo-pedidos.csv" download>Baixar modelo CSV com exemplos</a></p>' +
    '<p>Envie um CSV ou XLSX com até ' + limitePedidos +
    ' linhas. Use a mesma referência nas linhas que pertencem ao mesmo pedido.</p>' +
    '<form id="importar-pedidos">' + input('Selecione um CSV ou Excel', 'arquivo', 'type="file" accept=".csv,.xlsx" required') +
    button('Conferir arquivo') + '</form><section id="previa-pedidos" aria-live="polite"></section></details>');
  const previa = $('#previa-pedidos');
  const campoArquivo = $('#importar-pedidos').elements.arquivo;
  campoArquivo.onchange = () => previa.replaceChildren();
  onForm('#importar-pedidos', async () => {
    previa.replaceChildren();
    const arquivo = campoArquivo.files[0];
    const dia = hoje();
    const linhas = await lerPlanilhaPedidos(arquivo);
    if (campoArquivo.files[0] !== arquivo) return;
    const { pedidos, erros } = prepararPedidos(linhas, data, dia);
    previa.innerHTML = erros.length
      ? '<p>Corrija o arquivo antes de importar.</p><ul>' + erros.map(erro => '<li>' + esc(erro) + '</li>').join('') + '</ul>'
      : '<h2>Prévia de ' + pedidos.length + (pedidos.length === 1 ? ' pedido' : ' pedidos') + '</h2>' +
        table(['Referência', 'Cliente', 'Descrição', 'Quantidade', 'Total'], pedidos.map(pedido => [
          esc(pedido.referenciaImportacao), esc(pedido.cliente), pedido.itens.map(item => esc(item.descricao)).join('<br>'),
          pedido.quantidade, money(pedido.total)
        ])) + button('Confirmar importação', 'id="confirmar-pedidos" type="button"');
    if (!erros.length) $('#confirmar-pedidos').onclick = () => action(
      () => change(store => importarPedidos(linhas, store, dia)), 'Importação concluída.');
  }, '');
}

function renderOrders(data, quotes) {
  const list = data.orcamentos.filter(item => (item.status === 'Orçamento') === quotes).slice().reverse();
  view.innerHTML += table(['Nº', 'Cliente e descrição', 'Qtd.', 'Total', 'Status', 'Ações'], list.map(item => [
    esc(item.codigo) + (item.referenciaImportacao ? '<br><small>' + esc(item.referenciaImportacao) + '</small>' : ''),
    esc(item.cliente) + '<br>' + itensPedido(item).map(produto => esc(produto.descricao)).join('<br>'),
    esc(item.quantidade), money(item.total), esc(item.status),
    '<button data-action="pdf" data-id="' + esc(item.id) + '">PDF</button>' +
      (quotes ? '<button data-action="pedido" data-id="' + esc(item.id) + '">Criar pedido</button>' : '') +
      (item.status === 'Pendente' ? '<button data-action="concluir" data-id="' + esc(item.id) + '">Concluir</button>' +
        '<button data-action="cancelar" data-id="' + esc(item.id) + '">Cancelar</button>' : '') +
      botaoExcluir('orcamentos', data.orcamentos.indexOf(item))
  ]));
  if (!quotes) renderImportacao(data);
  renderCadastroManual(data, quotes);
  view.querySelectorAll('[data-action]').forEach(el => el.onclick = () => {
    const { id, action: type } = el.dataset;
    if (type === 'pdf') return printQuote(list.find(item => item.id === id));
    action(() => change(store => {
      const item = store.orcamentos.find(record => record.id === id);
      if (type === 'concluir') concluir(store, item, hoje());
      if (type === 'pedido') item.status = 'Pendente';
      if (type === 'cancelar') item.status = 'Cancelado';
    }, 'Pedidos'), type === 'concluir' ? 'Pedido concluído e estoque atualizado.' : 'Pedido atualizado.');
  });
}

function renderExpenses(data) {
  view.innerHTML += details('Lançar gasto', 'gasto',
    input('Descrição', 'descricao', 'required maxlength="160"') + select('Categoria', 'tipo', Object.entries(categories)) +
    input('Valor (R$)', 'valor', 'type="number" required min=".01" step=".01"') + input('Data', 'data', 'type="date" required value="' + hoje() + '"')) +
    table(['Data', 'Descrição', 'Categoria', 'Valor', 'Ações'], data.gastos.slice().reverse().map((gasto, indice) => [
      date(gasto.data), esc(gasto.descricao), categories[gasto.tipo], money(gasto.valor),
      botaoExcluir('gastos', data.gastos.length - indice - 1)
    ]));
  onForm('#gasto', fields => change(store => store.gastos.push({ ...fields, valor: centavos(fields.valor) })));
}

function renderData(data) {
  const podeImportar = grupos.every(grupo => !data[grupo].length);
  view.innerHTML += '<section class="card"><div class="actions"><button id="backup">Baixar backup JSON</button>' +
    '<button id="excel">Exportar Excel</button>' +
    (nuvem ? '<button id="atualizar">Atualizar dados</button>' : '') + '</div></section>';
  if (podeImportar) view.innerHTML += details('Importar backup para o banco vazio', 'importar',
    input('Arquivo JSON', 'backup', 'type="file" accept=".json,application/json" required'));
  $('#backup').onclick = () => action(async () => baixarBackup((await carregar()).data), '');
  $('#excel').onclick = () => action(async () => baixarExcel((await carregar()).data, inicio, fim), '');
  if (nuvem) $('#atualizar').onclick = () => action(async () => { snapshot = await carregar(); render(); }, 'Dados atualizados.');
  if (!podeImportar) return;
  onForm('#importar', async ({ backup }) => {
    const dados = validarBackup(JSON.parse(await backup.text()));
    await change(store => {
      if (grupos.some(grupo => store[grupo].length)) throw new Error('A importação requer um banco vazio.');
      Object.assign(store, dados);
    });
  }, 'Backup importado.');
}

function render() {
  observadorCalculadora?.disconnect();
  $('#nav').hidden = !snapshot;
  $('#menu').hidden = !snapshot;
  $('#sair').hidden = !snapshot;
  $('#impressao').hidden = true;
  if (!snapshot) {
    view.innerHTML = '<section class="card login"><h1>Entrar no sistema</h1><form id="login">' +
      (nuvem ? input('E-mail', 'email', 'type="email" autocomplete="username" required') : '') +
      input('Senha', 'senha', 'type="password" autocomplete="current-password" required class="wide"') +
      button('Entrar', nuvem && !firebase ? 'disabled' : '') + '</form></section>';
    return onForm('#login', async fields => {
      const enviar = $('#login button');
      enviar.disabled = true;
      enviar.textContent = 'Entrando…';
      try {
        if (nuvem) snapshot = await firebase.entrar(fields.email, fields.senha);
        else {
          await api('login', 'POST', fields);
          snapshot = await carregar();
        }
        render();
      } finally {
        enviar.disabled = false;
        enviar.textContent = 'Entrar';
      }
    }, '');
  }
  $('#nav').innerHTML = pages.map(name => '<button type="button" data-page="' + name + '"' +
    (page === name ? ' aria-current="page"' : '') + '>' + name + '</button>').join('');
  $('#nav').querySelectorAll('button').forEach(el => el.onclick = () => {
    if (busy) return;
    page = el.dataset.page;
    fecharMenu();
    message();
    render();
    view.querySelector('h1').focus();
    window.scrollTo(0, 0);
  });
  view.innerHTML = '<h1 tabindex="-1">' + page + '</h1>';
  const { data } = snapshot;
  const handlers = {
    DRE: renderDre, Produtos: renderProducts, Estoque: renderStock, Calculadora: renderCalculator,
    Orçamentos: store => renderOrders(store, true), Pedidos: store => renderOrders(store, false), Gastos: renderExpenses,
    Dados: renderData
  };
  handlers[page](data);
  vincularExclusao(data);
}

const menu = $('#menu');
const nav = $('#nav');
function fecharMenu() {
  menu.setAttribute('aria-expanded', 'false');
  nav.classList.remove('menu-aberto');
}
menu.onclick = () => {
  const aberto = nav.classList.toggle('menu-aberto');
  menu.setAttribute('aria-expanded', String(aberto));
};
nav.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !nav.classList.contains('menu-aberto')) return;
  fecharMenu();
  if (menu.getClientRects().length) menu.focus();
});

$('#sair').onclick = () => action(async () => {
  if (nuvem) await firebase.sair();
  else await api('logout', 'POST');
  snapshot = undefined;
  rascunho = undefined;
  page = 'DRE';
  fecharMenu();
  render();
}, '');
try {
  if (nuvem) {
    render();
    const [adaptador, resposta] = await Promise.all([
      import('./firebase.mjs'), fetch('/__/firebase/init.json')
    ]);
    if (!resposta.ok) throw new Error('Configure o projeto no Firebase Hosting para conectar o sistema.');
    firebase = await adaptador.conectar(await resposta.json());
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(console.error);
  }
  if (!nuvem || firebase.temSessao()) snapshot = await carregar();
} catch (error) {
  if (error.status !== 401) message(error.code === 'permission-denied' ?
    'Esta conta precisa ser autorizada no cadastro de membros do Firestore.' : error.message);
}
if (nuvem && !snapshot && firebase) $('#login button').disabled = false;
else if (!nuvem || snapshot) render();
