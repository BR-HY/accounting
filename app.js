(function () {
  "use strict";

  var EXPENSE_CATS = ["餐饮","买菜","水果","外卖","奶茶","零食","交通","出行","购物","日用","住房","娱乐","医疗","学习","社交","话费","其他"];
  var INCOME_CATS = ["工资","报销","理财","其他"];
  var ACCOUNTS = ["微信","支付宝","银行卡","信用卡","现金"];
  var CAT_ICON = {
    "餐饮":"i-bowl","外卖":"i-bowl","零食":"i-bowl",
    "买菜":"i-leaf","水果":"i-leaf",
    "奶茶":"i-cup",
    "交通":"i-car","出行":"i-car",
    "购物":"i-bag","日用":"i-bag",
    "住房":"i-house","娱乐":"i-music","医疗":"i-cross","学习":"i-book","社交":"i-people",
    "话费":"i-phone","工资":"i-wallet","报销":"i-wallet","理财":"i-wallet","其他":"i-tag"
  };

  var state = {
    view: "add",
    records: [],
    userId: null,
    userEmail: null,
    authMode: "login",
    entryType: "expense",
    category: "餐饮",
    account: "微信",
    weekOffset: 0,
    monthOffset: 0,
    homeScope: "year",
    homeYear: new Date().getFullYear(),
    queryText: "",
    queryType: "all",
    queryFrom: "",
    queryTo: "",
    queryLimit: 20,
    pendingDelete: null,
    lastAuto: null,
    editingId: null,
    realtimeReady: false
  };
  var cfg = window.APP_CONFIG || {};
  var sb = (window.supabase && cfg.supabaseUrl && cfg.supabaseAnonKey)
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true }
      })
    : null;

  function $(id) { return document.getElementById(id); }
  function money(n) {
    var v = Number(n) || 0;
    return v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function chartMoney(n) {
    var v = Number(n) || 0;
    return (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, "") || "0";
  }
  function todayStr(d) {
    var x = d || new Date();
    return x.getFullYear() + "-" + String(x.getMonth()+1).padStart(2,"0") + "-" + String(x.getDate()).padStart(2,"0");
  }
  function nowTime(d) {
    var x = d || new Date();
    return String(x.getHours()).padStart(2,"0") + ":" + String(x.getMinutes()).padStart(2,"0");
  }
  function parseDate(s) {
    var p = String(s || "").split("-");
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function dateKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
  }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function startOfWeek(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var w = (x.getDay() + 6) % 7;
    return addDays(x, -w);
  }
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.remove("show"); }, 2000);
  }

  function fallbackRecords() {
    var base = new Date();
    var rows = [
      [0,"expense",32.5,"08:15","餐饮","微信","早餐与咖啡"],
      [0,"expense",18,"12:30","餐饮","微信","公司附近午餐"],
      [1,"expense",46,"19:40","交通","支付宝","打车回家"],
      [1,"expense",68.8,"18:20","买菜","微信","超市采购"],
      [2,"expense",26,"15:10","奶茶","支付宝","下午茶"],
      [2,"expense",89,"18:00","外卖","美团","晚餐外卖"],
      [4,"income",1200,"11:00","报销","银行卡","差旅报销"],
      [5,"expense",198,"19:00","社交","微信","朋友聚餐"],
      [8,"expense",268,"16:20","学习","信用卡","买书与课程"],
      [10,"expense",580,"09:00","住房","银行卡","水电燃气"],
      [5,"income",9800,"09:00","工资","银行卡","当月工资"]
    ];
    return rows.map(function (r, i) {
      var d = addDays(base, -r[0]);
      return {
        id: "demo-" + i, user_id: "demo", entry_type: r[1], amount: r[2],
        occurred_on: dateKey(d), occurred_time: r[3], category: r[4],
        account: r[5], purpose: r[6], note: ""
      };
    });
  }

  function sum(list, type) {
    return list.reduce(function (acc, r) { return acc + (r.entry_type === type ? Number(r.amount) : 0); }, 0);
  }
  function byCategory(list, type) {
    var map = {};
    list.forEach(function (r) {
      if (r.entry_type !== type) return;
      map[r.category] = (map[r.category] || 0) + Number(r.amount);
    });
    return Object.keys(map).map(function (k) { return { name: k, value: map[k] }; })
      .sort(function (a, b) { return b.value - a.value; });
  }

  function renderHome() {
    var now = new Date();
    var isYear = state.homeScope === "year";
    var scopeRows = state.records.filter(function (r) {
      var d = String(r.occurred_on || "");
      return isYear ? d.slice(0, 4) === String(state.homeYear) : true;
    });
    var scopeName = isYear ? state.homeYear + "年" : "全部";

    document.querySelectorAll(".scope-switch button").forEach(function (b) {
      var on = b.dataset.scope === state.homeScope;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("homeYearNav").style.display = isYear ? "" : "none";
    $("homeYearLabel").textContent = scopeName;
    $("homeBalanceLabel").textContent = scopeName + "结余";
    $("homeMonthPill").textContent = scopeName;

    var inc = sum(scopeRows, "income"), exp = sum(scopeRows, "expense");
    $("homeBalance").innerHTML = '<span class="currency">¥</span>' + money(inc - exp);
    $("homeBalanceSub").textContent = scopeName + "共 " + scopeRows.length + " 笔记录";
    $("homeIncome").textContent = "+¥" + money(inc);
    $("homeExpense").textContent = "−¥" + money(exp);

    // 趋势：年数据看 12 个月，总数据看各年份
    var bars = [], trendLabel = "";
    if (isYear) {
      for (var m = 0; m < 12; m++) {
        var prefix = state.homeYear + "-" + String(m + 1).padStart(2, "0");
        var mr = scopeRows.filter(function (r) { return String(r.occurred_on).slice(0, 7) === prefix; });
        bars.push({ di: sum(mr, "income"), de: sum(mr, "expense"), label: (m + 1) + "月" });
      }
      trendLabel = state.homeYear + "年按月收支";
    } else {
      var yearMap = {};
      scopeRows.forEach(function (r) {
        var y = String(r.occurred_on || "").slice(0, 4) || "未知";
        if (!yearMap[y]) yearMap[y] = [];
        yearMap[y].push(r);
      });
      bars = Object.keys(yearMap).sort().map(function (y) {
        return { di: sum(yearMap[y], "income"), de: sum(yearMap[y], "expense"), label: y + "年" };
      });
      trendLabel = "按年收支";
    }
    var max = Math.max(1, Math.max.apply(null, bars.map(function (t) { return Math.max(t.di, t.de); })));
    $("homeTrend").innerHTML = bars.length ? bars.map(function (t) {
      return '<span class="bar" title="' + escapeHtml(t.label) + '"><i class="bi" style="height:' + Math.max(2, Math.round(t.di/max*16)) + 'px"></i>' +
             '<i class="bo" style="height:' + Math.max(2, Math.round(t.de/max*16)) + 'px"></i></span>';
    }).join("") : '<span class="bar"><i class="bo" style="height:2px"></i></span>';
    $("homeTrendLabel").textContent = bars.length ? trendLabel : "";

    // 查询：在当前统计范围内按关键词、类型、日期区间筛选
    var q = state.queryText.trim().toLowerCase();
    var hasQuery = !!q || state.queryType !== "all" || !!state.queryFrom || !!state.queryTo;
    var filtered = scopeRows.filter(function (r) {
      if (state.queryType !== "all" && r.entry_type !== state.queryType) return false;
      var d = String(r.occurred_on || "");
      if (state.queryFrom && d < state.queryFrom) return false;
      if (state.queryTo && d > state.queryTo) return false;
      if (q) {
        var hay = [r.purpose, r.category, r.account, r.note, r.amount, d].join(" ").toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) {
      var ka = String(a.occurred_on) + " " + String(a.occurred_time || "");
      var kb = String(b.occurred_on) + " " + String(b.occurred_time || "");
      return kb.localeCompare(ka);
    });

    $("queryClearBtn").classList.toggle("show", !!q);
    $("homeListTitle").textContent = hasQuery ? "查询结果" : "最近记录";
    $("homeRecordCount").textContent = filtered.length + " 笔";
    $("homeQuerySummary").textContent = hasQuery
      ? "命中收入 ¥" + money(sum(filtered, "income")) + " · 支出 ¥" + money(sum(filtered, "expense"))
      : "";

    var shown = hasQuery ? filtered.slice(0, state.queryLimit) : filtered;
    var groups = {}, order = [];
    shown.forEach(function (r) {
      var k = r.occurred_on;
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(r);
    });
    if (!hasQuery) order = order.slice(0, 8);
    $("homeMoreBtn").style.display = (hasQuery && filtered.length > state.queryLimit) ? "block" : "none";

    if (!order.length) {
      $("homeRecords").innerHTML = hasQuery
        ? '<div class="empty">没有符合条件的记录。<br>试试调整关键词或日期范围。</div>'
        : '<div class="empty">' + scopeName + '还没有记录。<br>点「记账」，一句话就能入账。</div>';
      return;
    }
    $("homeRecords").innerHTML = order.map(function (k) {
      var list = groups[k], d = parseDate(k);
      var dayExp = sum(list, "expense"), dayInc = sum(list, "income");
      var dayLabel = k === dateKey(now) ? "今天" : (k === dateKey(addDays(now,-1)) ? "昨天" : (d.getMonth()+1) + "月" + d.getDate() + "日");
      var dateTail = k.slice(0, 4) === String(now.getFullYear()) ? k.slice(5) : k;
      var subtotal = "支出 ¥" + money(dayExp) + (dayInc ? " · 收入 ¥" + money(dayInc) : "");
      return '<div class="day-group"><div class="day-head"><span>' + dayLabel + ' · ' + dateTail + '</span><span class="num">' + subtotal + '</span></div>' +
        list.map(function (r) {
          var sign = r.entry_type === "income" ? "+" : "−";
          return '<button class="record-row" type="button" data-id="' + r.id + '">' +
            '<span class="rec-icon"><svg><use href="#' + (CAT_ICON[r.category] || "i-tag") + '"/></svg></span>' +
            '<span class="rec-body"><span class="rec-purpose">' + escapeHtml(r.purpose || r.category) + '</span>' +
            '<span class="rec-meta">' + escapeHtml(r.category) + ' · ' + escapeHtml(r.account || "未指定") + ' · ' + escapeHtml(r.occurred_time || "") + '</span></span>' +
            '<span class="rec-amount num ' + r.entry_type + '">' + sign + '¥' + money(r.amount) + '</span></button>';
        }).join("") + '</div>';
    }).join("");
  }

  // ===== 与云端 app.js 完全一致的一句话识别规则 =====
  var CATEGORY_KEYWORDS = [
    { category: "餐饮", words: ["早餐", "午餐", "午饭", "晚餐", "晚饭", "吃", "饭", "火锅", "咖啡", "饮料", "零食"] },
    { category: "水果", words: ["苹果", "梨", "桃", "李子", "杏", "樱桃", "枣", "石榴", "柿子", "无花果", "山楂","草莓", "蓝莓", "树莓", "桑葚", "葡萄", "提子", "猕猴桃", "圣女果", "杨梅","橙子", "橘子", "柚子", "柠檬", "沃柑", "耙耙柑", "丑橘", "砂糖橘", "蜜橘", "金桔","西瓜", "甜瓜", "哈密瓜", "香瓜", "白兰瓜", "羊角蜜", "伊丽莎白瓜","香蕉", "芒果", "菠萝", "荔枝", "龙眼", "木瓜", "椰子", "菠萝蜜"] },
    { category: "买菜", words: [
      "买菜", "菜市场", "蔬菜", "青菜", "白菜", "小白菜", "大白菜", "娃娃菜", "包菜", "卷心菜", "圆白菜", "紫甘蓝", "油菜", "菠菜", "生菜", "油麦菜", "空心菜", "苋菜", "韭菜", "芹菜", "香菜", "茼蒿", "芥菜", "菜心", "菜花", "花菜", "西兰花", "蒜苔", "蒜苗", "葱", "姜", "蒜", "洋葱",
      "土豆", "马铃薯", "红薯", "地瓜", "紫薯", "白萝卜", "萝卜", "胡萝卜", "山药", "莲藕", "藕", "芋头", "莴笋", "芦笋", "竹笋", "春笋", "冬笋", "茭白", "西红柿", "番茄", "黄瓜", "冬瓜", "南瓜", "丝瓜", "苦瓜", "西葫芦", "茄子", "青椒", "尖椒", "辣椒", "甜椒", "彩椒", "玉米",
      "豆角", "四季豆", "豇豆", "豌豆", "毛豆", "芸豆", "荷兰豆", "黄豆", "红豆", "黑豆", "绿豆", "花生豆", "花生", "蘑菇", "香菇", "金针菇", "平菇", "杏鲍菇", "口蘑", "木耳", "银耳", "菌菇", "豆芽", "豆腐", "豆皮", "豆干", "腐竹", "豆浆", "千张",
      "猪肉", "牛肉", "羊肉", "鸡肉", "鸭肉", "鹅肉", "排骨", "五花肉", "里脊", "肉末", "瘦肉", "鸡翅", "鸡腿", "鸡胸", "鸡爪", "鸭血", "猪蹄", "猪肝", "猪肚", "培根", "火腿", "香肠", "火锅丸子", "鱼肉", "鲜鱼", "鱼片", "鱼块", "带鱼", "鲈鱼", "鲫鱼", "鲤鱼", "草鱼", "三文鱼", "大虾", "鲜虾", "虾仁", "基围虾", "小龙虾", "螃蟹", "海鲜", "鱿鱼", "蛤蜊", "生蚝", "鸡蛋", "鸭蛋", "鹌鹑蛋",
      "大米", "糯米", "糙米", "小米", "面粉", "面条", "挂面", "手抓饼", "馒头", "花卷", "包子", "饺子", "馄饨", "汤圆", "方便面", "豆沙包", "年糕", "食用油", "花生油", "菜籽油", "橄榄油", "香油", "酱油", "生抽", "老抽", "醋", "蚝油", "料酒", "盐", "白糖", "冰糖", "鸡精", "味精", "花椒", "八角", "豆瓣酱", "番茄酱", "沙拉酱", "辣椒酱"
    ] },
    { category: "话费", words: ["充话费", "话费"] },
    { category: "出行", words: ["高铁", "火车票", "车票", "打车"] },
    { category: "奶茶", words: ["奶茶", "珍珠", "奶盖", "茶饮", "果茶", "喜茶", "COCO", "贡茶", "一点点"] },
    { category: "外卖", words: ["外卖", "饿了么", "美团", "外送", "送餐", "点餐"] },
    { category: "交通", words: ["地铁", "公交", "高铁", "火车", "打车", "滴滴", "机票", "停车", "加油", "过路费"] },
    { category: "学习", words: ["买书", "书", "课程", "学费", "培训", "文具", "笔记本"] },
    { category: "住房", words: ["房租", "租房", "水电", "物业", "燃气", "宽带"] },
    { category: "日用", words: ["超市", "纸巾", "洗发水", "牙膏", "日用品", "生活用品"] },
    { category: "娱乐", words: ["电影", "游戏", "ktv", "演出", "门票", "旅游", "旅行"] },
    { category: "医疗", words: ["医院", "药", "挂号", "体检", "诊所"] },
    { category: "社交", words: ["请客", "聚餐", "礼物", "红包", "客户", "同事"] },
    { category: "工资", words: ["工资", "薪资", "薪水", "奖金", "津贴"] },
    { category: "报销", words: ["报销", "退款", "返现", "退回"] },
    { category: "理财", words: ["收益", "理财", "基金", "利息", "分红"] },
    { category: "购物", words: ["买", "购物", "衣服", "鞋", "包", "耳机", "手机", "电脑", "数码"] }
  ];
  var INCOME_KEYWORDS = ["收入", "赚了", "收到", "工资", "薪水", "奖金", "报销", "退款", "返现", "转入", "入账", "收益"];
  var EXPENSE_KEYWORDS = ["花了", "用了", "支出", "付了", "支付", "买了", "买", "交了", "消费", "请客", "转出"];

  function normalizeText(text) {
    return text
      .replace(/[，。；]/g, " ")
      .replace(/[：]/g, ":")
      .replace(/[（(]/g, " ")
      .replace(/[）)]/g, " ")
      .replace(/[￥¥]/g, "¥")
      .replace(/\s+/g, " ")
      .trim();
  }
  function inferType(text) {
    if (INCOME_KEYWORDS.some(function (word) { return text.indexOf(word) >= 0; })) return "income";
    if (EXPENSE_KEYWORDS.some(function (word) { return text.indexOf(word) >= 0; })) return "expense";
    return "expense";
  }
  function extractAmount(text) {
    var explicitPatterns = [
      /([0-9]+(?:\.[0-9]{1,2})?)\s*(?:元|块钱|块|人民币)/i,
      /(?:花了|用了|支出|付了|支付|买了|消费|交了|收入|赚了|收到|报销|退款|转入|转出)\s*([0-9]+(?:\.[0-9]{1,2})?)/i,
      /¥\s*([0-9]+(?:\.[0-9]{1,2})?)/i
    ];
    for (var index = 0; index < explicitPatterns.length; index += 1) {
      var match = text.match(explicitPatterns[index]);
      if (match) return { amount: Number(match[1]), matchText: match[0] };
    }
    var matches = Array.from(text.matchAll(/\d+(?:\.\d{1,2})?/g));
    var candidates = matches.map(function (m) {
      var token = m[0];
      var pos = m.index || 0;
      var prev = text[pos - 1] || "";
      var next = text[pos + token.length] || "";
      var nearCurrency = /(元|块|¥)/.test(text.slice(pos, pos + token.length + 2));
      var looksLikeDateOrTime = ["年", "月", "日", "号", ":", "点"].indexOf(next) >= 0 || ["年", "月", ":"].indexOf(prev) >= 0;
      return {
        amount: Number(token),
        matchText: token,
        score: (nearCurrency ? 3 : 0) + (looksLikeDateOrTime ? -5 : 0) + (Number(token) >= 1 ? 1 : 0)
      };
    }).filter(function (c) { return c.score > 0; }).sort(function (a, b) {
      return b.score - a.score || b.amount - a.amount;
    });
    return candidates[0] || { amount: null, matchText: "" };
  }
  function resolveWeekdayDate(prefix, weekdayText, now) {
    var weekdayMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
    var target = weekdayMap[weekdayText];
    var date = new Date(now);
    var current = date.getDay();
    var diff = target - current;
    if (prefix === "上周") diff -= 7;
    else if (prefix === "这周" || prefix === "本周") { if (diff > 0) diff -= 7; }
    date.setDate(date.getDate() + diff);
    return date;
  }
  function extractDateTime(text) {
    var now = new Date();
    var workingDate = new Date(now);
    var dateText = "";
    var timeText = "";
    var fullDateMatch = text.match(/(\d{4})[年/-](\d{1,2})[月/-](\d{1,2})日?/);
    var monthDateMatch = text.match(/(\d{1,2})[月/-](\d{1,2})日?/);
    var relativeDayMap = [
      { token: "今天", offset: 0 }, { token: "昨日", offset: -1 },
      { token: "昨天", offset: -1 }, { token: "前天", offset: -2 }, { token: "明天", offset: 1 }
    ];
    if (fullDateMatch) {
      workingDate = new Date(Number(fullDateMatch[1]), Number(fullDateMatch[2]) - 1, Number(fullDateMatch[3]));
      dateText = fullDateMatch[0];
    } else if (monthDateMatch) {
      workingDate = new Date(now.getFullYear(), Number(monthDateMatch[1]) - 1, Number(monthDateMatch[2]));
      dateText = monthDateMatch[0];
    } else {
      var relativeDay = relativeDayMap.find(function (item) { return text.indexOf(item.token) >= 0; });
      if (relativeDay) {
        workingDate.setDate(now.getDate() + relativeDay.offset);
        dateText = relativeDay.token;
      } else {
        var weekMatch = text.match(/(上周|这周|本周)?([一二三四五六日天])(?:上午|中午|下午|晚上)?/);
        if (weekMatch && weekMatch[0].indexOf("周") >= 0) {
          workingDate = resolveWeekdayDate(weekMatch[1] || "这周", weekMatch[2], now);
          dateText = weekMatch[0];
        }
      }
    }
    var clockMatch = text.match(/(凌晨|早上|上午|中午|下午|晚上)?\s*(\d{1,2})(?:[:点时](\d{1,2}))?(半)?(?:分)?/);
    if (clockMatch && /[:点时]|半/.test(clockMatch[0])) {
      var hour = Number(clockMatch[2]);
      var minute = clockMatch[4] ? 30 : Number(clockMatch[3] || 0);
      var period = clockMatch[1] || "";
      if ((period === "下午" || period === "晚上") && hour < 12) hour += 12;
      if (period === "中午" && hour < 11) hour += 12;
      if (period === "凌晨" && hour === 12) hour = 0;
      workingDate.setHours(hour, minute, 0, 0);
      timeText = clockMatch[0];
    } else {
      workingDate.setHours(now.getHours(), now.getMinutes(), 0, 0);
    }
    return {
      date: todayStr(workingDate),
      time: nowTime(workingDate),
      dateText: dateText,
      timeText: timeText
    };
  }
  var RULE_KEY = "cloudledger_category_rules";
  var ruleMem = null;
  var RULE_STOPWORDS = [
    "今天","昨天","昨日","前天","明天","上周","这周","本周",
    "上午","中午","下午","晚上","早上","凌晨",
    "花了","用了","支出","付了","支付","买了","消费","交了","收入","赚了","收到","报销","退款","转入","转出",
    "一共","总共","块钱","人民币","未命名记录"
  ];

  function loadCategoryRules() {
    if (ruleMem) return ruleMem;
    try {
      var arr = JSON.parse(localStorage.getItem(RULE_KEY) || "[]");
      ruleMem = Array.isArray(arr) ? arr : [];
    } catch (_e) { ruleMem = []; }
    return ruleMem;
  }
  function saveCategoryRules(rules) {
    ruleMem = rules;
    try { localStorage.setItem(RULE_KEY, JSON.stringify(rules)); } catch (_e) {}
  }
  function extractRuleKeywords(rawText, purpose) {
    var text = String(rawText || "");
    var out = [];
    function push(w) {
      w = String(w || "").trim();
      if (w.length < 2 || w.length > 14) return;
      if (RULE_STOPWORDS.indexOf(w) >= 0) return;
      if (/^\d+(?:\.\d+)?$/.test(w)) return;
      if (out.indexOf(w) < 0) out.push(w);
    }
    push(String(purpose || "").replace(/^(买了|买|吃了|吃|喝了|喝|点了|充了|交了|花了|付了|支付)/, "").trim());
    CATEGORY_KEYWORDS.forEach(function (item) {
      item.words.forEach(function (w) {
        if (w.length >= 2 && text.indexOf(w) >= 0) push(w);
      });
    });
    return out;
  }
  function learnCategoryRule(autoInfo, chosenCategory) {
    if (!autoInfo || !chosenCategory || autoInfo.category === chosenCategory) return null;
    var kw = extractRuleKeywords(autoInfo.rawText, autoInfo.purpose)[0];
    if (!kw) return null;
    var rules = loadCategoryRules();
    var existing = rules.find(function (r) { return r.keyword === kw; });
    if (existing) {
      existing.category = chosenCategory;
      existing.updatedAt = Date.now();
    } else {
      rules.push({ keyword: kw, category: chosenCategory, updatedAt: Date.now() });
    }
    saveCategoryRules(rules);
    renderRuleCount();
    return { keyword: kw, category: chosenCategory };
  }

  function inferCategory(text, type) {
    var rules = loadCategoryRules().slice().sort(function (a, b) {
      return String(b.keyword || "").length - String(a.keyword || "").length || (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    for (var r = 0; r < rules.length; r += 1) {
      if (rules[r].keyword && text.indexOf(rules[r].keyword) >= 0) return rules[r].category;
    }
    if (type === "income" && text.indexOf("工资") >= 0) return "工资";
    if (type === "income" && /(报销|退款|返现)/.test(text)) return "报销";
    for (var index = 0; index < CATEGORY_KEYWORDS.length; index += 1) {
      var item = CATEGORY_KEYWORDS[index];
      if (item.words.some(function (word) { return text.toLowerCase().indexOf(word) >= 0; })) return item.category;
    }
    return "其他";
  }
  function extractPurpose(text, tokens) {
    var cleaned = text;
    [tokens.amountText, tokens.dateText, tokens.timeText].forEach(function (token) {
      if (token) cleaned = cleaned.replace(token, " ");
    });
    cleaned = cleaned
      .replace(/(今天|昨天|前天|明天|上周|这周|本周|上午|中午|下午|晚上|凌晨|早上)/g, " ")
      .replace(/(花了|用了|支出|付了|支付|买了|消费|交了|收入|赚了|收到|报销|退款|转入|转出|一共|总共)/g, " ")
      .replace(/(元|块钱|块|人民币|¥)/g, " ")
      .replace(/\d+(?:\.\d{1,2})?/g, " ")
      .replace(/[,:]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    cleaned = cleaned.replace(/^[在把给跟和请]+/, "").trim();
    return cleaned || "未命名记录";
  }
  function parseNaturalLanguageEntry(rawText) {
    var normalizedText = normalizeText(rawText);
    var type = inferType(normalizedText);
    var amountInfo = extractAmount(normalizedText);
    var dateInfo = extractDateTime(normalizedText);
    var category = inferCategory(normalizedText, type);
    var purpose = extractPurpose(normalizedText, {
      amountText: amountInfo.matchText,
      dateText: dateInfo.dateText,
      timeText: dateInfo.timeText
    });
    return {
      type: type, amount: amountInfo.amount, category: category, purpose: purpose,
      note: rawText, date: dateInfo.date, time: dateInfo.time
    };
  }

  function setAnalyzeStatus(msg, kind) {
    var el = $("analyzeStatus");
    el.textContent = msg;
    el.className = "analyze-status" + (msg ? " show " + (kind || "ok") : "");
  }

  function buildAnnotations(rawText, parsed) {
    var found = [];
    function add(start, end, kind, label, priority) {
      if (start < 0 || end <= start) return;
      found.push({ start: start, end: end, kind: kind, label: label, priority: priority });
    }

    // 金额：按云端同样的显式模式，只框数字部分
    if (parsed.amount != null) {
      var amountPatterns = [
        /([0-9]+(?:\.[0-9]{1,2})?)\s*(?:元|块钱|块|人民币)/gi,
        /(?:花了|用了|支出|付了|支付|买了|消费|交了|收入|赚了|收到|报销|退款|转入|转出)\s*([0-9]+(?:\.[0-9]{1,2})?)/gi,
        /¥\s*([0-9]+(?:\.[0-9]{1,2})?)/gi
      ];
      var amountSpan = null;
      amountPatterns.forEach(function (re) {
        if (amountSpan) return;
        var matches = Array.from(rawText.matchAll(re));
        for (var i = 0; i < matches.length; i += 1) {
          if (Number(matches[i][1]) === Number(parsed.amount)) {
            var pos = matches[i].index + matches[i][0].indexOf(matches[i][1]);
            amountSpan = { start: pos, end: pos + matches[i][1].length };
            break;
          }
        }
      });
      if (!amountSpan) {
        var nums = Array.from(rawText.matchAll(/\d+(?:\.\d{1,2})?/g));
        for (var j = 0; j < nums.length; j += 1) {
          if (Number(nums[j][0]) === Number(parsed.amount)) {
            amountSpan = { start: nums[j].index, end: nums[j].index + nums[j][0].length };
            break;
          }
        }
      }
      if (amountSpan) add(amountSpan.start, amountSpan.end, "amount", "金额", 4);
    }

    // 时间：日期、相对日、星期与时段词
    var timeRe = /(今天|昨天|昨日|前天|明天|\d{4}[年/-]\d{1,2}[月/-]\d{1,2}日?|\d{1,2}[月/-]\d{1,2}日?|(?:上周|这周|本周)[一二三四五六日天]|周[一二三四五六日天]|上午|中午|下午|晚上|早上|凌晨|\d{1,2}[:点时]\d{1,2}(?:半|分)?|\d{1,2}点半)/g;
    Array.from(rawText.matchAll(timeRe)).forEach(function (m) {
      add(m.index, m.index + m[0].length, "time", "时间", 3);
    });

    // 用途：多段时取信息量最大的一段，避免把「花」这类动词框进去
    if (parsed.purpose && parsed.purpose !== "未命名记录") {
      var parts = parsed.purpose.split(/\s+/).filter(Boolean);
      var purposeText = parts.sort(function (a, b) { return b.length - a.length; })[0] || parsed.purpose;
      var p = rawText.indexOf(purposeText);
      if (p >= 0) add(p, p + purposeText.length, "purpose", "用途", 2);
    }

    // 分类命中词（不与更高优先级片段重叠）
    for (var c = 0; c < CATEGORY_KEYWORDS.length; c += 1) {
      var hit = CATEGORY_KEYWORDS[c].words.find(function (w) { return rawText.toLowerCase().indexOf(w.toLowerCase()) >= 0; });
      if (hit) {
        var ci = rawText.toLowerCase().indexOf(hit.toLowerCase());
        add(ci, ci + hit.length, "category", "分类", 1);
        break;
      }
    }

    // 同类相邻片段合并（如「昨天 中午」）
    found.sort(function (a, b) { return a.start - b.start || b.priority - a.priority; });
    var merged = [];
    found.forEach(function (s) {
      var prev = merged[merged.length - 1];
      if (prev && prev.kind === s.kind && s.start <= prev.end + 2) {
        prev.end = Math.max(prev.end, s.end);
      } else {
        merged.push({ start: s.start, end: s.end, kind: s.kind, label: s.label, priority: s.priority });
      }
    });

    // 去重叠：按优先级高者优先
    merged.sort(function (a, b) { return b.priority - a.priority || a.start - b.start; });
    var kept = [];
    merged.forEach(function (s) {
      if (!kept.some(function (k) { return s.start < k.end && k.start < s.end; })) kept.push(s);
    });
    return kept.sort(function (a, b) { return a.start - b.start; });
  }

  function renderAnnotations(rawText, parsed) {
    var el = $("annotated");
    var spans = buildAnnotations(rawText, parsed);
    if (!spans.length) { el.classList.remove("show"); el.innerHTML = ""; return; }
    var html = "", cursor = 0;
    spans.forEach(function (s) {
      if (s.start > cursor) html += '<span class="ann-text">' + escapeHtml(rawText.slice(cursor, s.start)) + '</span>';
      var cls = "ann ann-" + s.kind + (s.kind === "amount" && parsed.type === "income" ? " income" : "");
      html += '<span class="' + cls + '"><span class="ann-word">' + escapeHtml(rawText.slice(s.start, s.end)) +
        '</span><span class="ann-label">' + s.label + '</span></span>';
      cursor = s.end;
    });
    if (cursor < rawText.length) html += '<span class="ann-text">' + escapeHtml(rawText.slice(cursor)) + '</span>';
    var catIcon = CAT_ICON[parsed.category] || "i-tag";
    var amountText = parsed.amount != null ? "¥" + money(parsed.amount) : "未识别";
    html += '<div class="ann-fields">' +
      '<span class="ann-field category"><svg><use href="#' + catIcon + '"/></svg><span class="k">分类</span><span class="v">' + escapeHtml(parsed.category) + '</span></span>' +
      '<span class="ann-field purpose"><span class="k">用途</span><span class="v">' + escapeHtml(parsed.purpose || "未命名") + '</span></span>' +
      '<span class="ann-field amount' + (parsed.type === "income" ? " income" : "") + '"><span class="k">金额</span><span class="v num">' + amountText + '</span></span>' +
      '</div>';
    el.innerHTML = html;
    el.classList.add("show");
  }

  function handleAnalyze() {
    var rawText = String($("quickInput").value || "").trim();
    if (!rawText) {
      $("annotated").classList.remove("show");
      setAnalyzeStatus("先输入一句话，再自动识别。", "warn");
      return;
    }
    var parsed = parseNaturalLanguageEntry(rawText);
    state.lastAuto = { rawText: rawText, category: parsed.category, purpose: parsed.purpose };
    state.entryType = parsed.type;
    $("amountInput").value = parsed.amount != null ? parsed.amount : "";
    $("dateInput").value = parsed.date;
    $("timeInput").value = parsed.time;
    state.category = parsed.category;
    $("purposeInput").value = parsed.purpose;
    $("noteInput").value = parsed.note;
    renderAdd();
    renderAnnotations(rawText, parsed);
    if (!parsed.amount) {
      setAnalyzeStatus("已识别大部分字段，但金额没有识别出来，请手动补一下。", "warn");
      $("amountInput").focus();
      return;
    }
    setAnalyzeStatus("已填入下方表单，可直接保存或继续微调。", "ok");
  }

  function renderAdd() {
    var cats = state.entryType === "expense" ? EXPENSE_CATS : INCOME_CATS;
    if (cats.indexOf(state.category) < 0) state.category = cats[0];
    $("amountLabel").textContent = state.entryType === "expense" ? "支出金额" : "收入金额";
    document.querySelectorAll("#view-add .segment button").forEach(function (b) {
      var on = b.dataset.type === state.entryType;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("catGrid").innerHTML = cats.map(function (c) {
      return '<button class="cat' + (c === state.category ? " active" : "") + '" type="button" data-cat="' + c + '">' +
        '<svg><use href="#' + (CAT_ICON[c] || "i-tag") + '"/></svg><span>' + c + '</span></button>';
    }).join("");
    $("accountRow").innerHTML = ACCOUNTS.map(function (a) {
      return '<button class="chip' + (a === state.account ? " active" : "") + '" type="button" data-account="' + a + '">' + a + '</button>';
    }).join("");
  }

  function renderChart(el, items, labels) {
    var max = Math.max(1, Math.max.apply(null, items.map(function (x) { return Math.max(x.inc, x.exp); })));
    $(el).innerHTML = items.map(function (x, idx) {
      var bars = "";
      if (x.inc > 0) bars += '<span class="bar-item bi" style="height:' + Math.round(x.inc/max*100) + '%"><span class="bar-val num">' + chartMoney(x.inc) + '</span></span>';
      if (x.exp > 0) bars += '<span class="bar-item bo" style="height:' + Math.round(x.exp/max*100) + '%"><span class="bar-val num">' + chartMoney(x.exp) + '</span></span>';
      return '<div class="chart-col"><div class="chart-bars">' + bars + '</div>' +
        '<span class="chart-label">' + labels[idx] + '</span></div>';
    }).join("");
  }

  function renderWeek() {
    var start = addDays(startOfWeek(new Date()), state.weekOffset * 7);
    var days = [];
    for (var i = 0; i < 7; i++) {
      var d = addDays(start, i), k = dateKey(d);
      var rows = state.records.filter(function (r) { return r.occurred_on === k; });
      days.push({ d: d, inc: sum(rows,"income"), exp: sum(rows,"expense") });
    }
    var inc = days.reduce(function (a,x){return a+x.inc;},0);
    var exp = days.reduce(function (a,x){return a+x.exp;},0);
    $("weekLabel").textContent = (start.getMonth()+1) + "月" + start.getDate() + "日 – " + (addDays(start,6).getMonth()+1) + "月" + addDays(start,6).getDate() + "日";
    $("weekIncome").textContent = "+¥" + money(inc);
    $("weekExpense").textContent = "−¥" + money(exp);
    $("weekBalance").textContent = "¥" + money(inc - exp);
    $("weekDailyNote").textContent = "日均支出 ¥" + money(exp / 7);
    renderChart("weekChart", days, ["一","二","三","四","五","六","日"]);
    var weekRows = state.records.filter(function (r) {
      return r.occurred_on >= dateKey(start) && r.occurred_on <= dateKey(addDays(start,6));
    });
    renderRank("weekRank", byCategory(weekRows, "expense"), exp, "out");
  }

  function renderMonth() {
    var now = new Date();
    var first = new Date(now.getFullYear(), now.getMonth() + state.monthOffset, 1);
    var ym = first.getFullYear() + "-" + String(first.getMonth()+1).padStart(2,"0");
    var rows = state.records.filter(function (r) { return String(r.occurred_on).slice(0,7) === ym; });
    var inc = sum(rows, "income"), exp = sum(rows, "expense");
    $("monthLabel").textContent = first.getFullYear() + "年" + (first.getMonth()+1) + "月";
    $("monthIncome").textContent = "+¥" + money(inc);
    $("monthExpense").textContent = "−¥" + money(exp);
    $("monthBalance").textContent = "¥" + money(inc - exp);
    $("monthWeekNote").textContent = "共 " + rows.length + " 笔";
    // 按周分桶
    var buckets = [[],[],[],[],[]], start = first;
    rows.forEach(function (r) {
      var idx = Math.min(4, Math.floor((parseDate(r.occurred_on).getDate() - 1) / 7));
      buckets[idx].push(r);
    });
    renderChart("monthChart", buckets.map(function (b) {
      return { inc: sum(b, "income"), exp: sum(b, "expense") };
    }), ["第1周","第2周","第3周","第4周","第5周"]);
    renderRank("monthRank", byCategory(rows, "expense"), exp, "out");
  }

  function renderRank(el, list, total, kind) {
    if (!list.length) { $(el).innerHTML = '<div class="empty" style="padding:16px 0">这段时间还没有支出</div>'; return; }
    $(el).innerHTML = list.slice(0, 5).map(function (x) {
      var pct = total ? Math.round(x.value / total * 100) : 0;
      return '<div class="rank-row"><span class="rank-name">' + escapeHtml(x.name) + '</span>' +
        '<span class="rank-track"><span class="rank-fill ' + kind + '" style="display:block;width:' + Math.max(3,pct) + '%"></span></span>' +
        '<span class="rank-val num">¥' + money(x.value) + '</span></div>';
    }).join("");
  }

  function renderRuleCount() {
    $("ruleCount").textContent = loadCategoryRules().length;
    if ($("ruleMask").classList.contains("show")) renderRuleList();
  }
  function renderRuleList() {
    var rules = loadCategoryRules().slice().sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    if (!rules.length) {
      $("ruleList").innerHTML = '<div class="rule-empty">还没有记住规则。<br>自动识别后手动改分类并保存，就会记下来。</div>';
      $("ruleClearBtn").style.display = "none";
      return;
    }
    $("ruleClearBtn").style.display = "";
    $("ruleList").innerHTML = rules.map(function (r) {
      return '<div class="rule-item"><span class="rule-kw">' + escapeHtml(r.keyword) + '</span>' +
        '<span class="rule-arrow">→</span><span class="rule-cat">' + escapeHtml(r.category) + '</span>' +
        '<button class="rule-del" type="button" data-kw="' + escapeHtml(r.keyword) + '" aria-label="删除规则">×</button></div>';
    }).join("");
  }

  function renderAll() {
    renderHome(); renderAdd(); renderWeek(); renderMonth();
  }

  var VIEW_NAMES = ["add", "home", "weekly", "monthly"];
  var VIEW_KEY = "cloud-ledger-mobile-view";

  function rememberView(name) {
    try { sessionStorage.setItem(VIEW_KEY, name); } catch (_e) {}
    try {
      if (window.history && history.replaceState) {
        history.replaceState(null, "", location.pathname + location.search + "#" + name);
      } else {
        location.hash = name;
      }
    } catch (_e) {
      try { location.hash = name; } catch (__e) {}
    }
  }

  var HOME_SCOPE_KEY = "cloudledger_home_scope";
  var HOME_YEAR_KEY = "cloudledger_home_year";

  function rememberHome() {
    try {
      sessionStorage.setItem(HOME_SCOPE_KEY, state.homeScope);
      sessionStorage.setItem(HOME_YEAR_KEY, String(state.homeYear));
    } catch (_e) {}
  }

  function restoreHome() {
    try {
      var s = sessionStorage.getItem(HOME_SCOPE_KEY);
      if (s === "year" || s === "all") state.homeScope = s;
      var y = Number(sessionStorage.getItem(HOME_YEAR_KEY));
      if (y >= 2000 && y <= 2100) state.homeYear = y;
    } catch (_e) {}
  }

  function readView() {
    var q = new URLSearchParams(location.search).get("view");
    if (VIEW_NAMES.indexOf(q) >= 0) return q;
    try {
      var saved = sessionStorage.getItem(VIEW_KEY);
      if (VIEW_NAMES.indexOf(saved) >= 0) return saved;
    } catch (_e) {}
    var hash = (location.hash || "").replace(/^#/, "");
    if (VIEW_NAMES.indexOf(hash) >= 0) return hash;
    return "add";
  }

  function switchView(name) {
    if (VIEW_NAMES.indexOf(name) < 0) name = "add";
    state.view = name;
    rememberView(name);
    document.querySelectorAll(".view").forEach(function (v) { v.classList.toggle("active", v.id === "view-" + name); });
    document.querySelectorAll(".tab").forEach(function (t) { t.classList.toggle("active", t.dataset.view === name); });
    $("saveBar").classList.toggle("show", name === "add");
    $("viewport").scrollTop = 0;
    if (name === "home") renderHome();
    if (name === "weekly") renderWeek();
    if (name === "monthly") renderMonth();
  }

  function renderAuthButton() {
    var btn = $("authBtn");
    if (state.userEmail) {
      var initial = state.userEmail.slice(0, 1).toUpperCase();
      btn.classList.remove("secondary");
      btn.innerHTML = '<span class="dot"></span><span class="avatar">' + escapeHtml(initial) + '</span><span>已登录</span>';
      btn.setAttribute("aria-label", "账号：" + state.userEmail + "，点击查看或退出");
    } else {
      btn.classList.add("secondary");
      btn.innerHTML = '<svg style="width:14px;height:14px"><use href="#i-people"/></svg><span>登录</span>';
      btn.setAttribute("aria-label", "登录或注册账号");
    }
  }

  function openAuthSheet() {
    $("authError").textContent = "";
    if (state.userEmail) {
      $("authSheetTitle").textContent = "当前账号";
      $("authSheetDesc").textContent = "账本与云端同步，退出后可重新登录。";
      $("authLoginBlock").style.display = "none";
      $("authAccountBlock").style.display = "";
      $("accountMeta").innerHTML = "<strong>" + escapeHtml(state.userEmail) + "</strong>" +
        "当前账本共 " + state.records.length + " 笔记录";
    } else {
      renderAuthForm();
      $("authLoginBlock").style.display = "";
      $("authAccountBlock").style.display = "none";
    }
    $("authMask").classList.add("show");
  }
  function closeAuthSheet() { $("authMask").classList.remove("show"); }
  function renderAuthForm() {
    var reg = state.authMode === "register";
    $("authSheetTitle").textContent = reg ? "创建账号" : "登录云朵账本";
    $("authSheetDesc").textContent = reg ? "注册后即可拥有自己的云端账本。" : "登录后可同步你的云端账本。";
    $("authSubmit").textContent = reg ? "注册并登录" : "登录";
    $("authSwitch").textContent = reg ? "已有账号？去登录" : "还没有账号？注册新账号";
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c];
    });
  }

  async function loadRecords() {
    try {
      if (sb) {
        var s = await sb.auth.getSession();
        if (s.data && s.data.session) {
          state.userId = s.data.session.user.id;
          state.userEmail = s.data.session.user.email || "已登录用户";
          var res = await sb.from("natural_ledger_records").select("id, user_id, entry_type, amount, occurred_on, occurred_time, category, account, purpose, note, created_at, updated_at");
          state.records = (!res.error && res.data) ? res.data : [];
          setupRealtime();
        } else {
          state.userId = null;
          state.userEmail = null;
          state.records = [];
        }
      } else {
        state.userId = "demo";
        state.userEmail = "demo@cloud.local";
        state.records = fallbackRecords();
      }
    } catch (_e) {
      state.userId = null;
      state.userEmail = null;
      state.records = [];
    }
    renderAuthButton();
    renderAll();
  }

  function setupRealtime() {
    if (!sb || state.realtimeReady) return;
    state.realtimeReady = true;
    var channel = sb.channel("cloud-ledger-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "natural_ledger_records" }, function () {
        loadRecords();
      })
      .subscribe();
    window.addEventListener("storage", function (e) {
      if (e.key === "cloud-ledger-reload-v1") loadRecords();
    });
    if (sb.auth && sb.auth.onAuthStateChange) {
      sb.auth.onAuthStateChange(function (event) {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT") loadRecords();
      });
    }
  }

  function csvEscape(value) {
    return '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"';
  }
  function downloadFile(filename, mimeType, content) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function stamp() {
    return todayStr() + "-" + nowTime().replace(":", "");
  }
  function exportCsv() {
    if (!state.records.length) { toast("当前没有可导出的记录"); return; }
    var head = ["日期", "时间", "类型", "金额", "分类", "账户", "用途", "备注"];
    var rows = state.records.slice().sort(function (a, b) {
      return String(b.occurred_on).localeCompare(String(a.occurred_on));
    }).map(function (r) {
      return [r.occurred_on, r.occurred_time || "", r.entry_type === "income" ? "收入" : "支出",
        Number(r.amount).toFixed(2), r.category, r.account || "", r.purpose, r.note || ""].map(csvEscape).join(",");
    });
    downloadFile("云朵账本-" + stamp() + ".csv", "text/csv;charset=utf-8", "\ufeff" + head.map(csvEscape).join(",") + "\n" + rows.join("\n"));
    toast("CSV 已导出");
  }
  function exportJson() {
    if (!state.records.length) { toast("当前没有可导出的记录"); return; }
    downloadFile("云朵账本备份-" + stamp() + ".json", "application/json;charset=utf-8", JSON.stringify(state.records, null, 2));
    toast("JSON 备份已导出");
  }
  async function importJson(file) {
    if (!file || !state.userId) return;
    try {
      var text = await file.text();
      var parsed = JSON.parse(text);
      var rows = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.records) ? parsed.records : []);
      if (!rows.length) { toast("文件里没有可导入的数据"); return; }
      var items = rows.filter(function (r) {
        return r && Number(r.amount) > 0 && (r.entry_type === "expense" || r.entry_type === "income");
      }).map(function (r) {
        return {
          user_id: state.userId,
          entry_type: r.entry_type,
          amount: Math.round(Number(r.amount) * 100) / 100,
          occurred_on: r.occurred_on || todayStr(),
          occurred_time: r.occurred_time || null,
          category: r.category || "其他",
          account: r.account || "其他",
          purpose: r.purpose || "未命名记录",
          note: r.note || null
        };
      });
      if (!items.length) { toast("没有有效记录可导入"); return; }
      var res = await sb.from("natural_ledger_records").insert(items);
      if (res.error) throw res.error;
      toast("已导入 " + items.length + " 笔记录");
      await loadRecords();
    } catch (err) {
      toast("导入失败：" + (err && err.message ? err.message : "请检查文件格式"));
    }
  }

  function renderEditState() {
    var editing = !!state.editingId;
    $("editBar").style.display = editing ? "" : "none";
    $("saveBtn").textContent = editing ? "保存修改" : "保存这一笔";
  }
  function startEdit(record) {
    state.editingId = record.id;
    state.entryType = record.entry_type === "income" ? "income" : "expense";
    state.category = record.category || "其他";
    state.account = record.account || "微信";
    $("quickInput").value = "";
    $("annotated").classList.remove("show");
    setAnalyzeStatus("");
    state.lastAuto = null;
    $("amountInput").value = record.amount;
    $("dateInput").value = record.occurred_on || todayStr();
    $("timeInput").value = record.occurred_time || nowTime();
    $("purposeInput").value = record.purpose || "";
    $("noteInput").value = record.note || "";
    renderAdd();
    renderEditState();
    switchView("add");
    $("amountInput").focus();
  }
  function clearEdit() {
    state.editingId = null;
    state.lastAuto = null;
    renderEditState();
  }

  async function saveRecord() {
    if (!state.userId) { toast("请先登录再记账"); openAuthSheet(); return; }
    var amount = Number(String($("amountInput").value).trim());
    var purpose = $("purposeInput").value.trim() || state.category;
    if (!amount || amount <= 0) { toast("先填一个大于 0 的金额"); $("amountInput").focus(); return; }
    var payload = {
      user_id: state.userId,
      entry_type: state.entryType,
      amount: Math.round(amount * 100) / 100,
      occurred_on: $("dateInput").value || todayStr(),
      occurred_time: $("timeInput").value || nowTime(),
      category: state.category,
      account: state.account,
      purpose: purpose,
      note: $("noteInput").value.trim()
    };
    var editingId = state.editingId;
    $("saveBtn").disabled = true;
    try {
      if (sb) {
        var res = editingId
          ? await sb.from("natural_ledger_records").update(payload).eq("id", editingId).eq("user_id", state.userId)
          : await sb.from("natural_ledger_records").insert(payload);
        if (res.error) throw res.error;
      } else if (editingId) {
        state.records = state.records.map(function (r) { return r.id === editingId ? Object.assign({}, r, payload) : r; });
      } else {
        payload.id = "local-" + Date.now();
        state.records.unshift(payload);
      }
      var learned = !editingId ? learnCategoryRule(state.lastAuto, state.category) : null;
      $("quickInput").value = "";
      $("amountInput").value = "";
      $("purposeInput").value = "";
      $("noteInput").value = "";
      $("dateInput").value = todayStr();
      $("timeInput").value = nowTime();
      $("annotated").classList.remove("show");
      setAnalyzeStatus("");
      clearEdit();
      var savedMsg = (editingId ? "已修改 " : "已记下 ") + (state.entryType === "income" ? "+" : "−") + "¥" + money(payload.amount);
      if (learned) savedMsg += " · 记住「" + learned.keyword + "」→" + learned.category;
      toast(savedMsg);
      await loadRecords();
    } catch (err) {
      toast("保存失败：" + (err && err.message ? err.message : "请重试"));
    } finally {
      $("saveBtn").disabled = false;
    }
  }

  // 事件绑定
  document.querySelectorAll(".tab").forEach(function (t) {
    t.addEventListener("click", function () { switchView(t.dataset.view); });
  });
  $("authBtn").addEventListener("click", openAuthSheet);
  $("authMask").addEventListener("click", function (e) { if (e.target === $("authMask")) closeAuthSheet(); });
  $("authCloseBtn").addEventListener("click", closeAuthSheet);
  $("authSwitch").addEventListener("click", function () {
    state.authMode = state.authMode === "login" ? "register" : "login";
    $("authError").textContent = "";
    renderAuthForm();
  });
  $("authSubmit").addEventListener("click", async function () {
    var email = $("loginEmail").value.trim().toLowerCase();
    var password = $("loginPassword").value;
    if (!email || password.length < 6) { $("authError").textContent = "请填写邮箱和至少 6 位密码"; return; }
    if (!sb) { $("authError").textContent = "本地服务未连接"; return; }
    $("authSubmit").disabled = true;
    try {
      var res = state.authMode === "register"
        ? await sb.auth.signUp({ email: email, password: password })
        : await sb.auth.signInWithPassword({ email: email, password: password });
      if (res.error) { $("authError").textContent = res.error.message || "操作失败"; return; }
      closeAuthSheet();
      toast(state.authMode === "register" ? "账号创建成功" : "登录成功");
      await loadRecords();
    } finally { $("authSubmit").disabled = false; }
  });
  $("authLogoutBtn").addEventListener("click", async function () {
    if (sb) await sb.auth.signOut();
    state.userId = null;
    state.userEmail = null;
    state.records = [];
    clearEdit();
    closeAuthSheet();
    renderAuthButton();
    renderAll();
    toast("已退出登录");
  });
  $("syncRefreshBtn").addEventListener("click", async function () {
    closeAuthSheet();
    toast("正在刷新…");
    await loadRecords();
  });
  $("exportCsvBtn").addEventListener("click", exportCsv);
  $("exportJsonBtn").addEventListener("click", exportJson);
  $("importJsonBtn").addEventListener("click", function () { $("importFile").click(); });
  $("importFile").addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    if (file) importJson(file);
    e.target.value = "";
  });
  $("analyzeBtn").addEventListener("click", handleAnalyze);
  $("quickInput").addEventListener("input", function () {
    $("annotated").classList.remove("show");
    setAnalyzeStatus("");
  });
  document.querySelectorAll("#view-add .segment button").forEach(function (b) {
    b.addEventListener("click", function () {
      state.entryType = b.dataset.type;
      setAnalyzeStatus("");
      renderAdd();
    });
  });
  $("quickAmounts").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-v]");
    if (!b) return;
    var cur = Number($("amountInput").value) || 0;
    $("amountInput").value = String(Math.round((cur + Number(b.dataset.v)) * 100) / 100);
  });
  $("catGrid").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-cat]");
    if (b) { state.category = b.dataset.cat; renderAdd(); }
  });
  $("accountRow").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-account]");
    if (b) { state.account = b.dataset.account; renderAdd(); }
  });
  $("saveBtn").addEventListener("click", saveRecord);
  $("amountInput").addEventListener("keydown", function (e) {
    if (/^[0-9.]$/.test(e.key) || e.key === "Backspace" || e.key === "Delete") return;
    if (e.key === "Enter") { e.preventDefault(); saveRecord(); }
  });

  document.querySelectorAll(".scope-switch button").forEach(function (b) {
    b.addEventListener("click", function () {
      state.homeScope = b.dataset.scope;
      state.queryLimit = 20;
      rememberHome();
      renderHome();
    });
  });
  $("homeYearPrev").addEventListener("click", function () { state.homeYear--; state.queryLimit = 20; rememberHome(); renderHome(); });
  $("homeYearNext").addEventListener("click", function () { state.homeYear++; state.queryLimit = 20; rememberHome(); renderHome(); });
  $("queryText").addEventListener("input", function () {
    state.queryText = $("queryText").value;
    state.queryLimit = 20;
    renderHome();
  });
  $("queryClearBtn").addEventListener("click", function () {
    $("queryText").value = "";
    state.queryText = "";
    state.queryLimit = 20;
    renderHome();
    $("queryText").focus();
  });
  $("queryTypeRow").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-qtype]");
    if (!b) return;
    state.queryType = b.dataset.qtype;
    document.querySelectorAll("#queryTypeRow .chip").forEach(function (c) { c.classList.toggle("active", c === b); });
    state.queryLimit = 20;
    renderHome();
  });
  $("queryFilterBtn").addEventListener("click", function () {
    var open = $("queryRange").style.display === "none";
    $("queryRange").style.display = open ? "" : "none";
    $("queryFilterBtn").classList.toggle("active", open);
    $("queryFilterBtn").setAttribute("aria-expanded", open ? "true" : "false");
  });
  $("queryFrom").addEventListener("change", function () { state.queryFrom = $("queryFrom").value; state.queryLimit = 20; renderHome(); });
  $("queryTo").addEventListener("change", function () { state.queryTo = $("queryTo").value; state.queryLimit = 20; renderHome(); });
  $("homeMoreBtn").addEventListener("click", function () { state.queryLimit += 20; renderHome(); });

  $("weekPrev").addEventListener("click", function () { state.weekOffset--; renderWeek(); });
  $("weekNext").addEventListener("click", function () { state.weekOffset++; renderWeek(); });
  $("monthPrev").addEventListener("click", function () { state.monthOffset--; renderMonth(); });
  $("monthNext").addEventListener("click", function () { state.monthOffset++; renderMonth(); });

  $("homeRecords").addEventListener("click", function (e) {
    var row = e.target.closest("button[data-id]");
    if (!row) return;
    var rec = state.records.filter(function (r) { return String(r.id) === row.dataset.id; })[0];
    if (!rec) return;
    state.pendingDelete = rec.id;
    state.pendingRecord = rec;
    $("sheetTitle").textContent = (rec.purpose || rec.category) + " · " + (rec.entry_type === "income" ? "+" : "−") + "¥" + money(rec.amount);
    $("sheetDesc").textContent = rec.occurred_on + " " + (rec.occurred_time || "") + " · " + rec.category + " · " + (rec.account || "未指定");
    $("sheetCancel").textContent = "取消";
    $("sheetDelete").textContent = "删除这笔";
    $("sheetMask").classList.add("show");
  });
  $("sheetCancel").addEventListener("click", function () { $("sheetMask").classList.remove("show"); state.pendingDelete = null; state.pendingRecord = null; });
  $("sheetMask").addEventListener("click", function (e) { if (e.target === $("sheetMask")) $("sheetCancel").click(); });
  $("sheetEdit").addEventListener("click", function () {
    var rec = state.pendingRecord;
    $("sheetMask").classList.remove("show");
    state.pendingDelete = null;
    state.pendingRecord = null;
    if (rec) startEdit(rec);
  });
  $("cancelEditBtn").addEventListener("click", clearEdit);
  $("sheetDelete").addEventListener("click", async function () {
    if (!state.pendingDelete) return;
    var id = state.pendingDelete;
    try {
      if (sb) {
        var res = await sb.from("natural_ledger_records").delete().eq("id", id).eq("user_id", state.userId);
        if (res.error) throw res.error;
      } else {
        state.records = state.records.filter(function (r) { return r.id !== id; });
      }
      $("sheetCancel").click();
      if (state.editingId === id) clearEdit();
      toast("已删除");
      await loadRecords();
    } catch (err) { toast("删除失败，请重试"); }
  });

  $("ruleManageBtn").addEventListener("click", function () {
    $("toast").classList.remove("show");
    renderRuleList();
    $("ruleMask").classList.add("show");
  });
  $("ruleCloseBtn").addEventListener("click", function () { $("ruleMask").classList.remove("show"); });
  $("ruleMask").addEventListener("click", function (e) { if (e.target === $("ruleMask")) $("ruleCloseBtn").click(); });
  $("ruleClearBtn").addEventListener("click", function () {
    saveCategoryRules([]);
    renderRuleCount();
    toast("已清空分类规则");
  });
  $("ruleList").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-kw]");
    if (!b) return;
    saveCategoryRules(loadCategoryRules().filter(function (r) { return r.keyword !== b.dataset.kw; }));
    renderRuleCount();
    toast("已删除规则");
  });

  window.addEventListener("hashchange", function () {
    var hash = (location.hash || "").replace(/^#/, "");
    if (VIEW_NAMES.indexOf(hash) >= 0 && hash !== state.view) switchView(hash);
  });

  $("dateInput").value = todayStr();
  $("timeInput").value = nowTime();
  restoreHome();
  renderRuleCount();
  renderAdd();
  renderAuthButton();
  switchView(readView());
  loadRecords();
})();
