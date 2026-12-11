/* 中南财大 · 学院资讯 — 纯静态 H5，所有筛选排序在浏览器里完成 */
(function () {
  'use strict';

  var DATA_URL = 'data/news.json';
  var PAGE = 20;
  // 自动加载到此数量后停下，改由「继续加载」按钮手动加载。
  // 目的是控制页面高度和 DOM 节点数：独立窗口（添加到主屏幕）退出时，
  // 系统要对整页做快照回收，页面越长那一下越慢。
  var MAX_AUTO = 60;
  var TEACHING = '教务部/本科生院';

  var state = {
    sites: [],
    items: [],
    fav: '',
    site: '',
    category: '',
    keyword: '',
    shown: 0,
    view: [],
    runId: ''
  };

  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function store(key, val) {
    try {
      if (val === undefined) return localStorage.getItem(key) || '';
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, val);
    } catch (e) { /* 隐私模式忽略 */ }
    return '';
  }

  function dayLabel(iso) {
    if (!iso) return '';
    var p = iso.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var diff = Math.round((today - d) / 86400000);
    if (diff === 0) return '今天';
    if (diff === 1) return '昨天';
    if (diff > 1 && diff < 7) return diff + '天前';
    return p[1] + '-' + p[2];
  }

  function timeLabel(iso) {
    if (!iso) return '尚未同步';
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    return m ? m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5] : iso;
  }

  function shortSite(name) {
    if (!name) return '';
    if (name.indexOf('教务部') >= 0) return '教务部';
    return name.replace(/学院$/, '');
  }

  /* ---------------- 排序权重 ---------------- */
  /* 顺序：我的学院 → 教务部/本科生院 → 校级组织 → 其余学院 */
  function rankMap() {
    var rank = {};
    var i = 0;
    var fav = state.fav;
    var sites = state.sites || [];
    var has = function (n) {
      return sites.some(function (s) { return s.name === n; });
    };
    if (fav && has(fav)) rank[fav] = i++;
    sites.filter(function (s) { return s.kind === 'dept'; }).forEach(function (s) {
      if (rank[s.name] === undefined) rank[s.name] = i++;
    });
    sites.filter(function (s) { return s.kind === 'org'; }).forEach(function (s) {
      if (rank[s.name] === undefined) rank[s.name] = i++;
    });
    sites.filter(function (s) { return (s.kind || 'college') === 'college'; }).forEach(function (s) {
      if (rank[s.name] === undefined) rank[s.name] = i++;
    });
    return rank;
  }

  /* ---------------- 数据 ---------------- */
  function load() {
    fetch(DATA_URL + '?v=' + Date.now(), { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        state.sites = data.sites || [];
        state.items = data.items || [];
        state.runId = data.run_id || '';
        $('updated').textContent = '更新于 ' + timeLabel(data.updated_at) +
          ' · 共 ' + state.items.length + ' 条';
        var badge = $('newBadge');
        var n = state.items.filter(function (x) { return x.run_id === state.runId; }).length;
        if (n > 0) {
          badge.textContent = n + ' 条新增';
          badge.hidden = false;
        }
        renderChips();
        apply();
        maybeOnboard();
        maybeShareHint();
      })
      .catch(function (err) {
        $('updated').textContent = '数据加载失败';
        $('list').innerHTML =
          '<div class="empty">读不到 <code>data/news.json</code><br>' +
          '本地直接双击打开 index.html 会被浏览器拦截，请用本地服务或部署后再访问。<br>' +
          '<span style="font-size:12px;color:#a3abb9">' + esc(err.message) + '</span></div>';
      });
  }

  /* ---------------- 筛选条 ---------------- */
  function renderChips() {
    var rank = rankMap();
    var seq = state.sites.map(function (s) { return s.name; })
      .sort(function (a, b) { return rank[a] - rank[b]; });

    var html = '<button class="chip' + (state.site === '' ? ' on' : '') + '" data-site="">全部</button>';
    seq.forEach(function (n) {
      html += '<button class="chip' + (state.site === n ? ' on' : '') + '" data-site="' + esc(n) + '">' +
        esc(shortSite(n)) + '</button>';
    });
    $('siteChips').innerHTML = html;

    var cats = [];
    state.items.forEach(function (it) {
      (it.categories || []).forEach(function (c) { if (cats.indexOf(c) < 0) cats.push(c); });
    });
    var CAT_ORDER = ['通知公告', '讲座学术', '招生招考', '就业实习', '竞赛评优', '党团人事'];
    cats.sort(function (a, b) {
      var ia = CAT_ORDER.indexOf(a), ib = CAT_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

    var ch = '<button class="chip sm' + (state.category === '' ? ' on' : '') + '" data-cat="">全部分类</button>';
    cats.forEach(function (c) {
      ch += '<button class="chip sm' + (state.category === c ? ' on' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
    });
    $('catChips').innerHTML = ch;
  }

  /* ---------------- 应用筛选 ---------------- */
  function apply() {
    var kw = state.keyword.trim();
    var rank = rankMap();
    var rows = state.items.filter(function (it) {
      if (state.site && it.site !== state.site) return false;
      if (state.category && (it.categories || []).indexOf(state.category) < 0) return false;
      if (kw && (it.title + (it.summary || '')).indexOf(kw) < 0) return false;
      return true;
    });

    rows.sort(function (a, b) {
      var ra = rank[a.site] === undefined ? 999 : rank[a.site];
      var rb = rank[b.site] === undefined ? 999 : rank[b.site];
      if (ra !== rb) return ra - rb;
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });

    state.view = rows;
    state.shown = 0;
    $('list').innerHTML = '';
    showMore(true);
  }

  function showMore(first) {
    var start = state.shown;
    var end = Math.min(start + PAGE, state.view.length);
    if (!first && start >= end) return;

    var html = '';
    var prevSite = start > 0 ? state.view[start - 1].site : '';
    for (var i = start; i < end; i++) {
      var it = state.view[i];
      var header = '';
      if (!state.site && it.site !== prevSite) {
        header = '<div class="group"><span class="group-bar"></span><span class="group-name">' + esc(it.site) + '</span>' +
          (state.fav && it.site === state.fav ? '<span class="group-tag">我的学院</span>' : '') + '</div>';
      }
      prevSite = it.site;

      var tags = (it.categories || []).map(function (c) { return '<span class="tag">' + esc(c) + '</span>'; }).join('');
      var isNew = state.runId && it.run_id === state.runId;

      html += header +
        '<button class="card" data-id="' + esc(it.id) + '">' +
          '<span class="card-meta">' +
            (isNew ? '<span class="badge-new">NEW</span>' : '') +
            '<span class="card-site">' + esc(it.site) + '</span>' +
            '<span class="card-date">' + esc(dayLabel(it.date)) + '</span>' +
          '</span>' +
          '<span class="card-title">' + esc(it.title) + '</span>' +
          (it.summary ? '<span class="card-sum">' + esc(it.summary) + '</span>' : '') +
          (tags ? '<span class="card-tags">' + tags + '</span>' : '') +
        '</button>';
    }

    $('list').insertAdjacentHTML('beforeend', html);
    state.shown = end;

    var footer = $('footer');
    var remain = state.view.length - state.shown;
    if (!state.view.length) {
      footer.textContent = '没有符合条件的消息';
      footer.className = 'footer';
    } else if (remain <= 0) {
      footer.textContent = '— 已经到底了 —';
      footer.className = 'footer';
    } else if (state.shown >= MAX_AUTO) {
      footer.className = 'footer footer-btn';
      footer.textContent = '继续加载（还有 ' + remain + ' 条）';
    } else {
      footer.textContent = '上滑加载更多';
      footer.className = 'footer';
    }
  }

  /* ---------------- 详情 ---------------- */
  function openDetail(id) {
    var it = null;
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === id) { it = state.items[i]; break; }
    }
    if (!it) return;

    var tags = (it.categories || []).map(function (c) { return '<span class="tag">' + esc(c) + '</span>'; }).join('');
    var isNew = state.runId && it.run_id === state.runId;

    $('detailBody').innerHTML =
      '<div class="d-card">' +
        '<div class="d-meta">' +
          (isNew ? '<span class="badge-new">NEW</span>' : '') +
          '<span class="card-site">' + esc(it.site) + '</span><span>·</span><span>' + esc(it.date) + '</span>' +
        '</div>' +
        '<h2 class="d-title">' + esc(it.title) + '</h2>' +
        (tags ? '<div class="d-tags">' + tags + '</div>' : '') +
        (it.summary ? '<div class="d-summary"><div class="d-summary-label">一句话摘要</div><p>' + esc(it.summary) + '</p></div>' : '') +
        (it.section && it.section !== '首页'
          ? '<div class="d-row"><span class="k">所属栏目</span><span class="v">' + esc(it.section) + '</span></div>' : '') +
        '<div class="d-row"><span class="k">原文链接</span><span class="v link">' + esc(it.url) + '</span></div>' +
      '</div>' +
      '<div class="d-actions">' +
        '<button class="btn ghost" id="btnCopy">复制链接</button>' +
        '<a class="btn primary" id="btnOpen" href="' + esc(it.url) + '" target="_blank" rel="noopener">打开原文</a>' +
      '</div>';

    $('btnCopy').addEventListener('click', function () {
      var done = function () { $('btnCopy').textContent = '已复制'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(it.url).then(done, done);
      } else {
        var ta = document.createElement('textarea');
        ta.value = it.url;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
        done();
      }
    });

    $('detailTitleBar').textContent = shortSite(it.site) + ' · 详情';
    openSheet($('detail'));
  }

  /* ---------------- 弹层 ---------------- */
  function openSheet(el) {
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('open'); });
    document.body.style.overflow = 'hidden';
  }

  function closeSheet(el) {
    el.classList.remove('open');
    document.body.style.overflow = '';
    setTimeout(function () { el.hidden = true; }, 260);
  }

  /* ---------------- 选学院 ---------------- */
  function maybeOnboard() {
    if (state.favFromUrl) return;   // 链接里带了学院（分享链接），直接生效
    if (!store('zuel_onboarded')) openPicker(true);
  }

  /* ---------------- 微信内分享引导 ---------------- */
  function isAddedToHome() {
    try {
      // iOS 添加到主屏幕后 navigator.standalone 为 true
      if (window.navigator.standalone) return true;
      // 安卓 PWA 独立窗口模式
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function maybeShareHint() {
    if (!/MicroMessenger/i.test(navigator.userAgent)) return;
    if (isAddedToHome()) return;          // 已经添加过，不再提示
    if (store('zuel_share_hint')) return; // 每个设备只提示一次
    var el = $('shareHint');
    if (!el) return;

    store('zuel_share_hint', '1');        // 一出现就记下，之后不再弹
    el.hidden = false;

    var hide = function () { el.hidden = true; };
    var close = $('shareClose');
    if (close) {
      close.addEventListener('click', function (e) {
        e.stopPropagation();
        hide();
      });
    }
    el.addEventListener('click', hide);
    setTimeout(hide, 6000);
  }

  function openPicker(isFirst) {
    // 只让用户选学院；教务部和校级组织固定排在后面
    var list = state.sites.filter(function (s) {
      return (s.kind || 'college') === 'college';
    });
    var html = '';
    list.forEach(function (s) {
      html += '<button class="pick' + (state.fav === s.name ? ' on' : '') + '" data-name="' + esc(s.name) + '">' +
        '<b>' + esc(s.name) + '</b><span>' + (s.count || 0) + ' 条</span></button>';
    });
    $('pickerGrid').innerHTML = html;
    $('pickerSkip').hidden = false;
    openSheet($('picker'));
    $('picker').dataset.first = isFirst ? '1' : '';
  }

  function choose(name) {
    state.fav = name || '';
    store('zuel_fav', state.fav);
    store('zuel_onboarded', '1');
    $('favName').textContent = state.fav || '未设置';
    closeSheet($('picker'));
    renderChips();
    apply();
  }

  /* ---------------- 事件 ---------------- */
  function bind() {
    $('siteChips').addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      state.site = b.dataset.site || '';
      renderChips();
      apply();
    });

    $('catChips').addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      state.category = b.dataset.cat || '';
      renderChips();
      apply();
    });

    var timer = null;
    $('q').addEventListener('input', function (e) {
      var v = e.target.value;
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.keyword = v;
        apply();
      }, 250);
    });

    $('list').addEventListener('click', function (e) {
      var c = e.target.closest('.card');
      if (c) openDetail(c.dataset.id);
    });

    $('detailClose').addEventListener('click', function () { closeSheet($('detail')); });

    $('favBar').addEventListener('click', function () { openPicker(false); });

    // 点更新时间可以手动刷新（微信里没有下拉刷新）
    $('updated').addEventListener('click', function () { location.reload(); });

    $('pickerGrid').addEventListener('click', function (e) {
      var b = e.target.closest('.pick');
      if (b) choose(b.dataset.name);
    });

    $('pickerSkip').addEventListener('click', function () { choose(''); });

    var io = new IntersectionObserver(function (entries) {
      // 到上限后不再自动加载，避免页面无限变长
      if (entries[0].isIntersecting && state.shown < MAX_AUTO) showMore(false);
    }, { rootMargin: '200px' });
    io.observe($('sentinel'));

    // 「继续加载」手动触发
    $('footer').addEventListener('click', function () {
      if (state.shown >= MAX_AUTO && state.shown < state.view.length) showMore(false);
    });
  }

  /* ---------------- 启动 ---------------- */
  function favFromUrl() {
    try {
      var m = String(location.search).match(/[?&]fav=([^&]+)/);
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) {
      return '';
    }
  }

  /* ---------------- 备用站点（按当前域名互指） ---------------- */
  function setMirror() {
    var el = document.getElementById('mirrorLink');
    if (!el) return;
    var host = String(location.hostname || '');
    if (host.indexOf('github.io') >= 0) {
      // 主站已有；Netlify 备用站已停更，不再推荐
      var row = el.parentElement;
      if (row) row.hidden = true;
    } else {
      el.href = 'https://helany-flly.github.io/zuel-news-pages/';
      el.textContent = 'helany-flly.github.io/zuel-news-pages';
    }
  }

  function init() {
    var uf = favFromUrl();
    if (uf) {
      // 分享链接里带了学院，直接当作用户选择
      state.fav = uf;
      state.favFromUrl = true;
      store('zuel_fav', uf);
      store('zuel_onboarded', '1');
    } else {
      state.fav = store('zuel_fav');
    }
    $('favName').textContent = state.fav || '未设置';
    setMirror();
    bind();
    load();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
