/* =====================================================================
   [수익화 설정 CONFIG] — 주소만 넣으면 솔로팀랩 전환 퍼널이 바로 켜집니다.
   ---------------------------------------------------------------------
   · ebookUrl      : 《AI 4인 팀으로 혼자 사업하기》 전자책·프롬프트 40선 판매 링크
                     (크몽 · 스마트스토어 · Gumroad · Etsy 등)
   · agencyUrl     : 셀러 자동화 세팅(맞춤 세팅 대행) 신청 링크 (카카오톡 오픈채팅 · 폼 등)
   · proInquiryUrl : (선택) Pro 팩 견적 문의 링크. 비워 두면 agencyUrl을 대신 사용
   · webhookUrl    : (선택) Pro 팩 사전 신청 내용을 POST로 받을 주소
                     (Google Apps Script 웹앱 / Formspree 등)
   ※ 비워 둔 링크는 화면에 '링크 연결 전' 안내가 자연스럽게 표시됩니다.
   ===================================================================== */
var CONFIG = {
  ebookUrl: '',
  agencyUrl: '',
  proInquiryUrl: '',
  webhookUrl: ''
};

/* =====================================================================
   셀러카피랩 — 1인 셀러용 카피·해시태그 생성기 + 마진 계산기
   - 서버·외부 API 없이 브라우저에서 단독 실행 (오프라인 동작)
   - 규칙 기반 카피 엔진: 상품명 → 상품명 5안 · 후킹 카피 5안 · 상세 문단
     · SNS 캡션 · 해시태그 20개 · 홍보 문자
   - 마진 계산기: 순이익/마진율/손익분기/목표 마진 판매가/시뮬레이션
   - 상품화: 솔로팀랩 전자책·자동화 세팅 배너 + Pro 팩 사전 신청/견적 퍼널
   ===================================================================== */
(function () {
  'use strict';

  /* ============================ 1. 공통 유틸 ============================ */

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function commaNum(n) {
    var value = Math.round(Number(n) || 0);
    var neg = value < 0;
    var s = String(Math.abs(value));
    var out = '';
    while (s.length > 3) {
      out = ',' + s.slice(-3) + out;
      s = s.slice(0, -3);
    }
    return (neg ? '-' : '') + s + out;
  }

  function formatWon(n) {
    return commaNum(n) + '원';
  }

  function formatPct(n) {
    return (Math.round(n * 10) / 10).toFixed(1) + '%';
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function hashString(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 1831565813) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(arr, rand) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function pick(arr, rand) {
    return arr[Math.floor(rand() * arr.length)];
  }

  function trimTo(str, max) {
    var s = String(str || '').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }

  function clipText(str, max) {
    var s = String(str || '').trim();
    return s.length > max ? s.slice(0, max - 1).trim() + '…' : s;
  }

  /* 빈 조각을 버리고 같은 조각의 반복을 제거해 문장 조각을 이어 붙인다 */
  function uniqJoin(parts) {
    var seen = {};
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = String(parts[i] == null ? '' : parts[i]).replace(/\s+/g, ' ').trim();
      if (!p || seen[p]) continue;
      seen[p] = true;
      out.push(p);
    }
    return out.join(' ');
  }

  function hasBatchim(word) {
    var s = String(word || '').trim();
    if (!s) return false;
    var code = s.charCodeAt(s.length - 1);
    if (code < 0xAC00 || code > 0xD7A3) return false;
    return (code - 0xAC00) % 28 !== 0;
  }

  /* 받침 유무에 따라 조사를 붙여 준다. 예: josa('가습기', '은', '는') → '가습기는' */
  function josa(word, withBatchim, withoutBatchim) {
    var s = String(word || '').trim();
    if (!s) return '';
    return s + (hasBatchim(s) ? withBatchim : withoutBatchim);
  }

  function showToast(message) {
    var el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    if (showToast._timer) clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      el.classList.remove('show');
    }, 2200);
  }

  function copyText(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }, function () {
        return fallbackCopy(text);
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function isValidHttpUrl(url) {
    return /^https?:\/\/[^\s]+$/i.test(String(url || '').trim());
  }

  function isValidPhone(v) {
    var s = String(v).replace(/[\s\-()]/g, '');
    return /^01[016789]\d{3,4}\d{4}$/.test(s);
  }

  function isValidEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v));
  }

  function isValidContact(v) {
    return isValidPhone(v) || isValidEmail(v);
  }

  function splitList(str, limit) {
    if (!str) return [];
    var parts = String(str).split(/[,，、;；\n/·]+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].replace(/^[\s\-•·]+|[\s.]+$/g, '').trim();
      if (p && out.indexOf(p) === -1) out.push(p);
      if (limit && out.length >= limit) break;
    }
    return out;
  }

  /* ============================ 2. 카피 엔진 데이터 ============================ */

  var CATEGORIES = [
    { label: '생활가전', match: ['가습기', '공기청정', '선풍기', '히터', '전기요', '가전', '충전기', '조명', '스탠드', '스피커', '드라이기', '면도기', '청소기', '제습기'], tags: ['가전추천', '생활가전', '자취템', '가성비가전', '인테리어소품', '선물추천'] },
    { label: '뷰티', match: ['크림', '세럼', '앰플', '립', '마스크팩', '향수', '뷰티', '화장품', '샴푸', '컨디셔너', '바디', '스킨', '로션', '토너', '선크림'], tags: ['뷰티템', '스킨케어', '데일리뷰티', '화장품추천', '피부관리', '선물추천'] },
    { label: '패션·잡화', match: ['티셔츠', '후드', '바지', '가방', '신발', '양말', '모자', '귀걸이', '목걸이', '패션', '의류', '니트', '자켓', '코트', '벨트'], tags: ['패션템', '오오티디', '데일리룩', '스타일링', '코디추천', '선물추천'] },
    { label: '식품·건강', match: ['간식', '커피', '차', '과자', '초콜릿', '떡', '김치', '소스', '단백질', '영양제', '건강식품', '식품', '쌀', '견과', '음료', '프로틴'], tags: ['간식추천', '먹거리', '식품추천', '건강식품', '홈카페', '선물세트'] },
    { label: '홈리빙·주방', match: ['수납', '정리함', '주방', '텀블러', '식기', '베개', '이불', '커튼', '매트', '청소용품', '홈리빙', '인테리어', '소파', '침구', '화분'], tags: ['홈리빙', '주방템', '인테리어소품', '정리템', '살림템', '집꾸미기'] },
    { label: '디지털·액세서리', match: ['케이스', '충전', '케이블', '마우스', '키보드', '거치대', '보조배터리', '이어폰', '스마트워치', '태블릿', '노트북', 'usb', '디지털', '허브'], tags: ['디지털템', '액세서리', '가젯', '테크템', '자주쓰는템', '가성비템'] },
    { label: '유아·반려동물', match: ['아기', '유아', '강아지', '반려', '고양이', '펫', '기저귀', '이유식', '장난감'], tags: ['육아템', '아기용품', '반려동물', '펫용품', '강아지용품', '고양이용품'] },
    { label: '문구·취미', match: ['노트', '펜', '다이어리', '스티커', '그립톡', '퍼즐', '레고', '만들기', '미술', '드로잉', '문구'], tags: ['문구템', '다꾸', '취미생활', '만들기키트', '소소한취미', '선물추천'] }
  ];

  var DEFAULT_CATEGORY = { label: '생활용품', tags: ['추천템', '가성비템', '생활용품', '일상템', '선물추천', '신상품'] };

  var GENERAL_TAGS = ['추천템', '가성비템', '신상품', '일상템', '선물추천', '스마트스토어', '자주쓰는템', '리뷰추천', '데일리템', '내돈내산', '꿀템', '핫템', '생활템', '공감템', '오늘의추천', '쇼핑추천'];
  var EXTRA_TAGS = ['소소한행복', '집에서', '매일쓰는', '인기상품', '베스트', '신제품', '한정수량', '무료배송', '당일출고', '선물하기좋은', '실사용후기', '만족도최고'];
  var PROMO_PHRASES = ['무료배송', '당일출고', '선물포장', '한정수량', '재입고 알림'];

  var TONES = {
    '친근한': {
      adj: ['부담 없는', '매일 쓰기 좋은', '편안한'],
      emoji: '🙂',
      hookEmoji: '✨',
      closer: '편하게 한번 써보세요!',
      extraHooks: ['어렵게 생각 마세요. {name} 하나면 충분해요.', '{name} 하나 샀을 뿐인데, 왜 이렇게 소개하고 싶죠?'],
      cta: '궁금하면 편하게 문의 주세요!'
    },
    '실용적': {
      adj: ['합리적인', '실속 있는', '군더더기 없는'],
      emoji: '📦',
      hookEmoji: '✅',
      closer: '스펙보다 쓰임새, 써보면 이유를 알게 됩니다.',
      extraHooks: ['{name}, 스펙보다 중요한 건 매일 쓰는 편함입니다.', '필요한 기능만 담았습니다. {name}의 이유 있는 선택.'],
      cta: '주문 전 궁금한 점은 문의해 주세요.'
    },
    '감성적': {
      adj: ['포근한', '오늘을 닮은', '작은 여유의'],
      emoji: '🌿',
      hookEmoji: '☁️',
      closer: '오늘의 작은 여유를 이 한 가지로 채워 보세요.',
      extraHooks: ['오늘의 작은 여유, {name}에서 시작해요.', '하루의 끝에 {name을} 꺼내는 그 순간을 상상해 보세요.'],
      cta: '프로필 링크에서 천천히 둘러보세요.'
    },
    '프리미엄': {
      adj: ['디테일이 다른', '고급스러운', '완성도 높은'],
      emoji: '🖤',
      hookEmoji: '◆',
      closer: '디테일에서 시작되는 차이를 경험해 보세요.',
      extraHooks: ['디테일이 다른 {name}, 쓸수록 느껴지는 차이.', '{name} — 조용히, 그러나 분명하게 다른 선택.'],
      cta: '자세한 안내는 프로필 링크를 확인해 주세요.'
    },
    '유머러스': {
      adj: ['웃다가 담는', '중독성 있는', '이상하게 땡기는'],
      emoji: '😆',
      hookEmoji: '😂',
      closer: '하나 샀을 뿐인데 자랑하고 싶어지는 마음, 이해해 주세요.',
      extraHooks: ['{name} 하나 샀을 뿐인데, 왜 이렇게 자랑하고 싶죠?', '지갑은 얇아지고 만족감은 두꺼워지는 {name}.'],
      cta: '더 이상의 설명은 생략합니다. 프로필 링크 확인!'
    }
  };

  var CHANNEL_CTA = {
    '스마트스토어': '프로필 상단 스토어 링크에서 만나보세요!',
    '쿠팡': '프로필 링크에서 지금 바로 확인해 보세요!',
    '인스타그램': '프로필 링크에서 확인하거나 DM으로 문의해 주세요.',
    '스레드': '프로필 링크에서 바로 확인해 보세요.',
    '당근마켓': '근처라면 직거래 가능해요. 채팅 주세요!',
    '카카오톡 채널': '채널 친구 추가하고 새 소식 먼저 받아보세요.'
  };

  /* ============================ 3. 카피 생성 ============================ */

  function detectCategory(text) {
    var lower = String(text || '').toLowerCase();
    for (var i = 0; i < CATEGORIES.length; i++) {
      var c = CATEGORIES[i];
      for (var k = 0; k < c.match.length; k++) {
        if (lower.indexOf(c.match[k].toLowerCase()) !== -1) return c;
      }
    }
    return DEFAULT_CATEGORY;
  }

  function cleanTag(raw) {
    var s = String(raw || '').replace(/#/g, '').replace(/[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, '');
    return s;
  }

  function buildHashtags(input, ctx) {
    var raw = [];
    var tokens = ctx.tokens;

    raw.push(ctx.name.replace(/\s+/g, ''));
    for (var i = 0; i < tokens.length; i++) raw.push(tokens[i]);
    if (tokens.length >= 2) {
      raw.push(tokens[0] + tokens[1]);
      raw.push(tokens[0] + tokens[tokens.length - 1]);
    }

    /* 카테고리 태그를 먼저 확보하고, 특징·타깃 키워드를 뒤에 더한다 */
    for (var c = 0; c < ctx.cat.tags.length; c++) raw.push(ctx.cat.tags[c]);

    for (var f = 0; f < ctx.feats.length; f++) {
      var words = ctx.feats[f].split(/\s+/);
      for (var w = 0; w < words.length; w++) {
        var word = cleanTag(words[w]);
        if (word.length >= 2 && !/^\d+$/.test(word)) {
          raw.push(word);
          break;
        }
      }
      if (ctx.feats[f].length <= 8 && ctx.feats[f].indexOf(' ') !== -1) raw.push(ctx.feats[f]);
    }

    for (var t = 0; t < ctx.targets.length; t++) {
      var tw = ctx.targets[t].split(/\s+/);
      for (var x = 0; x < tw.length; x++) {
        var tt = cleanTag(tw[x]);
        if (tt.length >= 2) {
          raw.push(tt);
          if (tt.length <= 4) raw.push(tt + '추천');
        }
      }
    }

    var all = raw.concat(GENERAL_TAGS).concat(EXTRA_TAGS);
    var tags = [];
    for (var a = 0; a < all.length; a++) {
      var tag = cleanTag(all[a]);
      if (tag.length < 2 || tag.length > 16) continue;
      if (tags.indexOf(tag) === -1) tags.push(tag);
      if (tags.length >= 20) break;
    }
    if (tags.length < 20) {
      var fallback = ['추천', '인기', '신상', '데일리', '선물', '가성비', '후기', '오늘', '소소', '취향'];
      for (var z = 0; z < fallback.length && tags.length < 20; z++) {
        if (tags.indexOf(fallback[z]) === -1) tags.push(fallback[z]);
      }
    }
    return tags;
  }

  function generateCopy(input, seed) {
    var name = trimTo(input.product, 40) || '상품';
    var feats = splitList(input.features, 5);
    var targets = splitList(input.target, 4);
    var toneKey = TONES[input.tone] ? input.tone : '친근한';
    var tone = TONES[toneKey];
    var channel = CHANNEL_CTA[input.channel] ? input.channel : '스마트스토어';
    var price = trimTo(input.price, 40);
    var tokens = name.split(/\s+/).filter(function (t) { return t.length > 0; });
    var cat = detectCategory(name + ' ' + (input.features || '') + ' ' + (input.target || ''));
    var catTag = pick(cat.tags, mulberry32(typeof seed === 'number' ? seed : hashString(name)));

    var ctx = {
      name: name,
      tokens: tokens,
      feats: feats,
      targets: targets,
      toneKey: toneKey,
      tone: tone,
      channel: channel,
      cat: cat,
      catTag: catTag,
      price: price
    };

    var baseSeed = (typeof seed === 'number' && isFinite(seed)) ? (seed >>> 0) : (hashString(name + '|' + feats.join(',') + '|' + toneKey + '|' + channel) >>> 0);
    var rand = mulberry32(baseSeed);

    var fShort = feats.map(function (f) { return clipText(f, 16); });
    var f1 = fShort[0] || '';
    var f2 = fShort[1] || '';
    var f3 = fShort[2] || '';
    var t1 = targets[0] || '';
    var promo = pick(PROMO_PHRASES, rand);
    var adj = tone.adj;

    /* ---------- 1) 상품명 5안 (50자 이내, 핵심 키워드 앞배치) ---------- */
    var targetPrefix = t1 ? (t1.slice(-1) === '용' ? t1 : t1 + '용') : '';
    var namePool = [
      { parts: [name, f1, f2, catTag], best: true },
      { parts: [name, f1, f2] },
      { parts: [targetPrefix, name, f1] },
      { parts: [adj[0], name, f1 || f2] },
      { parts: [cat.label, name, f1, promo] },
      { parts: [name, f1, promo, catTag] },
      { parts: [adj[0], adj[1], name, f1] },
      { parts: [name, fShort.join(' '), price ? price.split(' ')[0] : ''] },
      { parts: [t1 ? t1 + ' 추천' : '', name, f2 || f1] },
      { parts: [name, f3 || f1 || cat.label, promo] },
      { parts: [name, '신상품', catTag] },
      { parts: [adj[1] || adj[0], name, promo] },
      { parts: [name, cat.label, '가성비'] },
      { parts: [catTag, name, f1] },
      { parts: [name, f2 || f3 || '무료배송', promo] }
    ].map(function (item) {
      return { text: trimTo(uniqJoin(item.parts), 50), best: !!item.best };
    }).filter(function (item) {
      return item.text.length > 0;
    });

    /* 중복 상품명 제거 (추천 1안을 맨 앞에 유지) */
    var seenNames = {};
    namePool = namePool.filter(function (item) {
      if (seenNames[item.text]) return false;
      seenNames[item.text] = true;
      return true;
    });

    var bestName = namePool[0];
    var restNames = shuffled(namePool.slice(1), rand);
    var names = [bestName].concat(restNames.slice(0, 4));

    /* ---------- 2) 후킹 카피 5안 ---------- */
    var hookPool = [];
    if (f1) hookPool.push(f1 + ', 이거 하나로 고민 끝.');
    hookPool.push('매일 쓰는 ' + name + ', ' + (f1 || '작은 차이') + '가 하루를 바꿉니다.');
    if (t1) hookPool.push(josa(t1, '을', '를') + ' 위해 만들었습니다. ' + name + (f2 ? ' — ' + f2 : '') + '.');
    hookPool.push('“' + name + (f1 ? ' — ' + f1 : '') + '” 한 번 써보면 돌아오게 됩니다.');
    if (price) hookPool.push(price + '. ' + (f1 ? f1 + '의 힘.' : '가볍게 시작하는 습관.'));
    if (f2) hookPool.push(f2 + ', 알고 나면 못 참는 이유.');
    for (var eh = 0; eh < tone.extraHooks.length; eh++) {
      hookPool.push(
        tone.extraHooks[eh]
          .replace(/\{name을\}/g, josa(name, '을', '를'))
          .replace(/\{name은\}/g, josa(name, '은', '는'))
          .replace(/\{name\}/g, name)
      );
    }
    hookPool.push(josa(name, '은', '는') + ' ' + (f1 || '이런 점') + ' 하나로 기억에 남습니다.');
    var hooks = [];
    var hookSeen = {};
    var hookShuffled = shuffled(hookPool, rand);
    for (var h = 0; h < hookShuffled.length && hooks.length < 5; h++) {
      var hk = hookShuffled[h];
      if (!hookSeen[hk]) {
        hookSeen[hk] = true;
        hooks.push(hk);
      }
    }
    while (hooks.length < 5) hooks.push(name + ', 오늘 한 번 눈여겨봐 주세요.');

    /* ---------- 3) 상세페이지 첫 문단 ---------- */
    var detailSentences = [];
    detailSentences.push(josa(name, '은', '는') + ' ' + (t1 ? josa(t1, '을', '를') + ' 위해' : '매일의 작은 불편을 덜기 위해') + ' 만들었습니다.');
    if (f1) detailSentences.push('가장 큰 장점은 ' + josa(f1, '이라는', '라는') + ' 점입니다.');
    if (f2) detailSentences.push('여기에 ' + f2 + '까지 갖춰, 쓰는 내내 손이 먼저 가는 제품이에요.');
    if (f3) detailSentences.push(f3 + '까지 챙겼으니 처음 쓰는 날부터 부담이 없습니다.');
    if (price) detailSentences.push('지금 ' + josa(price, '으로', '로') + ' 만나보세요.');
    else detailSentences.push('오늘 한 번, ' + josa(t1 || '당신', '의', '의') + ' 일상에 더해 보세요.');
    var detail = detailSentences.join(' ');

    /* ---------- 4) SNS 캡션 ---------- */
    var tags = buildHashtags(input, ctx);
    var captionLines = [];
    captionLines.push(tone.hookEmoji + ' ' + hooks[0]);
    captionLines.push('');
    if (f1) captionLines.push('✔ ' + f1);
    if (f2) captionLines.push('✔ ' + f2);
    if (f3) captionLines.push('✔ ' + f3);
    if (f1 || f2 || f3) captionLines.push('');
    captionLines.push((t1 ? josa(t1, '을', '를') + ' 위한 ' + name + '. ' : name + '. ') + tone.closer);
    if (price) captionLines.push('💰 ' + price);
    captionLines.push('');
    captionLines.push('👉 ' + CHANNEL_CTA[channel]);
    captionLines.push('');
    captionLines.push(tags.slice(0, 8).map(function (t) { return '#' + t; }).join(' '));
    var caption = captionLines.join('\n');

    /* ---------- 5) 해시태그 텍스트 ---------- */
    var hashtagText = tags.map(function (t) { return '#' + t; }).join(' ');

    /* ---------- 6) 홍보 문자 / 카톡 ---------- */
    var smsParts = [];
    smsParts.push('[' + name + ']');
    if (f1) smsParts.push(f1 + ',');
    if (f2) smsParts.push(f2 + '.');
    if (price) smsParts.push(price + '.');
    smsParts.push('주문: {링크}');
    var sms = trimTo(smsParts.join(' ').replace(/\s+/g, ' '), 100);

    /* ---------- 블록 HTML ---------- */
    function listHtml(items, markBest) {
      var html = '<ol class="block-list">';
      for (var i = 0; i < items.length; i++) {
        var cls = markBest && items[i].best ? ' class="is-best"' : '';
        html += '<li' + cls + '>' + escapeHtml(items[i].text) + (markBest && items[i].best ? '<span class="pick-tag">추천</span>' : '') + '</li>';
      }
      html += '</ol>';
      return html;
    }

    function hookListHtml(items) {
      var html = '<ol class="block-list">';
      for (var i = 0; i < items.length; i++) {
        html += '<li>' + escapeHtml(items[i]) + '</li>';
      }
      html += '</ol>';
      return html;
    }

    var tagCloudHtml = '<div class="tag-cloud">' + tags.map(function (t) {
      return '<span class="tag">#' + escapeHtml(t) + '</span>';
    }).join('') + '</div><p class="tag-text">' + escapeHtml(hashtagText) + '</p>';

    var namesTitle = (channel === '스마트스토어' || channel === '쿠팡') ? '스마트스토어 상품명 5안' : '상품명 5안 (검색·SNS 공용)';

    var blocks = [
      {
        key: 'names',
        title: namesTitle,
        hint: '50자 이내 · 앞쪽에 핵심 키워드',
        text: names.map(function (n, i) { return (i + 1) + '. ' + n.text; }).join('\n'),
        html: listHtml(names, true)
      },
      {
        key: 'hooks',
        title: '한 줄 후킹 카피 5안',
        hint: '썸네일·첫 문장·릴스 자막용',
        text: hooks.map(function (n, i) { return (i + 1) + '. ' + n; }).join('\n'),
        html: hookListHtml(hooks)
      },
      {
        key: 'detail',
        title: '상세페이지 첫 문단',
        hint: '첫 화면 후킹용 3~5문장',
        text: detail,
        html: '<p class="para">' + escapeHtml(detail) + '</p>'
      },
      {
        key: 'caption',
        title: 'SNS 캡션 (' + channel + ')',
        hint: '이모지 + 특징 + CTA + 해시태그',
        text: caption,
        html: '<p class="para">' + escapeHtml(caption) + '</p>'
      },
      {
        key: 'hashtags',
        title: '해시태그 20개',
        hint: '대형·롱테일 키워드 혼합',
        text: hashtagText,
        html: tagCloudHtml
      },
      {
        key: 'sms',
        title: '홍보 문자 · 카톡 문구',
        hint: sms.length + '자 · {링크} 자리에 주소를 넣으세요',
        text: sms,
        html: '<p class="para">' + escapeHtml(sms) + '</p>'
      }
    ];

    var fullText = '[셀러카피랩 생성 결과]\n상품: ' + name + '\n톤: ' + toneKey + ' / 채널: ' + channel + '\n' +
      '----------------------------------------\n' +
      blocks.map(function (b) {
        return '■ ' + b.title + '\n' + b.text;
      }).join('\n\n');

    return {
      product: name,
      tone: toneKey,
      channel: channel,
      meta: toneKey + ' 톤 · ' + channel + (cat ? ' · ' + cat.label : ''),
      blocks: blocks,
      fullText: fullText,
      tags: tags
    };
  }

  /* ============================ 4. 카피 생성기 UI ============================ */

  var lastCopyResult = null;
  var lastGenInput = null;
  var HISTORY_KEY = 'sellercopy.history.v1';

  function readGeneratorForm() {
    return {
      product: $('g-product') ? $('g-product').value.trim() : '',
      features: $('g-features') ? $('g-features').value.trim() : '',
      target: $('g-target') ? $('g-target').value.trim() : '',
      tone: $('g-tone') ? $('g-tone').value : '친근한',
      channel: $('g-channel') ? $('g-channel').value : '스마트스토어',
      price: $('g-price') ? $('g-price').value.trim() : ''
    };
  }

  function validateGenerator(input) {
    var errors = {};
    if (!input.product) errors.product = '상품명을 입력해 주세요.';
    else if (input.product.length > 40) errors.product = '상품명은 40자 이하로 입력해 주세요.';
    return errors;
  }

  function showGeneratorErrors(errors) {
    var errEl = $('err-g-product');
    var inputEl = $('g-product');
    var formErr = $('generator-form-error');
    if (errEl) {
      errEl.textContent = errors.product || '';
      errEl.hidden = !errors.product;
    }
    if (inputEl && inputEl.setAttribute) inputEl.setAttribute('aria-invalid', errors.product ? 'true' : 'false');
    if (formErr) {
      formErr.textContent = '';
      formErr.hidden = true;
    }
  }

  function renderGenerated(result) {
    lastCopyResult = result;
    if ($('gen-title')) $('gen-title').textContent = result.product;
    if ($('gen-meta')) $('gen-meta').textContent = result.meta;

    var html = '';
    for (var i = 0; i < result.blocks.length; i++) {
      var b = result.blocks[i];
      html += '<section class="block" data-block="' + escapeHtml(b.key) + '">' +
        '<div class="block-head">' +
        '<h4 class="block-title">' + escapeHtml(b.title) + (b.hint ? ' <span class="block-hint">' + escapeHtml(b.hint) + '</span>' : '') + '</h4>' +
        '<button type="button" class="copy-btn" data-copy="' + escapeHtml(b.key) + '">복사</button>' +
        '</div>' +
        '<div class="block-body">' + b.html + '</div>' +
        '</section>';
    }
    if ($('gen-blocks')) $('gen-blocks').innerHTML = html;
    if ($('gen-result')) $('gen-result').hidden = false;
    if ($('gen-empty')) $('gen-empty').hidden = true;
  }

  function findBlockText(key) {
    if (!lastCopyResult) return '';
    for (var i = 0; i < lastCopyResult.blocks.length; i++) {
      if (lastCopyResult.blocks[i].key === key) return lastCopyResult.blocks[i].text;
    }
    return '';
  }

  function handleGeneratorSubmit(ev, forceSeed) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var input = readGeneratorForm();
    var errors = validateGenerator(input);
    showGeneratorErrors(errors);
    if (errors.product) {
      if ($('g-product') && $('g-product').focus) $('g-product').focus();
      return;
    }
    var seed = (typeof forceSeed === 'number') ? forceSeed : hashString(input.product + '|' + input.features + '|' + input.tone + '|' + input.channel);
    var result = generateCopy(input, seed);
    lastGenInput = input;
    renderGenerated(result);
    pushHistory(input);
    renderHistory();
    if ($('gen-result') && $('gen-result').scrollIntoView) {
      $('gen-result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function regenerate() {
    if (!lastGenInput) return;
    var seed = (Date.now() % 2147483647) ^ Math.floor(Math.random() * 100000);
    var result = generateCopy(lastGenInput, seed);
    renderGenerated(result);
    showToast('다른 문장 조합으로 다시 만들었어요');
  }

  function loadHistory() {
    try {
      var raw = window.localStorage.getItem(HISTORY_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function pushHistory(input) {
    try {
      var list = loadHistory();
      var key = input.product + '|' + input.features;
      list = list.filter(function (item) { return (item.product + '|' + item.features) !== key; });
      list.unshift({
        product: input.product,
        features: input.features,
        target: input.target,
        tone: input.tone,
        channel: input.channel,
        price: input.price,
        at: new Date().toISOString()
      });
      if (list.length > 6) list = list.slice(0, 6);
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
    } catch (e) {
      /* 저장소를 쓸 수 없으면 넘어감 */
    }
  }

  function renderHistory() {
    var wrap = $('gen-history');
    var listEl = $('gen-history-list');
    if (!wrap || !listEl) return;
    var list = loadHistory();
    if (!list.length) {
      wrap.hidden = true;
      listEl.innerHTML = '';
      return;
    }
    var html = '';
    for (var i = 0; i < list.length; i++) {
      html += '<button type="button" class="history-chip" data-idx="' + i + '">' + escapeHtml(list[i].product) + '</button>';
    }
    listEl.innerHTML = html;
    wrap.hidden = false;
  }

  function fillGeneratorForm(input) {
    if ($('g-product')) $('g-product').value = input.product || '';
    if ($('g-features')) $('g-features').value = input.features || '';
    if ($('g-target')) $('g-target').value = input.target || '';
    if ($('g-tone')) $('g-tone').value = input.tone || '친근한';
    if ($('g-channel')) $('g-channel').value = input.channel || '스마트스토어';
    if ($('g-price')) $('g-price').value = input.price || '';
  }

  var GENERATOR_EXAMPLE = {
    product: '무선 미니 가습기',
    features: '초음파 1분 분무, USB 충전, 무소음 28dB',
    target: '자취생, 직장인, 차량용',
    tone: '친근한',
    channel: '스마트스토어',
    price: '19,900원 · 오늘까지 30% 할인'
  };

  function initGenerator() {
    var form = $('generator-form');
    if (form) form.addEventListener('submit', function (ev) { handleGeneratorSubmit(ev); });

    var exampleBtn = $('g-example');
    if (exampleBtn) {
      exampleBtn.addEventListener('click', function () {
        fillGeneratorForm(GENERATOR_EXAMPLE);
        showToast('예시 상품 정보를 채웠어요');
      });
    }

    var clearBtn = $('g-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        fillGeneratorForm({ product: '', features: '', target: '', tone: '친근한', channel: '스마트스토어', price: '' });
        showGeneratorErrors({});
      });
    }

    var blocksEl = $('gen-blocks');
    if (blocksEl) {
      blocksEl.addEventListener('click', function (ev) {
        var node = ev.target;
        while (node && node !== blocksEl) {
          if (node.getAttribute && node.getAttribute('data-copy') !== null) break;
          node = node.parentNode;
        }
        if (!node || node === blocksEl) return;
        var key = node.getAttribute('data-copy');
        var text = findBlockText(key);
        if (!text) return;
        copyText(text).then(function (ok) {
          if (ok) {
            node.textContent = '복사됨 ✓';
            node.classList.add('copied');
            setTimeout(function () {
              node.textContent = '복사';
              node.classList.remove('copied');
            }, 1400);
            showToast('클립보드에 복사했어요');
          } else {
            showToast('복사에 실패했어요. 직접 선택해 복사해 주세요.');
          }
        });
      });
    }

    var copyAll = $('gen-copy-all');
    if (copyAll) {
      copyAll.addEventListener('click', function () {
        if (!lastCopyResult) return;
        copyText(lastCopyResult.fullText).then(function (ok) {
          showToast(ok ? '전체 결과를 복사했어요' : '복사에 실패했어요.');
        });
      });
    }

    var downloadBtn = $('gen-download');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', function () {
        if (!lastCopyResult) return;
        downloadTextFile(lastCopyResult.fullText, 'sellercopy-' + safeFileName(lastCopyResult.product) + '.txt');
      });
    }

    var againBtn = $('gen-again');
    if (againBtn) againBtn.addEventListener('click', regenerate);

    var historyList = $('gen-history-list');
    if (historyList) {
      historyList.addEventListener('click', function (ev) {
        var node = ev.target;
        while (node && node !== historyList) {
          if (node.getAttribute && node.getAttribute('data-idx') !== null) break;
          node = node.parentNode;
        }
        if (!node || node === historyList) return;
        var idx = parseInt(node.getAttribute('data-idx'), 10);
        var list = loadHistory();
        if (isNaN(idx) || !list[idx]) return;
        fillGeneratorForm(list[idx]);
        handleGeneratorSubmit(null);
      });
    }

    renderHistory();
  }

  function safeFileName(str) {
    return String(str || 'product').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '-').slice(0, 30) || 'product';
  }

  function downloadTextFile(text, filename) {
    try {
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('TXT 파일로 내려받았어요');
    } catch (e) {
      showToast('다운로드를 지원하지 않는 브라우저예요. 전체 복사를 이용해 주세요.');
    }
  }

  /* ============================ 5. 마진 계산기 ============================ */

  var MARGIN_PRESETS = { '4.5': true, '10.8': true, '2': true, '0': true };

  function numOrNaN(id) {
    var el = $(id);
    if (!el) return NaN;
    var v = String(el.value).trim();
    if (v === '') return NaN;
    var n = Number(v);
    return isFinite(n) ? n : NaN;
  }

  function readMarginForm() {
    return {
      price: numOrNaN('m-price'),
      cost: numOrNaN('m-cost'),
      shipping: numOrNaN('m-shipping'),
      packing: numOrNaN('m-packing'),
      channel: $('m-channel') ? $('m-channel').value : '4.5',
      fee: numOrNaN('m-fee'),
      etc: numOrNaN('m-etc'),
      ad: numOrNaN('m-ad'),
      returnRate: numOrNaN('m-return'),
      target: numOrNaN('m-target')
    };
  }

  function validateMargin(input) {
    var errors = {};
    if (isNaN(input.price)) errors.price = '판매가를 입력해 주세요.';
    else if (input.price <= 0) errors.price = '판매가는 0보다 큰 숫자로 입력해 주세요.';
    if (isNaN(input.cost)) errors.cost = '상품 원가를 입력해 주세요.';
    else if (input.cost < 0) errors.cost = '원가는 0 이상의 숫자로 입력해 주세요.';
    var fee = isNaN(input.fee) ? 0 : input.fee;
    var etc = isNaN(input.etc) ? 0 : input.etc;
    if (fee < 0 || etc < 0) errors.fee = '수수료율은 0 이상으로 입력해 주세요.';
    else if (fee + etc >= 100) errors.fee = '수수료율 합이 100% 이상이면 계산할 수 없어요.';
    return errors;
  }

  function normalizeMarginInput(input) {
    return {
      price: input.price,
      cost: input.cost,
      shipping: isNaN(input.shipping) || input.shipping < 0 ? 0 : input.shipping,
      packing: isNaN(input.packing) || input.packing < 0 ? 0 : input.packing,
      channel: input.channel,
      fee: isNaN(input.fee) || input.fee < 0 ? 0 : input.fee,
      etc: isNaN(input.etc) || input.etc < 0 ? 0 : input.etc,
      ad: isNaN(input.ad) || input.ad < 0 ? 0 : input.ad,
      returnRate: isNaN(input.returnRate) || input.returnRate < 0 ? 0 : clamp(input.returnRate, 0, 100),
      target: isNaN(input.target) ? 25 : clamp(input.target, 0, 90)
    };
  }

  function calcMargin(rawInput) {
    var input = normalizeMarginInput(rawInput);
    var price = input.price;
    var totalFeeRate = (input.fee + input.etc) / 100;

    var feeAmount = price * totalFeeRate;
    var returnCost = (input.returnRate / 100) * (input.shipping * 2);
    var fixedCost = input.cost + input.shipping + input.packing + input.ad + returnCost;

    var netProfit = price - fixedCost - feeAmount;
    var marginRate = price > 0 ? (netProfit / price) * 100 : 0;

    var rating = 'good';
    var ratingLabel = '양호해요';
    if (netProfit <= 0) {
      rating = 'bad';
      ratingLabel = '적자예요';
    } else if (marginRate < 10) {
      rating = 'bad';
      ratingLabel = '위험 · 마진율 10% 미만';
    } else if (marginRate < 20) {
      rating = 'warn';
      ratingLabel = '주의 · 마진율 20% 미만';
    } else if (marginRate < 35) {
      rating = 'good';
      ratingLabel = '양호해요';
    } else {
      rating = 'good';
      ratingLabel = '아주 좋아요';
    }

    var breakEven = totalFeeRate < 1 ? fixedCost / (1 - totalFeeRate) : null;
    var targetDenom = 1 - totalFeeRate - input.target / 100;
    var targetPrice = targetDenom > 0 ? fixedCost / targetDenom : null;

    function profitAt(p) {
      return p - fixedCost - p * totalFeeRate;
    }

    var sims = [0.9, 1.0, 1.1, 1.2].map(function (m) {
      var p = Math.round((price * m) / 10) * 10;
      var profit = profitAt(p);
      return {
        label: m === 1 ? '현재 판매가' : (m < 1 ? '−10%' : '+' + Math.round((m - 1) * 100) + '%'),
        multiplier: m,
        price: p,
        profit: profit,
        margin: p > 0 ? (profit / p) * 100 : 0,
        isBase: m === 1
      };
    });

    return {
      input: input,
      totalFeeRate: totalFeeRate,
      feeAmount: feeAmount,
      returnCost: returnCost,
      fixedCost: fixedCost,
      totalCost: price - netProfit,
      netProfit: netProfit,
      marginRate: marginRate,
      rating: rating,
      ratingLabel: ratingLabel,
      breakEven: breakEven,
      targetPrice: targetPrice,
      target: input.target,
      sims: sims,
      price: price
    };
  }

  function showMarginErrors(errors) {
    var map = { price: 'err-m-price', cost: 'err-m-cost', fee: 'err-m-fee' };
    var keys = ['price', 'cost', 'fee'];
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var el = $(map[key]);
      if (el) {
        el.textContent = errors[key] || '';
        el.hidden = !errors[key];
      }
    }
    var inputIds = { price: 'm-price', cost: 'm-cost', fee: 'm-fee' };
    for (var k in inputIds) {
      if (!Object.prototype.hasOwnProperty.call(inputIds, k)) continue;
      var inp = $(inputIds[k]);
      if (inp && inp.setAttribute) inp.setAttribute('aria-invalid', errors[k] ? 'true' : 'false');
    }
    var formErr = $('margin-form-error');
    if (formErr) {
      formErr.textContent = '';
      formErr.hidden = true;
    }
  }

  function renderMarginResult(res) {
    var input = res.input;

    var profitEl = $('mr-profit');
    if (!profitEl) return;
    profitEl.textContent = formatWon(res.netProfit);
    if (res.netProfit < 0) profitEl.classList.add('is-negative');
    else profitEl.classList.remove('is-negative');

    $('mr-profit-sub').textContent = '판매가 ' + formatWon(res.price) + ' − 총비용 ' + formatWon(res.price - res.netProfit);
    $('mr-rate').textContent = formatPct(res.marginRate);
    var ratingEl = $('mr-rating');
    ratingEl.textContent = res.ratingLabel;
    ratingEl.className = 'rating-badge ' + res.rating;

    /* bar */
    var segs = [
      { cls: 'cost', v: input.cost },
      { cls: 'ship', v: input.shipping },
      { cls: 'pack', v: input.packing },
      { cls: 'fee', v: res.feeAmount },
      { cls: 'ad', v: input.ad },
      { cls: 'ret', v: res.returnCost }
    ];
    var totalCost = res.totalCost;
    var denom = res.netProfit >= 0 ? res.price : Math.max(totalCost, 1);
    var barHtml = '';
    for (var s = 0; s < segs.length; s++) {
      var seg = segs[s];
      if (seg.v <= 0) continue;
      var pct = clamp((seg.v / denom) * 100, 0, 100);
      barHtml += '<span class="bar-seg ' + seg.cls + '" style="width:' + pct.toFixed(2) + '%"></span>';
    }
    if (res.netProfit > 0) {
      barHtml += '<span class="bar-seg profit" style="width:' + clamp((res.netProfit / denom) * 100, 0, 100).toFixed(2) + '%"></span>';
    } else if (res.netProfit < 0) {
      barHtml += '<span class="bar-seg loss" style="width:' + clamp((Math.abs(res.netProfit) / denom) * 100, 0, 100).toFixed(2) + '%"></span>';
    }
    $('mr-bar').innerHTML = barHtml;

    /* breakdown */
    var rows = [
      { label: '판매가', value: res.price, cls: 'plus', sign: '', dot: '#10b981' },
      { label: '상품 원가', value: -input.cost, cls: 'minus', sign: '−', dot: '#6366f1' },
      { label: '배송비 (내 부담)', value: -input.shipping, cls: 'minus', sign: '−', dot: '#a5b4fc' },
      { label: '포장·부자재', value: -input.packing, cls: 'minus', sign: '−', dot: '#c7d2fe' },
      { label: '채널 수수료 (' + input.fee + '%)', value: -res.feeAmount, cls: 'minus', sign: '−', dot: '#fdba74' },
      { label: '결제·기타 수수료 (' + input.etc + '%)', value: -(res.price * input.etc / 100), cls: 'minus', sign: '−', dot: '#fcd9b6' },
      { label: '광고비', value: -input.ad, cls: 'minus', sign: '−', dot: '#fca5a5' },
      { label: '반품 예상 손실 (' + input.returnRate + '% × 왕복 배송비)', value: -res.returnCost, cls: 'minus', sign: '−', dot: '#f9a8d4' }
    ];
    var bdHtml = '';
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var absVal = Math.abs(row.value);
      var shown = row.sign ? row.sign + formatWon(absVal) : formatWon(absVal);
      var color = row.value > 0 ? 'plus' : (row.value < 0 ? 'minus' : '');
      bdHtml += '<li>' +
        '<span class="b-label"><span class="dot" style="background:' + row.dot + '"></span>' + escapeHtml(row.label) + '</span>' +
        '<span class="b-value ' + color + '">' + shown + '</span>' +
        '</li>';
    }
    bdHtml += '<li class="total">' +
      '<span class="b-label">예상 순이익 · 마진율 ' + formatPct(res.marginRate) + '</span>' +
      '<span class="b-value ' + (res.netProfit >= 0 ? 'plus' : 'minus') + '">' + formatWon(res.netProfit) + '</span>' +
      '</li>';
    $('mr-breakdown').innerHTML = bdHtml;

    /* strategy */
    function ceilTo100(n) {
      return Math.ceil(n / 100) * 100;
    }
    var strat = '';
    if (res.breakEven !== null) {
      var be = ceilTo100(res.breakEven);
      strat += '<div class="strategy-card">' +
        '<span class="s-label">손익분기 판매가</span>' +
        '<span class="s-value">' + formatWon(be) + '</span>' +
        '<p class="s-note">' + (res.price >= be ? '현재 판매가는 손익분기보다 ' + formatWon(res.price - be) + ' 높아요.' : '현재 판매가는 손익분기보다 ' + formatWon(be - res.price) + ' 낮아요 — 가격을 올리거나 원가를 줄여야 해요.') + '</p>' +
        '</div>';
    } else {
      strat += '<div class="strategy-card"><span class="s-label">손익분기 판매가</span><span class="s-value">계산 불가</span><p class="s-note">수수료율 합이 100% 이상이에요.</p></div>';
    }
    if (res.targetPrice !== null) {
      var tp = ceilTo100(res.targetPrice);
      var gap = tp - res.price;
      strat += '<div class="strategy-card">' +
        '<span class="s-label">목표 마진 ' + res.target + '% 달성 판매가</span>' +
        '<span class="s-value">' + formatWon(tp) + '</span>' +
        '<p class="s-note">' + (gap > 0 ? '현재 판매가에서 ' + formatWon(gap) + ' 더 받아야 목표 마진에 닿아요.' : '현재 판매가로 목표 마진을 달성하고 있어요 (' + formatWon(-gap) + ' 여유).') + '</p>' +
        '</div>';
    } else {
      strat += '<div class="strategy-card"><span class="s-label">목표 마진 ' + res.target + '% 달성 판매가</span><span class="s-value">계산 불가</span><p class="s-note">목표 마진율과 수수료율의 합이 100% 이상이라 달성할 수 없어요. 목표 마진율을 낮춰 보세요.</p></div>';
    }
    strat += '<div class="strategy-card wide">' +
      '<span class="s-label">한 줄 진단</span>' +
      '<p class="s-note" style="font-size:0.88rem;color:var(--ink-2);margin-top:2px">' + escapeHtml(marginAdvice(res)) + '</p>' +
      '</div>';
    $('mr-strategy').innerHTML = strat;

    /* simulation table */
    var tableHtml = '<thead><tr><th>판매가</th><th>예상 순이익</th><th>마진율</th><th>판정</th></tr></thead><tbody>';
    for (var m = 0; m < res.sims.length; m++) {
      var sim = res.sims[m];
      var verdict = sim.profit <= 0 ? '손해' : (sim.margin < 10 ? '위험' : (sim.margin < 20 ? '주의' : '양호'));
      tableHtml += '<tr' + (sim.isBase ? ' class="is-base"' : '') + '>' +
        '<td>' + formatWon(sim.price) + ' <span style="color:var(--dim);font-size:0.74rem">' + sim.label + '</span></td>' +
        '<td class="' + (sim.profit >= 0 ? 'pos' : 'neg') + '">' + formatWon(sim.profit) + '</td>' +
        '<td>' + formatPct(sim.margin) + '</td>' +
        '<td>' + verdict + '</td>' +
        '</tr>';
    }
    tableHtml += '</tbody>';
    $('mr-sim').innerHTML = tableHtml;

    if ($('margin-result')) $('margin-result').hidden = false;
    if ($('margin-empty')) $('margin-empty').hidden = true;
  }

  function marginAdvice(res) {
    if (res.netProfit <= 0) {
      return '판매할수록 손해예요. 판매가를 ' + formatWon(Math.max(0, (res.breakEven || 0) - res.price)) + ' 올리거나, 원가·배송비·광고비를 먼저 점검해 보세요.';
    }
    if (res.marginRate < 10) {
      return '마진율이 10% 미만이에요. 반품·광고비가 조금만 늘어도 적자로 돌아설 수 있으니 가격 인상이나 묶음 판매를 검토하세요.';
    }
    if (res.marginRate < 20) {
      return '지금은 남지만 여유가 크지 않아요. 목표 마진 판매가까지 조금 올리거나, 포장·배송비를 다이어트해 보세요.';
    }
    if (res.marginRate < 35) {
      return '건강한 마진 구조예요. 이 마진율을 유지하면서 광고 테스트를 늘려 볼 수 있어요.';
    }
    return '마진율이 아주 좋아요. 지금 구조라면 소폭 할인 이벤트나 광고 확장을 시도해 볼 만해요.';
  }

  function marginToText(res) {
    var input = res.input;
    var lines = [
      '[셀러카피랩 마진 계산 결과]',
      '판매가: ' + formatWon(res.price),
      '상품 원가: ' + formatWon(input.cost),
      '배송비(내 부담): ' + formatWon(input.shipping),
      '포장·부자재: ' + formatWon(input.packing),
      '채널 수수료: ' + input.fee + '% (' + formatWon(res.feeAmount) + ')',
      '결제·기타 수수료: ' + input.etc + '%',
      '광고비: ' + formatWon(input.ad),
      '반품률: ' + input.returnRate + '% (예상 손실 ' + formatWon(res.returnCost) + ')',
      '----------------------------------------',
      '예상 순이익: ' + formatWon(res.netProfit),
      '마진율: ' + formatPct(res.marginRate) + ' (' + res.ratingLabel + ')',
      '손익분기 판매가: ' + (res.breakEven !== null ? formatWon(Math.ceil(res.breakEven / 100) * 100) : '계산 불가'),
      '목표 마진 ' + res.target + '% 판매가: ' + (res.targetPrice !== null ? formatWon(Math.ceil(res.targetPrice / 100) * 100) : '계산 불가'),
      '========================================',
      res.sims.map(function (s) {
        return s.label + ' ' + formatWon(s.price) + ' → 순이익 ' + formatWon(s.profit) + ' / 마진율 ' + formatPct(s.margin);
      }).join('\n'),
      '',
      '※ 참고용 시뮬레이션이며 부가세·소득세·카테고리별 실제 수수료는 반영되지 않습니다.'
    ];
    return lines.join('\n');
  }

  var MARGIN_EXAMPLE = { price: 19900, cost: 8000, shipping: 3000, packing: 500, channel: '4.5', fee: 4.5, etc: 1.5, ad: 0, returnRate: 5, target: 25 };

  function fillMarginForm(data) {
    $('m-price').value = data.price === undefined ? '' : String(data.price);
    $('m-cost').value = data.cost === undefined ? '' : String(data.cost);
    $('m-shipping').value = String(data.shipping);
    $('m-packing').value = String(data.packing);
    $('m-channel').value = data.channel;
    $('m-fee').value = String(data.fee);
    $('m-etc').value = String(data.etc);
    $('m-ad').value = String(data.ad);
    $('m-return').value = String(data.returnRate);
    $('m-target').value = String(data.target);
  }

  function handleMarginSubmit(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var input = readMarginForm();
    var errors = validateMargin(input);
    showMarginErrors(errors);
    if (errors.price || errors.cost || errors.fee) {
      var focusId = errors.price ? 'm-price' : (errors.cost ? 'm-cost' : 'm-fee');
      if ($(focusId) && $(focusId).focus) $(focusId).focus();
      return;
    }
    var res = calcMargin(input);
    renderMarginResult(res);
    lastMarginResult = res;
  }

  var lastMarginResult = null;

  function initMargin() {
    var form = $('margin-form');
    if (form) form.addEventListener('submit', handleMarginSubmit);

    var channel = $('m-channel');
    if (channel) {
      channel.addEventListener('change', function () {
        var v = channel.value;
        if (v !== 'custom' && $('m-fee')) $('m-fee').value = v;
      });
    }

    var feeInput = $('m-fee');
    if (feeInput) {
      feeInput.addEventListener('input', function () {
        if (!channel) return;
        var v = String(feeInput.value);
        channel.value = MARGIN_PRESETS[v] ? v : 'custom';
      });
    }

    var exampleBtn = $('m-example');
    if (exampleBtn) {
      exampleBtn.addEventListener('click', function () {
        fillMarginForm(MARGIN_EXAMPLE);
        handleMarginSubmit(null);
      });
    }

    var resetBtn = $('m-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        fillMarginForm({ price: '', cost: '', shipping: 3000, packing: 500, channel: '4.5', fee: 4.5, etc: 1.5, ad: 0, returnRate: 5, target: 25 });
        showMarginErrors({});
        if ($('margin-result')) $('margin-result').hidden = true;
        if ($('margin-empty')) $('margin-empty').hidden = false;
      });
    }

    var copyBtn = $('mr-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        if (!lastMarginResult) return;
        copyText(marginToText(lastMarginResult)).then(function (ok) {
          showToast(ok ? '계산 결과를 복사했어요' : '복사에 실패했어요.');
        });
      });
    }
  }

  /* ============================ 5-2. 솔로팀랩 전환 퍼널 CONFIG ============================ */

  var PENDING_LABEL = {
    ebookUrl: '전자책 판매 링크 연결 전이에요. 곧 열릴 예정이에요.',
    agencyUrl: '셀러 자동화 세팅 문의 링크 연결 전이에요. 아래 Pro 팩 사전 신청을 이용해 주세요.',
    proInquiryUrl: '견적 문의 링크 연결 전이에요. 신청 내용을 복사해 전달해 주세요.'
  };

  function getConfigUrl(key) {
    if (key === 'proInquiryUrl') {
      if (isValidHttpUrl(CONFIG.proInquiryUrl)) return String(CONFIG.proInquiryUrl).trim();
      if (isValidHttpUrl(CONFIG.agencyUrl)) return String(CONFIG.agencyUrl).trim();
      return '';
    }
    return isValidHttpUrl(CONFIG[key]) ? String(CONFIG[key]).trim() : '';
  }

  function hydrateConfigLinks() {
    var links = document.querySelectorAll('[data-config-link]');
    for (var i = 0; i < links.length; i++) {
      var el = links[i];
      var key = el.getAttribute('data-config-link');
      var url = getConfigUrl(key);
      if (url) {
        el.href = url;
        el.classList.remove('is-pending');
        el.removeAttribute('aria-disabled');
        el.title = '';
      } else {
        el.href = '#';
        el.classList.add('is-pending');
        el.setAttribute('aria-disabled', 'true');
        el.title = '링크 연결 전';
      }
      el.addEventListener('click', function (ev) {
        var linkKey = this.getAttribute('data-config-link');
        if (!getConfigUrl(linkKey)) {
          ev.preventDefault();
          showToast(PENDING_LABEL[linkKey] || '링크 연결 전이에요. 곧 열릴 예정이에요.');
        }
      });
    }
    var chips = document.querySelectorAll('[data-pending-for]');
    for (var j = 0; j < chips.length; j++) {
      var chip = chips[j];
      var chipKey = chip.getAttribute('data-pending-for');
      chip.hidden = !!getConfigUrl(chipKey);
    }
  }

  function initFunnel() {
    hydrateConfigLinks();
    var openBtns = document.querySelectorAll('[data-open-pro]');
    for (var i = 0; i < openBtns.length; i++) {
      openBtns[i].addEventListener('click', function () {
        var target = $('pro');
        if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if ($('pro-form') && !$('pro-form').hidden && $('p-name')) {
          setTimeout(function () {
            if ($('p-name') && $('p-name').focus) $('p-name').focus();
          }, 380);
        }
      });
    }
  }

  /* ============================ 5-3. Pro 팩 사전 신청 ============================ */

  var PRO_STORAGE_KEY = 'sellercopy.pro.v1';
  var lastProRecord = null;

  function readProForm() {
    var interests = [];
    var boxes = document.querySelectorAll('#pro-form input[name="interest"]:checked');
    for (var i = 0; i < boxes.length; i++) interests.push(boxes[i].value);
    return {
      name: $('p-name') ? $('p-name').value.trim() : '',
      contact: $('p-contact') ? $('p-contact').value.trim() : '',
      channel: $('p-channel') ? $('p-channel').value : '스마트스토어',
      interests: interests,
      message: $('p-message') ? $('p-message').value.trim() : '',
      consent: $('p-consent') ? $('p-consent').checked : false
    };
  }

  function validatePro(data) {
    var errors = {};
    var name = String(data.name || '').trim();
    if (!name) errors.name = '이름을 입력해 주세요.';
    else if (name.length > 20) errors.name = '이름은 20자 이하로 입력해 주세요.';
    var contact = String(data.contact || '').trim();
    if (!contact) errors.contact = '연락처를 입력해 주세요.';
    else if (!isValidContact(contact)) errors.contact = '휴대폰 번호(01로 시작) 또는 이메일 형식으로 입력해 주세요.';
    if (!data.consent) errors.consent = '개인정보 수집·이용에 동의해 주세요.';
    return errors;
  }

  function showProErrors(errors) {
    var map = { name: 'err-p-name', contact: 'err-p-contact', consent: 'err-p-consent' };
    var keys = ['name', 'contact', 'consent'];
    for (var i = 0; i < keys.length; i++) {
      var el = $(map[keys[i]]);
      if (el) {
        el.textContent = errors[keys[i]] || '';
        el.hidden = !errors[keys[i]];
      }
    }
    var inputIds = { name: 'p-name', contact: 'p-contact', consent: 'p-consent' };
    for (var k in inputIds) {
      if (!Object.prototype.hasOwnProperty.call(inputIds, k)) continue;
      var inp = $(inputIds[k]);
      if (inp && inp.setAttribute) inp.setAttribute('aria-invalid', errors[k] ? 'true' : 'false');
    }
  }

  function makeProId(now) {
    var y = String(now.getFullYear()).slice(-2);
    var m = pad2(now.getMonth() + 1);
    var d = pad2(now.getDate());
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var code = '';
    for (var i = 0; i < 4; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return 'SP-' + y + m + d + '-' + code;
  }

  function buildProRecord(data, now) {
    return {
      id: makeProId(now),
      createdAt: now.toISOString(),
      name: data.name.trim(),
      contact: data.contact.trim(),
      channel: data.channel,
      interests: data.interests.slice(),
      message: data.message.trim(),
      consent: true
    };
  }

  function saveProRecord(record) {
    try {
      var raw = window.localStorage.getItem(PRO_STORAGE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) list = [];
      list.unshift(record);
      if (list.length > 20) list = list.slice(0, 20);
      window.localStorage.setItem(PRO_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
      /* 저장소를 쓸 수 없으면 넘어감 */
    }
  }

  function proRecordToText(record) {
    var created = '';
    if (record.createdAt) {
      var dt = new Date(record.createdAt);
      if (!isNaN(dt.getTime())) created = dt.getFullYear() + '.' + pad2(dt.getMonth() + 1) + '.' + pad2(dt.getDate());
    }
    var lines = [
      '[셀러카피랩 Pro 팩 사전 신청]',
      '접수번호: ' + record.id,
      '이름: ' + record.name,
      '연락처: ' + record.contact,
      '판매 채널: ' + record.channel,
      '관심 기능: ' + (record.interests.length ? record.interests.join(', ') : '미선택'),
      '문의 내용: ' + (record.message || '없음'),
      '접수일: ' + created
    ];
    var inquiryUrl = getConfigUrl('proInquiryUrl');
    if (inquiryUrl) lines.push('문의 링크: ' + inquiryUrl);
    return lines.join('\n');
  }

  function setProSyncStatus(state) {
    var el = $('pro-sync-status');
    if (!el) return;
    var text = '';
    if (state === 'idle') {
      text = isValidHttpUrl(CONFIG.webhookUrl) ? '' : '자동 전송 연결 전 — 신청 내용 복사를 이용해 주세요.';
    } else if (state === 'sending') {
      text = '운영자에게 전송하는 중…';
    } else if (state === 'ok') {
      text = '운영자에게 전송되었어요. ✓';
    } else if (state === 'fail') {
      text = '자동 전송에 실패했어요. 신청 내용을 복사해 전달해 주세요.';
    }
    el.textContent = text;
    el.className = 'sync-status' + (state && state !== 'idle' ? ' is-' + state : '');
  }

  function sendProToWebhook(record) {
    var url = String(CONFIG.webhookUrl || '').trim();
    if (!isValidHttpUrl(url)) {
      setProSyncStatus('idle');
      return;
    }
    setProSyncStatus('sending');
    var payload = {
      type: 'sellercopy_pro',
      id: record.id,
      createdAt: record.createdAt,
      name: record.name,
      contact: record.contact,
      channel: record.channel,
      interests: record.interests.join(', '),
      message: record.message,
      inquiryText: proRecordToText(record)
    };
    try {
      if (typeof fetch !== 'function') throw new Error('fetch unavailable');
      var body = [];
      Object.keys(payload).forEach(function (k) {
        body.push(encodeURIComponent(k) + '=' + encodeURIComponent(payload[k] == null ? '' : String(payload[k])));
      });
      body.push('payload=' + encodeURIComponent(JSON.stringify(payload)));
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: body.join('&'),
        keepalive: true
      }).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'ERR'));
        if (lastProRecord === record) setProSyncStatus('ok');
      }).catch(function () {
        if (lastProRecord === record) setProSyncStatus('fail');
      });
    } catch (e) {
      if (lastProRecord === record) setProSyncStatus('fail');
    }
  }

  function showProDone(record) {
    lastProRecord = record;
    if ($('pro-id')) $('pro-id').textContent = record.id;
    if ($('pro-name')) $('pro-name').textContent = record.name;
    if ($('pro-contact')) $('pro-contact').textContent = record.contact;
    if ($('pro-channel')) $('pro-channel').textContent = record.channel;
    if ($('pro-interests')) $('pro-interests').textContent = record.interests.length ? record.interests.join(', ') : '미선택';
    if ($('pro-message')) $('pro-message').textContent = record.message || '—';
    setProSyncStatus('idle');
    if ($('pro-form')) $('pro-form').hidden = true;
    if ($('pro-done')) $('pro-done').hidden = false;
    var doneEl = $('pro-done');
    if (doneEl && doneEl.scrollIntoView) doneEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    sendProToWebhook(record);
  }

  function resetProForm() {
    var form = $('pro-form');
    if (form && form.reset) form.reset();
    showProErrors({});
    if ($('pro-done')) $('pro-done').hidden = true;
    if ($('pro-form')) $('pro-form').hidden = false;
    if ($('p-name') && $('p-name').focus) $('p-name').focus();
  }

  function handleProSubmit(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var data = readProForm();
    var errors = validatePro(data);
    showProErrors(errors);
    if (Object.keys(errors).length > 0) {
      var first = errors.name ? 'p-name' : (errors.contact ? 'p-contact' : 'p-consent');
      if ($(first) && $(first).focus) $(first).focus();
      return;
    }
    var record = buildProRecord(data, new Date());
    saveProRecord(record);
    showProDone(record);
    showToast('Pro 팩 사전 신청이 접수되었어요');
  }

  function initPro() {
    var form = $('pro-form');
    if (form) form.addEventListener('submit', handleProSubmit);
    var copyBtn = $('pro-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        if (!lastProRecord) return;
        copyText(proRecordToText(lastProRecord)).then(function (ok) {
          showToast(ok ? '신청 내용을 복사했어요. 문의처에 붙여 넣어 주세요.' : '복사에 실패했어요. 직접 선택해 복사해 주세요.');
        });
      });
    }
    var newBtn = $('pro-new');
    if (newBtn) newBtn.addEventListener('click', resetProForm);
  }

  /* ============================ 6. 탭 ============================ */

  function activateTab(name) {
    var isGen = name !== 'margin';
    var tabGen = $('tab-generator');
    var tabMar = $('tab-margin');
    var panelGen = $('panel-generator');
    var panelMar = $('panel-margin');
    if (!tabGen || !tabMar || !panelGen || !panelMar) return;

    tabGen.classList.toggle('is-active', isGen);
    tabMar.classList.toggle('is-active', !isGen);
    tabGen.setAttribute('aria-selected', isGen ? 'true' : 'false');
    tabMar.setAttribute('aria-selected', isGen ? 'false' : 'true');
    panelGen.hidden = !isGen;
    panelMar.hidden = isGen;
  }

  function initTabs() {
    var tabGen = $('tab-generator');
    var tabMar = $('tab-margin');
    if (tabGen) tabGen.addEventListener('click', function () { activateTab('generator'); });
    if (tabMar) tabMar.addEventListener('click', function () { activateTab('margin'); });

    var navGen = $('nav-generator');
    var navMar = $('nav-margin');
    if (navGen) navGen.addEventListener('click', function () { activateTab('generator'); });
    if (navMar) navMar.addEventListener('click', function () { activateTab('margin'); });

    if (typeof window !== 'undefined' && window.location && window.location.hash === '#margin') {
      activateTab('margin');
    } else {
      activateTab('generator');
    }
  }

  /* ============================ 7. 초기화 ============================ */

  function init() {
    initTabs();
    initGenerator();
    initMargin();
    initFunnel();
    initPro();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* 테스트/확장용 공개 API */
  var SellerCopyLab = {
    config: CONFIG,
    getConfigUrl: getConfigUrl,
    hydrateConfigLinks: hydrateConfigLinks,
    readProForm: readProForm,
    validatePro: validatePro,
    proRecordToText: proRecordToText,
    generateCopy: generateCopy,
    calcMargin: calcMargin,
    validateGenerator: validateGenerator,
    validateMargin: validateMargin,
    normalizeMarginInput: normalizeMarginInput,
    readGeneratorForm: readGeneratorForm,
    readMarginForm: readMarginForm,
    renderGenerated: renderGenerated,
    renderMarginResult: renderMarginResult,
    handleGeneratorSubmit: handleGeneratorSubmit,
    handleMarginSubmit: handleMarginSubmit,
    marginToText: marginToText,
    commaNum: commaNum,
    formatWon: formatWon,
    formatPct: formatPct,
    josa: josa,
    splitList: splitList,
    activateTab: activateTab
  };

  if (typeof window !== 'undefined') window.SellerCopyLab = SellerCopyLab;
})();
