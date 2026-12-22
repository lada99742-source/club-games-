/* admin.js — админка (только для ID из ADMIN_IDS на сервере) */
var AD = { sel: null };

function adPlayerCard(p) {
  return '<div class="card"><div class="row between"><div><b>' + esc(p.name) + '</b> <span class="muted">' + esc(p.username || '') + '</span><div class="muted">ID ' + esc(p.uid) + '</div></div>' +
    '<div style="text-align:right"><div class="muted">осн. / демо</div><b>' + fmt(p.main) + ' / ' + fmt(p.demo) + '</b></div></div>' +
    '<div class="row" style="margin-top:10px"><input class="field" id="adamt" inputmode="numeric" placeholder="Сумма" value="1000" aria-label="Сумма"></div>' +
    '<div class="chips"><button class="chip" data-act="adAdd" data-arg="500">+500</button><button class="chip" data-act="adAdd" data-arg="1000">+1000</button><button class="chip" data-act="adAdd" data-arg="5000">+5000</button></div>' +
    '<div class="row" style="margin-top:10px"><button class="btn" data-act="adGive">Начислить</button><button class="btn red" data-act="adTake">Списать</button></div></div>';
}
SCREENS.admin = {
  title: 'Админка',
  mount: function (el) {
    AD.sel = null;
    el.innerHTML =
      '<div class="card"><div class="row"><input class="field" id="adq" placeholder="ID, @ник или имя" aria-label="Поиск игрока"><button class="btn sm" data-act="adFind">Найти</button></div><div id="adres"></div></div>' +
      '<div id="adsel"></div>' +
      '<h2>Новые обращения</h2><div id="adord" class="muted">Загрузка…</div>' +
      '<h2>Статистика</h2><div id="adstat" class="muted">Загрузка…</div>';
    this.loadOrders(); this.loadStats();
  },
  loadOrders: function () {
    api('admin_orders').then(function (j) {
      var el = $('#adord'); if (!el) return;
      if (!j.rows.length) { el.innerHTML = '<div class="card muted">Новых обращений нет.</div>'; return; }
      el.innerHTML = j.rows.map(function (r) {
        return '<div class="card"><div class="row between"><div><b>' + esc(r.name) + '</b><div class="muted">' + esc(r.type) + ' · ' + esc(String(r.ts).slice(5, 16)) + '</div><div class="muted">' + esc(r.detail) + '</div></div>' +
          '<div style="display:flex;flex-direction:column;gap:6px"><button class="btn sm" data-act="adPick" data-arg="' + esc(r.uid) + '">Начислить</button><button class="btn sm ghost" data-act="adDone" data-arg="' + esc(r.id) + '">Готово</button></div></div></div>';
      }).join('');
    }).catch(function (e) { var el = $('#adord'); if (el) el.textContent = e.message; });
  },
  loadStats: function () {
    api('admin_stats').then(function (j) {
      var el = $('#adstat'); if (!el) return;
      var p = j.players, rows = '';
      j.games.forEach(function (g) {
        rows += '<div><span>' + esc(j.names[g.game]) + ' · ' + (g.acct === 'main' ? 'осн.' : 'демо') + '</span><span>' + g.rounds + ' р. · ' + (g.rtp === null ? '—' : (g.rtp * 100).toFixed(1) + '%') + '</span></div>';
      });
      el.innerHTML = '<div class="card"><div class="row between"><span>Игроков</span><b>' + p.total + '</b></div><div class="row between"><span>Активных за 7 дней</span><b>' + p.active7 + '</b></div>' +
        '<div class="row between"><span>Новых за 7 дней</span><b>' + p.new7 + '</b></div><div class="row between"><span>С фишками на основном</span><b>' + p.withMain + ' (' + fmt(p.sumMain) + ')</b></div></div>' +
        '<div class="card"><div class="muted" style="margin-bottom:6px">Раунды и возврат (RTP) по играм</div><div class="list">' + rows + '</div></div>';
    }).catch(function (e) { var el = $('#adstat'); if (el) el.textContent = e.message; });
  }
};
ACTS.adFind = function () {
  once(async function () {
    var j = await api('admin_find', { q: $('#adq').value });
    var el = $('#adres');
    if (!j.rows.length) { el.innerHTML = '<div class="muted" style="padding-top:10px">Никого не нашёл. Игрок должен хотя бы раз открыть бота.</div>'; return; }
    el.innerHTML = '<div class="list">' + j.rows.map(function (r) {
      return '<div><div><b>' + esc(r.name) + '</b> <span class="muted">' + esc(r.username) + '</span><div class="muted">ID ' + esc(r.uid) + ' · ' + fmt(r.main) + ' / ' + fmt(r.demo) + '</div></div><button class="btn sm" data-act="adPick" data-arg="' + esc(r.uid) + '">Выбрать</button></div>';
    }).join('') + '</div>';
  });
};
ACTS.adPick = function (uid) {
  once(async function () {
    var j = await api('admin_find', { q: uid });
    var p = j.rows.filter(function (r) { return r.uid === String(uid); })[0] || j.rows[0];
    if (!p) throw new Error('Игрок не найден');
    AD.sel = p;
    $('#adsel').innerHTML = adPlayerCard(p);
    $('#adsel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
};
ACTS.adAdd = function (v) { var i = $('#adamt'); i.value = (Number(i.value) || 0) + Number(v); };
function adChange(kind) {
  once(async function () {
    if (!AD.sel) return;
    var amount = Math.floor(Number($('#adamt').value));
    if (!(amount > 0)) throw new Error('Введите сумму больше нуля');
    var word = kind === 'admin_give' ? 'Начислить' : 'Списать';
    if (!(await askConfirm(word + ' ' + fmt(amount) + ' фишек: ' + AD.sel.name + '?'))) return;
    var j = await api(kind, { uid: AD.sel.uid, amount: amount });
    AD.sel.main = j.main;
    $('#adsel').innerHTML = adPlayerCard(AD.sel);
    toast('Готово. Баланс игрока: ' + fmt(j.main));
  });
}
ACTS.adGive = function () { adChange('admin_give'); };
ACTS.adTake = function () { adChange('admin_take'); };
ACTS.adDone = function (id) {
  once(async function () { await api('admin_order_done', { id: id }); SCREENS.admin.loadOrders(); });
};
