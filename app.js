/* 税策速查 · 税务政策速查包
 * 纯静态站点：数据来自 data.js（由政策库 / 实务问答整理生成）。
 */
(function () {
  'use strict';

  /* ========================= 可配置项 ========================= */
  var CONFIG = {
    sale: {
      // 上线售卖时改为 true：每个内容库免费查看前 freeLimit 条，其余锁定。
      enabled: false,
      freeLimit: 30,
      priceLabel: '9.9 元起',
      // 档位示例，可直接改价格与说明（9.9–99 元区间）。
      tiers: [
        { name: '速查版', price: '9.9', unit: '元', desc: '在线查看全部政策与问答，含后续小版本更新' },
        { name: '完整版', price: '29.9', unit: '元', desc: '在线查看 + 可打印的完整速查册' },
        { name: '题库版', price: '99', unit: '元', desc: '全部内容 + 分类练习清单 + 一年更新' }
      ],
      buyUrl: '',      // 例如支付链接，留空则展示收款码/联系方式
      qr: '',          // 收款码图片路径，例如 './assets/pay.png'
      contact: '',     // 例如 '微信：your-wechat'
      // 轻量前端解锁码，留空则不启用。正式售卖建议发放独立解锁版或接后端校验。
      accessCode: '',
      unlockedKey: 'taxkit:unlocked:v1'
    }
  };

  var DATA = window.TAX_DATA || { meta: {}, policies: [], scenarios: [] };
  var PAGE_SIZE = 20;
  var FAV_KEY = 'taxkit:favorites:v1';

  /* ========================= DOM ========================= */
  var $ = function (id) { return document.getElementById(id); };
  var cardsEl = $('cards');
  var emptyEl = $('empty');
  var emptyText = $('emptyText');
  var loadMore = $('loadMore');
  var loadNote = $('loadNote');
  var listTitle = $('listTitle');
  var listMeta = $('listMeta');
  var searchInput = $('searchInput');
  var sortSelect = $('sortSelect');
  var typeSeg = $('typeSeg');
  var catList = $('catList');
  var catBlock = $('catBlock');
  var sideNote = $('sideNote');
  var favCount = $('favCount');
  var favBtn = $('favBtn');
  var printBtn = $('printBtn');
  var aboutBtn = $('aboutBtn');
  var footAbout = $('footAbout');
  var buyBtn = $('buyBtn');
  var toastEl = $('toast');
  var aboutDialog = $('aboutDialog');
  var saleDialog = $('saleDialog');
  var saleBody = $('saleBody');
  var quickTags = $('quickTags');

  /* ========================= 状态 ========================= */
  var state = {
    type: 'policy',
    category: 'all',
    q: '',
    sort: 'default',
    limit: PAGE_SIZE,
    tokens: [],
    favorites: loadFavorites()
  };

  var TYPE_LABEL = { policy: '政策库', scenario: '实务问答', fav: '我的收藏' };

  /* ========================= 数据预处理 ========================= */
  function prepare(items, kind) {
    items.forEach(function (item, index) {
      item.kind = kind;
      item._idx = index;
      item._hay = (
        kind === 'policy'
          ? [item.title, item.docNo, item.issuer, item.taxType, item.summary, item.keywords.join(' '), item.effectiveDate, item.validUntil]
          : [item.question, item.answer, item.category, item.keywords.join(' ')]
      ).join(' ').toLowerCase();
    });
  }

  prepare(DATA.policies, 'policy');
  prepare(DATA.scenarios, 'scenario');

  // 清理已不存在于数据中的收藏
  (function pruneFavorites() {
    var valid = {};
    DATA.policies.concat(DATA.scenarios).forEach(function (item) { valid[item.id] = true; });
    var changed = false;
    state.favorites.forEach(function (id) {
      if (!valid[id]) {
        state.favorites.delete(id);
        changed = true;
      }
    });
    if (changed) saveFavorites();
  })();

  /* ========================= 收藏与解锁 ========================= */
  function loadFavorites() {
    try {
      var raw = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
      if (Array.isArray(raw)) {
        return new Set(raw.filter(function (id) { return typeof id === 'string'; }));
      }
    } catch (e) { /* ignore */ }
    return new Set();
  }

  function saveFavorites() {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(Array.from(state.favorites)));
    } catch (e) { /* ignore */ }
  }

  function isUnlocked() {
    if (!CONFIG.sale.enabled) return true;
    try {
      return localStorage.getItem(CONFIG.sale.unlockedKey) === '1';
    } catch (e) {
      return false;
    }
  }

  function isLocked(item) {
    if (isUnlocked()) return false;
    return item._idx >= CONFIG.sale.freeLimit;
  }

  /* ========================= 工具函数 ========================= */
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  }

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlight(text, tokens) {
    var safe = escapeHtml(text);
    if (!tokens || !tokens.length) return safe;
    var pattern = tokens
      .map(function (token) { return escapeRegExp(escapeHtml(token)); })
      .filter(Boolean)
      .sort(function (a, b) { return b.length - a.length; })
      .join('|');
    if (!pattern) return safe;
    try {
      return safe.replace(new RegExp('(' + pattern + ')', 'gi'), '<mark>$1</mark>');
    } catch (e) {
      return safe;
    }
  }

  function safeUrl(value) {
    var url = String(value || '').trim();
    return /^https?:\/\//i.test(url) ? url : '';
  }

  function dateKey(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
    return match ? match[1] + match[2] + match[3] : '';
  }

  var toastTimer = null;
  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1900);
  }

  /* ========================= 筛选与排序 ========================= */
  function sourceItems(type) {
    if (type === 'policy') return DATA.policies;
    if (type === 'scenario') return DATA.scenarios;
    return DATA.policies.concat(DATA.scenarios).filter(function (item) {
      return state.favorites.has(item.id);
    });
  }

  function currentItems() {
    var items = sourceItems(state.type);

    if (state.type !== 'fav' && state.category !== 'all') {
      var field = state.type === 'policy' ? 'taxType' : 'category';
      items = items.filter(function (item) { return item[field] === state.category; });
    }

    if (state.tokens.length) {
      items = items.filter(function (item) {
        return state.tokens.every(function (token) { return item._hay.indexOf(token) !== -1; });
      });
    }

    if (state.type === 'policy' && state.sort !== 'default') {
      items = items.slice().sort(compareItems);
    }

    return items;
  }

  function compareItems(a, b) {
    if (state.sort === 'title') {
      return a.title.localeCompare(b.title, 'zh-Hans-CN');
    }
    var da = dateKey(a.effectiveDate);
    var db = dateKey(b.effectiveDate);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return state.sort === 'date-desc' ? db.localeCompare(da) : da.localeCompare(db);
  }

  /* ========================= 卡片渲染 ========================= */
  function metaHtml(item) {
    if (item.kind !== 'policy') return '';
    var parts = [];
    if (item.docNo) parts.push(escapeHtml(item.docNo));
    if (item.issuer) parts.push(escapeHtml(item.issuer));
    if (item.effectiveDate) parts.push('施行 ' + escapeHtml(item.effectiveDate));
    if (item.validUntil) parts.push('有效期 ' + escapeHtml(item.validUntil));
    if (!parts.length) return '';
    return '<p class="card-meta">' + parts.join('<span class="sep">·</span>') + '</p>';
  }

  function keywordsHtml(item) {
    var list = (item.keywords || []).slice(0, 7);
    if (!list.length) return '';
    return '<div class="card-tags">' + list.map(function (keyword) {
      return '<span class="kw">' + escapeHtml(keyword) + '</span>';
    }).join('') + '</div>';
  }

  function lockHtml() {
    return '<div class="lock">' +
      '<div class="lock-inner">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path></svg>' +
      '<p>完整版内容</p>' +
      '<button type="button" class="btn btn-primary" data-act="buy">解锁完整版 ' + escapeHtml(CONFIG.sale.priceLabel) + '</button>' +
      '</div></div>';
  }

  function renderCard(item) {
    var isPolicy = item.kind === 'policy';
    var locked = isLocked(item);
    var favorite = state.favorites.has(item.id);
    var title = isPolicy ? item.title : item.question;
    var body = isPolicy ? item.summary : item.answer;
    var long = String(body || '').length > (isPolicy ? 80 : 110);
    var tagText = isPolicy ? item.taxType : item.category;
    var url = safeUrl(item.sourceUrl);

    var actions = locked ? '' :
      '<div class="card-actions">' +
      (long ? '<button type="button" class="act" data-act="expand">展开全文</button>' : '') +
      '<button type="button" class="act' + (favorite ? ' is-fav' : '') + '" data-act="fav">' + (favorite ? '已收藏' : '收藏') + '</button>' +
      '<button type="button" class="act" data-act="copy">复制</button>' +
      (url ? '<a class="act act-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>' : '') +
      '</div>';

    return '<article class="card' + (isPolicy ? '' : ' card-scenario') + (locked ? ' locked' : '') + '" data-id="' + escapeHtml(item.id) + '">' +
      (locked ? lockHtml() : '') +
      '<div class="card-head">' +
      (isPolicy ? '' : '<span class="qmark" aria-hidden="true">问</span>') +
      '<span class="tag ' + (isPolicy ? 'tag-red' : 'tag-green') + '">' + escapeHtml(tagText) + '</span>' +
      '<h3 class="card-title">' + highlight(title, state.tokens) + '</h3>' +
      '</div>' +
      metaHtml(item) +
      '<p class="excerpt">' + highlight(body, state.tokens) + '</p>' +
      keywordsHtml(item) +
      actions +
      '</article>';
  }

  /* ========================= 列表渲染 ========================= */
  function renderSidebar() {
    var counts = {
      policy: DATA.policies.length,
      scenario: DATA.scenarios.length,
      fav: state.favorites.size
    };

    Array.prototype.forEach.call(typeSeg.querySelectorAll('[data-type]'), function (btn) {
      var type = btn.getAttribute('data-type');
      var active = state.type === type;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      var badge = btn.querySelector('b');
      if (badge) badge.textContent = counts[type];
    });

    if (state.type === 'fav') {
      catBlock.hidden = true;
      sideNote.innerHTML = '<p>收藏保存在本机浏览器，换设备或清理浏览器数据后不会同步。点击卡片底部「收藏」即可添加。</p>';
    } else {
      catBlock.hidden = false;
      sideNote.innerHTML = '<p>全部内容均整理自财政部、国家税务总局、国务院等公开文件，每条附官方原文链接，便于核对。</p>';
      renderCategories();
    }
  }

  function renderCategories() {
    var field = state.type === 'policy' ? 'taxType' : 'category';
    var source = state.type === 'policy' ? DATA.policies : DATA.scenarios;
    var counts = {};
    source.forEach(function (item) {
      var key = item[field] || '其他';
      counts[key] = (counts[key] || 0) + 1;
    });

    var categories = Object.keys(counts).sort(function (a, b) {
      return counts[b] - counts[a] || a.localeCompare(b, 'zh-Hans-CN');
    });

    var html = '<button type="button" class="cat-item' + (state.category === 'all' ? ' active' : '') + '" data-cat="all"><span>全部</span><span class="num">' + source.length + '</span></button>';
    categories.forEach(function (category) {
      html += '<button type="button" class="cat-item' + (state.category === category ? ' active' : '') + '" data-cat="' + escapeHtml(category) + '"><span>' + escapeHtml(category) + '</span><span class="num">' + counts[category] + '</span></button>';
    });
    catList.innerHTML = html;
  }

  function renderList() {
    state.tokens = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);

    var items = currentItems();
    var shown = state.limit === Infinity ? items : items.slice(0, state.limit);

    cardsEl.innerHTML = shown.map(renderCard).join('');

    var isEmpty = items.length === 0;
    emptyEl.hidden = !isEmpty;
    if (isEmpty) {
      if (state.type === 'fav') {
        emptyText.textContent = '还没有收藏内容。点击卡片底部的「收藏」，下次打开仍会保留。';
      } else if (state.q) {
        emptyText.textContent = '没有找到与「' + state.q + '」相关的内容，换个关键词试试。';
      } else {
        emptyText.textContent = '这个分类下暂时没有内容。';
      }
    }

    loadMore.hidden = isEmpty || shown.length >= items.length;
    if (!isEmpty && shown.length < items.length) {
      loadNote.textContent = '已显示 ' + shown.length + ' / ' + items.length + ' 条';
    } else if (!isEmpty) {
      loadNote.textContent = '共 ' + items.length + ' 条';
    } else {
      loadNote.textContent = '';
    }

    listTitle.textContent = TYPE_LABEL[state.type] || '内容';
    var meta = [];
    if (state.type !== 'fav' && state.category !== 'all') meta.push(state.category);
    if (state.q) meta.push('搜索「' + state.q + '」');
    meta.push('共 ' + items.length + ' 条');
    if (!isEmpty && shown.length < items.length) meta.push('已显示 ' + shown.length + ' 条');
    listMeta.textContent = meta.join(' · ');

    favCount.textContent = state.favorites.size;
  }

  /* ========================= 交互 ========================= */
  function scrollToContent() {
    if (window.innerWidth <= 980) {
      var content = document.querySelector('.content');
      if (content) content.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function switchType(type) {
    state.type = type;
    state.category = 'all';
    state.limit = PAGE_SIZE;
    if (type !== 'policy') {
      state.sort = 'default';
      sortSelect.value = 'default';
    }
    sortSelect.disabled = type !== 'policy';
    renderSidebar();
    renderList();
    scrollToContent();
  }

  function toggleFavorite(id) {
    if (state.favorites.has(id)) {
      state.favorites.delete(id);
    } else {
      state.favorites.add(id);
    }
    saveFavorites();
    renderSidebar();
    renderList();
  }

  function itemText(item) {
    if (item.kind === 'policy') {
      return [
        '【' + item.title + '】',
        [item.docNo, item.issuer, item.effectiveDate ? '施行 ' + item.effectiveDate : '', item.validUntil ? '有效期 ' + item.validUntil : ''].filter(Boolean).join(' · '),
        '',
        item.summary,
        '',
        '来源：' + item.sourceUrl
      ].join('\n');
    }
    return ['【问】' + item.question, '', '【答】' + item.answer, '', '来源：' + item.sourceUrl].join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-9999px';
      document.body.appendChild(area);
      area.select();
      try {
        var ok = document.execCommand('copy');
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) {
        reject(e);
      } finally {
        document.body.removeChild(area);
      }
    });
  }

  function findItem(id) {
    for (var i = 0; i < DATA.policies.length; i++) {
      if (DATA.policies[i].id === id) return DATA.policies[i];
    }
    for (var j = 0; j < DATA.scenarios.length; j++) {
      if (DATA.scenarios[j].id === id) return DATA.scenarios[j];
    }
    return null;
  }

  function openDialog(dialog) {
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function closeDialog(dialog) {
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  }

  function renderSale() {
    var sale = CONFIG.sale;
    var html = sale.tiers.map(function (tier) {
      return '<div class="tier">' +
        '<div><div class="tier-name">' + escapeHtml(tier.name) + '</div>' +
        '<p class="tier-desc">' + escapeHtml(tier.desc) + '</p></div>' +
        '<div class="tier-price">¥' + escapeHtml(tier.price) + '<small>' + escapeHtml(tier.unit || '元') + '</small></div>' +
        '</div>';
    }).join('');

    html += '<div class="sale-note">每个内容库可免费查看前 ' + sale.freeLimit + ' 条，其余内容解锁后可见。</div>';

    if (sale.qr) {
      html += '<img class="sale-qr" src="' + escapeHtml(sale.qr) + '" alt="收款二维码">';
    }
    if (sale.contact) {
      html += '<div class="sale-note">联系方式：' + escapeHtml(sale.contact) + '</div>';
    }
    if (!sale.qr && !sale.contact && !sale.buyUrl) {
      html += '<div class="sale-note">购买入口尚未配置。请在 app.js 的 CONFIG.sale 中填写收款码、联系方式或购买链接。</div>';
    }

    if (sale.accessCode) {
      html += '<div class="sale-note"><div>已有解锁码</div>' +
        '<div class="unlock-row"><input id="unlockInput" type="text" autocomplete="off" placeholder="输入解锁码">' +
        '<button type="button" class="btn btn-outline" id="unlockBtn">解锁</button></div></div>';
    }

    if (sale.buyUrl) {
      html += '<div class="sale-actions"><a class="btn btn-primary" href="' + escapeHtml(sale.buyUrl) + '" target="_blank" rel="noopener noreferrer">前往购买</a></div>';
    }

    saleBody.innerHTML = html;
  }

  function tryUnlock() {
    var input = $('unlockInput');
    if (!input) return;
    if (input.value.trim() === CONFIG.sale.accessCode) {
      try {
        localStorage.setItem(CONFIG.sale.unlockedKey, '1');
      } catch (e) { /* ignore */ }
      closeDialog(saleDialog);
      renderList();
      toast('已解锁完整版');
    } else {
      toast('解锁码不正确');
    }
  }

  /* ========================= 初始化 ========================= */
  function applyMeta() {
    var meta = DATA.meta || {};
    var policyCount = DATA.policies.length;
    var scenarioCount = DATA.scenarios.length;

    $('heroPolicy').textContent = policyCount;
    $('heroScenario').textContent = scenarioCount;
    $('topCount').textContent = policyCount + ' 政策 · ' + scenarioCount + ' 问答';
    $('footCount').textContent = '已收录 ' + policyCount + ' 条政策要点、' + scenarioCount + ' 条实务问答，共 ' + (policyCount + scenarioCount) + ' 条。';
    $('footDate').textContent = meta.generatedAt || '—';
    buyBtn.hidden = !CONFIG.sale.enabled;

    if (!policyCount && !scenarioCount) {
      emptyEl.hidden = false;
      emptyText.textContent = '数据未加载：请确认 data.js 与 index.html 在同一目录。';
      loadMore.hidden = true;
    }
  }

  function bindEvents() {
    typeSeg.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-type]');
      if (btn) switchType(btn.getAttribute('data-type'));
    });

    catList.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-cat]');
      if (!btn) return;
      state.category = btn.getAttribute('data-cat');
      state.limit = PAGE_SIZE;
      renderSidebar();
      renderList();
      scrollToContent();
    });

    searchInput.addEventListener('input', function () {
      state.q = searchInput.value;
      state.limit = PAGE_SIZE;
      renderList();
    });

    quickTags.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-q]');
      if (!btn) return;
      searchInput.value = btn.getAttribute('data-q');
      state.q = searchInput.value;
      state.limit = PAGE_SIZE;
      renderList();
      searchInput.focus();
    });

    sortSelect.addEventListener('change', function () {
      state.sort = sortSelect.value;
      state.limit = PAGE_SIZE;
      renderList();
    });

    $('resetFilter').addEventListener('click', resetFilters);
    $('emptyReset').addEventListener('click', resetFilters);

    loadMore.addEventListener('click', function () {
      state.limit += PAGE_SIZE;
      renderList();
    });

    favBtn.addEventListener('click', function () { switchType('fav'); });
    printBtn.addEventListener('click', function () {
      state.limit = Infinity;
      renderList();
      toast('正在准备打印内容…');
      setTimeout(function () { window.print(); }, 80);
    });
    window.addEventListener('afterprint', function () {
      state.limit = PAGE_SIZE;
      renderList();
    });

    aboutBtn.addEventListener('click', function () { openDialog(aboutDialog); });
    footAbout.addEventListener('click', function () { openDialog(aboutDialog); });

    buyBtn.addEventListener('click', function () {
      renderSale();
      openDialog(saleDialog);
    });

    cardsEl.addEventListener('click', function (event) {
      var actionEl = event.target.closest('[data-act]');
      if (!actionEl) return;
      var card = actionEl.closest('.card');
      if (!card) return;
      var item = findItem(card.getAttribute('data-id'));
      if (!item) return;
      var action = actionEl.getAttribute('data-act');

      if (action === 'expand') {
        card.classList.toggle('expanded');
        actionEl.textContent = card.classList.contains('expanded') ? '收起' : '展开全文';
      } else if (action === 'fav') {
        toggleFavorite(item.id);
      } else if (action === 'copy') {
        copyText(itemText(item)).then(function () {
          actionEl.textContent = '已复制';
          toast('已复制到剪贴板');
          setTimeout(function () { actionEl.textContent = '复制'; }, 1600);
        }).catch(function () {
          toast('复制失败，请手动选择文字');
        });
      } else if (action === 'buy') {
        renderSale();
        openDialog(saleDialog);
      }
    });

    saleBody.addEventListener('click', function (event) {
      if (event.target && event.target.id === 'unlockBtn') tryUnlock();
    });
    saleBody.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && event.target && event.target.id === 'unlockInput') {
        event.preventDefault();
        tryUnlock();
      }
    });

    document.addEventListener('click', function (event) {
      var closeBtn = event.target.closest('[data-close]');
      if (closeBtn) {
        var dialog = closeBtn.closest('dialog');
        if (dialog) closeDialog(dialog);
        return;
      }
      if (event.target.tagName === 'DIALOG') {
        closeDialog(event.target);
      }
    });

    document.addEventListener('keydown', function (event) {
      var tag = (event.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || event.target.isContentEditable;
      if (event.key === '/' && !typing) {
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
      if (event.key === 'Escape' && document.activeElement === searchInput && searchInput.value) {
        searchInput.value = '';
        state.q = '';
        state.limit = PAGE_SIZE;
        renderList();
      }
    });
  }

  function resetFilters() {
    state.category = 'all';
    state.q = '';
    state.limit = PAGE_SIZE;
    searchInput.value = '';
    renderSidebar();
    renderList();
  }

  /* ========================= 启动 ========================= */
  applyMeta();
  bindEvents();
  sortSelect.disabled = state.type !== 'policy';
  renderSidebar();
  renderList();
})();
