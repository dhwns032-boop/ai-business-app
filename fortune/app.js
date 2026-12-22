/* =====================================================================
   [운영 설정 CONFIG] — 아래 값만 채우면 결제·연락 화면이 바로 켜집니다.
   ---------------------------------------------------------------------
   · kakaoOpenChatUrl  : 카카오톡 오픈채팅방 주소 (예: https://open.kakao.com/o/xxxxxxx)
   · naverSmartStoreUrl: 네이버 스마트스토어 상담 상품/주문 페이지 주소
   · bankInfo          : 입금 계좌 { bank: '국민은행', account: '000-0000-0000', holder: '예금주' }
                         (문자열 한 줄로 넣어도 됩니다. 비워 두면 '계좌 정보 연결 전'으로 표시)
   · webhookUrl        : 접수 내용을 POST로 받을 주소
                         (Google Apps Script 웹앱 / Formspree 등 · 비워 두면 전송하지 않음)
   ※ 비워 둔 항목은 화면에 '연결 전' 안내가 표시되거나(오픈채팅·계좌) 해당 버튼이 숨겨집니다(스마트스토어).
   ===================================================================== */
var CONFIG = {
  kakaoOpenChatUrl: 'https://open.kakao.com/o/sUvioB2i',
  naverSmartStoreUrl: '',
  bankInfo: {
    bank: '카카오뱅크',
    account: '3333393356378',
    holder: '노바리뉴어스'
  },
  webhookUrl: 'https://formspree.io/f/xpproayb'
};

/* =====================================================================
   달빛결 — 사주·운세·타로 상담 체험 페이지 스크립트
   - 외부 라이브러리/서버 없이 브라우저에서 단독 실행
   - 사주 간이 만세력(년·월·일·시 기둥 + 오행 분포)
   - 오늘 일진과 일간의 관계로 오늘의 운세 생성
   - 22장 메이저 타로 3장 스프레드(정방향/역방향 해석)
   - 심층 상담 접수 폼(검증 → 접수번호 발급 → 접수 확인 UI)
   - 상품화: 접수 즉시 금액·입금 계좌·카카오톡/스토어 연결·주문서 복사·웹훅 전송
   ===================================================================== */
(function () {
  'use strict';

  /* ============================ 1. 상수 ============================ */

  var STEMS = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
  var STEM_HANJA = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var BRANCHES = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
  var BRANCH_HANJA = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var STEM_ELEMENT = ['목', '목', '화', '화', '토', '토', '금', '금', '수', '수'];
  var BRANCH_ELEMENT = ['수', '토', '목', '목', '토', '화', '화', '토', '금', '금', '토', '수'];
  var ELEMENTS = ['목', '화', '토', '금', '수'];
  var ELEMENT_HANJA = { 목: '木', 화: '火', 토: '土', 금: '金', 수: '水' };
  var ELEMENT_CLASS = { 목: 'el-mok', 화: 'el-hwa', 토: 'el-to', 금: 'el-geum', 수: 'el-su' };
  var GENERATES = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' };
  var CONTROLS = { 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' };
  var ZODIAC = ['쥐', '소', '호랑이', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '개', '돼지'];
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  /* 절기(입춘·경칩 등)가 걸리는 대략적인 날짜(양력 월별). 경계일은 ±1일 오차 가능. */
  var SOLAR_TERM_DAY = [6, 4, 6, 5, 6, 6, 7, 8, 8, 8, 8, 7];

  var STEM_PROFILE = {
    갑: { title: '큰 나무', desc: '곧게 뻗는 큰 나무처럼 주도적이고 책임감이 강해요. 시작하는 힘이 크고, 자존심이 높아 쉽게 굽히지 않는 면이 있어요.', keywords: ['주도', '성장', '원칙'] },
    을: { title: '덩굴과 화초', desc: '부드럽게 휘어지지만 끈질긴 생명력의 소유자예요. 눈치가 빠르고 협업을 잘하며, 마음의 중심을 잡는 것이 숙제예요.', keywords: ['유연', '협력', '감성'] },
    병: { title: '태양', desc: '밝고 열정적이며 숨기지 않는 타입이에요. 사람들을 끌어당기는 힘이 있지만, 감정의 기복을 다스리면 더 좋아요.', keywords: ['열정', '표현', '사교'] },
    정: { title: '촛불과 별', desc: '작은 불꽃처럼 섬세하고 직관적이에요. 겉은 차분해도 속마음은 뜨거워, 곁을 지키는 사람에게는 누구보다 따뜻해요.', keywords: ['섬세', '직관', '헌신'] },
    무: { title: '산', desc: '묵직하고 신뢰가 가는 타입이에요. 쉽게 흔들리지 않지만, 변화에 대한 문을 조금 열어 두면 세계가 더 넓어져요.', keywords: ['안정', '신뢰', '포용'] },
    기: { title: '밭과 흙', desc: '부드럽고 현실적이며 사람을 잘 챙겨요. 속을 잘 드러내지 않으니, 가끔은 솔직하게 표현하는 연습이 필요해요.', keywords: ['현실', '배려', '인내'] },
    경: { title: '강철과 칼', desc: '결단력 있고 의리가 강해요. 옳고 그름이 분명해 직설적일 수 있으니, 말의 온도를 조금만 낮추면 좋아요.', keywords: ['결단', '의리', '정의'] },
    신: { title: '보석', desc: '예민하고 심미안이 뛰어나요. 완벽을 바라다 스스로 지치기 쉬우니, 있는 그대로를 받아들이는 힘이 필요해요.', keywords: ['심미', '정교', '자존'] },
    임: { title: '바다와 강', desc: '스케일이 크고 포용력이 있어요. 생각이 많아지기 쉬우니, 지금 당장 할 수 있는 한 가지에 집중해 보세요.', keywords: ['포용', '큰 그림', '유동'] },
    계: { title: '이슬과 빗물', desc: '감수성이 풍부하고 상상력이 뛰어나요. 주변의 감정을 잘 흡수하니, 나만의 회복 루틴을 챙겨야 해요.', keywords: ['감수성', '상상', '치유'] }
  };

  /* 오늘 일진의 오행과 내 일간의 오행 관계(십신 5분류) */
  var RELATIONS = {
    인성: {
      label: '나를 돕는 기운',
      title: '도움과 귀인이 들어오는 날',
      desc: '오늘의 기운이 나를 낳아 주는 인성의 날이에요. 누군가의 조언이나 작은 도움에서 실마리를 찾기 쉬워요.',
      keywords: ['귀인', '회복', '배움'],
      base: 78,
      bias: { 재물: 2, 애정: 3, 직장: 4, 건강: 6, 관계: 6 },
      advice: '오늘은 혼자 끙끙대기보다 먼저 연락해 보세요. {time}에 작은 루틴으로 {item을} 추천해요.'
    },
    비화: {
      label: '나와 같은 기운',
      title: '동료와 기회가 모이는 날',
      desc: '오늘의 기운이 나와 같은 비화의 날이에요. 비슷한 사람들과 어울리거나 함께하는 일에서 힘이 나요.',
      keywords: ['동료', '협력', '기회'],
      base: 74,
      bias: { 재물: 3, 애정: 5, 직장: 4, 건강: 2, 관계: 8 },
      advice: '혼자보다 둘이서 할 때 더 잘 풀려요. {time}에 작은 루틴으로 {item을} 추천해요.'
    },
    식상: {
      label: '내 기운을 쓰는 기운',
      title: '표현과 행동이 빛을 보는 날',
      desc: '오늘의 기운이 나에게서 나오는 식상의 날이에요. 표현하고 시도하는 만큼 결과가 따라와요.',
      keywords: ['표현', '시도', '창작'],
      base: 72,
      bias: { 재물: 0, 애정: 6, 직장: 3, 건강: 1, 관계: 4 },
      advice: '머릿속에만 두지 말고 하나라도 밖으로 꺼내 보세요. 오늘 {time}에는 작은 루틴으로 {item을} 추천해요.'
    },
    재성: {
      label: '내가 다루는 기운',
      title: '주도권과 성과를 쥐는 날',
      desc: '오늘의 기운이 내가 다루는 재성의 날이에요. 일과 돈을 쥐고 흔드는 감각이 살아나요.',
      keywords: ['성과', '실행', '수확'],
      base: 76,
      bias: { 재물: 9, 애정: 1, 직장: 5, 건강: 0, 관계: 2 },
      advice: '망설이던 일을 오늘 처리하면 성과가 남아요. {time}에 작은 루틴으로 {item을} 추천해요.'
    },
    관성: {
      label: '나를 누르는 기운',
      title: '긴장 속에서 다져지는 날',
      desc: '오늘의 기운이 나를 누르는 관성의 날이에요. 압박과 책임감이 커질 수 있지만, 차분히 하면 내 실력이 됩니다.',
      keywords: ['책임', '절제', '점검'],
      base: 62,
      bias: { 재물: 1, 애정: -2, 직장: 6, 건강: -4, 관계: -2 },
      advice: '큰 결정은 조금 미루고 점검부터 하세요. 오늘 {time}에는 작은 루틴으로 {item을} 추천해요.'
    }
  };

  var LUCKY_COLORS = ['크림 화이트', '세이지 그린', '딥 네이비', '버건디', '애프리콧', '라벤더', '샴페인 골드', '스카이 블루', '차콜 그레이'];
  var LUCKY_DIRECTIONS = ['동쪽', '서쪽', '남쪽', '북쪽', '남동쪽', '북서쪽'];
  var LUCKY_ITEMS = ['따뜻한 차 한 잔', '손글씨 메모', '노란색 소품', '짧은 산책', '좋아하는 향', '새로운 카페', '음악 플레이리스트', '작은 화분', '정리된 책상'];
  var LUCKY_TIMES = ['오전 7~9시', '오전 10~12시', '점심 후 13~15시', '오후 15~17시', '저녁 19~21시', '밤 22시 이후'];

  /* 22장 메이저 아르카나 — 타로 심볼·정방향/역방향 해석 */
  var TAROT = [
    { no: 0, roman: '0', name: '바보', en: 'The Fool', symbol: '🃏', upright: { keywords: ['새 출발', '자유', '모험'], text: '아무것도 정해지지 않았기에 가능성이 가장 큰 카드예요. 완벽한 계획을 기다리기보다 가벼운 한 걸음이 오늘의 운을 열어 줍니다.' }, reversed: { keywords: ['섣부름', '우유부단'], text: '준비 없이 뛰어들거나, 반대로 시작도 못 하고 맴돌 수 있어요. 작은 것 하나만 정하고 출발해 보세요.' } },
    { no: 1, roman: 'I', name: '마법사', en: 'The Magician', symbol: '🪄', upright: { keywords: ['실행력', '재능', '표현'], text: '필요한 도구는 이미 손안에 있어요. 머릿속 구상을 오늘 안에 하나라도 눈에 보이게 옮기면 흐름이 바뀝니다.' }, reversed: { keywords: ['산만함', '과장'], text: '말이 앞서거나 여러 일을 한꺼번에 벌이기 쉬워요. 하나를 골라 끝까지 해 보세요.' } },
    { no: 2, roman: 'II', name: '여사제', en: 'The High Priestess', symbol: '🔮', upright: { keywords: ['직관', '비밀', '관찰'], text: '겉으로 드러난 것보다 느낌이 먼저 맞는 날이에요. 서둘러 답을 내기보다 잠깐 멈춰 흐름을 읽어 보세요.' }, reversed: { keywords: ['답답함', '불신'], text: '직감을 무시하거나 누군가를 의심하다 지치기 쉬워요. 사실 확인 전에 단정하지 않는 편이 좋습니다.' } },
    { no: 3, roman: 'III', name: '여황제', en: 'The Empress', symbol: '🌹', upright: { keywords: ['풍요', '돌봄', '창조'], text: '따뜻한 기운이 주변을 채우는 날이에요. 나와 가까운 사람을 챙기고, 감각적인 것을 곁에 두면 운이 더해집니다.' }, reversed: { keywords: ['과의존', '무기력'], text: '너무 많은 것을 감당하려다 지칠 수 있어요. 오늘은 나에게 먼저 여유를 주세요.' } },
    { no: 4, roman: 'IV', name: '황제', en: 'The Emperor', symbol: '🏛️', upright: { keywords: ['질서', '책임', '결단'], text: '원칙과 계획이 힘을 발휘하는 날이에요. 미뤄 둔 일정이나 예산을 정리하면 단단한 성과가 남습니다.' }, reversed: { keywords: ['독선', '통제'], text: '고집이 소통을 막을 수 있어요. 내 방식만 고집하지 말고 한 번은 상대의 말을 들어 보세요.' } },
    { no: 5, roman: 'V', name: '교황', en: 'The Hierophant', symbol: '🗝️', upright: { keywords: ['전통', '조언', '배움'], text: '익숙한 방법이나 경험자의 조언이 답이 되는 날이에요. 혼자 고민하지 말고 잘 아는 사람에게 물어보세요.' }, reversed: { keywords: ['형식', '고정관념'], text: '틀에 박힌 방식이 답답하게 느껴질 수 있어요. 규칙의 이유를 한 번 따져 보면 새 길이 보입니다.' } },
    { no: 6, roman: 'VI', name: '연인', en: 'The Lovers', symbol: '💞', upright: { keywords: ['관계', '선택', '조화'], text: '마음이 통하는 사람과의 관계가 빛나는 날이에요. 결정을 앞두고 있다면 가슴이 편한 쪽을 골라 보세요.' }, reversed: { keywords: ['갈등', '우유부단'], text: '선택을 미루다 기회를 놓치거나, 말이 어긋나 오해가 생길 수 있어요. 솔직하게 한 문장 먼저 꺼내 보세요.' } },
    { no: 7, roman: 'VII', name: '전차', en: 'The Chariot', symbol: '🏇', upright: { keywords: ['추진력', '승리', '집중'], text: '한 방향으로 밀어붙이면 성과가 나는 날이에요. 목표를 하나로 좁히고 속도를 내 보세요.' }, reversed: { keywords: ['방향 상실', '급함'], text: '속도만 앞서다 엉뚱한 곳에 도착할 수 있어요. 출발 전에 목적지를 한 번 확인하세요.' } },
    { no: 8, roman: 'VIII', name: '힘', en: 'Strength', symbol: '🦁', upright: { keywords: ['용기', '인내', '자신감'], text: '부드럽지만 강한 힘이 있는 날이에요. 화가 나는 순간에도 한 박자 참으면 더 좋은 결과가 따라옵니다.' }, reversed: { keywords: ['자신감 저하', '조급함'], text: '스스로를 의심하게 되는 순간이 와요. 작은 성공 하나를 떠올리며 힘을 다시 모아 보세요.' } },
    { no: 9, roman: 'IX', name: '은둔자', en: 'The Hermit', symbol: '🕯️', upright: { keywords: ['성찰', '정리', '지혜'], text: '잠시 빠져나와 혼자만의 시간을 가지기 좋은 날이에요. 정리 중에 중요한 답을 발견하게 됩니다.' }, reversed: { keywords: ['고립', '회피'], text: '혼자만의 시간이 길어지면 외로워질 수 있어요. 믿을 만한 한 사람에게는 마음을 열어 보세요.' } },
    { no: 10, roman: 'X', name: '운명의 수레바퀴', en: 'Wheel of Fortune', symbol: '🎡', upright: { keywords: ['전환', '기회', '흐름'], text: '흐름이 바뀌는 자리에서 예상치 못한 기회가 와요. 변화를 거스르기보다 올라타 보세요.' }, reversed: { keywords: ['정체', '반복'], text: '같은 자리를 맴도는 느낌이 들 수 있어요. 지금 반복되는 패턴 하나만 바꿔도 흐름이 달라집니다.' } },
    { no: 11, roman: 'XI', name: '정의', en: 'Justice', symbol: '⚖️', upright: { keywords: ['균형', '공정', '책임'], text: '원칙대로 처리하면 공정한 결과가 나오는 날이에요. 계약이나 분쟁이 있다면 근거를 꼼꼼히 챙기세요.' }, reversed: { keywords: ['편견', '불균형'], text: '한쪽으로 기울어진 판단이 나올 수 있어요. 내가 모르는 사실이 더 없는지 확인해 보세요.' } },
    { no: 12, roman: 'XII', name: '매달린 사람', en: 'The Hanged Man', symbol: '⏳', upright: { keywords: ['멈춤', '관점 전환', '통찰'], text: '멈춰 있는 시간 자체가 답이 되는 날이에요. 관점을 한 번 뒤집어 보면 그동안 안 보이던 길이 나옵니다.' }, reversed: { keywords: ['미련', '정체'], text: '알면서도 놓지 못하는 것이 있을 수 있어요. 정말 원하는 것인지 스스로에게 물어보세요.' } },
    { no: 13, roman: 'XIII', name: '죽음', en: 'Death', symbol: '💀', upright: { keywords: ['끝', '변화', '재생'], text: '오래된 것을 정리하고 새로 시작하기 좋은 날이에요. 한 장을 넘기면 생각보다 가벼워집니다.' }, reversed: { keywords: ['변화 거부', '집착'], text: '바뀌어야 할 것을 붙잡고 있기 쉬워요. 작은 정리 하나부터 시도해 보세요.' } },
    { no: 14, roman: 'XIV', name: '절제', en: 'Temperance', symbol: '🏺', upright: { keywords: ['균형', '회복', '조화'], text: '감정과 속도를 조절하면 일이 매끄럽게 풀려요. 오늘은 무리하지 않고 리듬을 지키는 것이 최고의 전략입니다.' }, reversed: { keywords: ['과함', '산만함'], text: '욕심이나 과한 일정이 탈을 만들 수 있어요. 하나를 덜어내면 오히려 잘 됩니다.' } },
    { no: 15, roman: 'XV', name: '악마', en: 'The Devil', symbol: '😈', upright: { keywords: ['욕망', '집착', '유혹'], text: '하고 싶은 마음이 강해져 지출이나 약속이 커지기 쉬운 날이에요. 한 번 더 생각하고 누르는 것이 이득입니다.' }, reversed: { keywords: ['해방', '극복'], text: '나를 붙잡던 습관이나 관계에서 벗어날 실마리가 보여요. 미련을 놓는 쪽을 골라 보세요.' } },
    { no: 16, roman: 'XVI', name: '탑', en: 'The Tower', symbol: '🗼', upright: { keywords: ['급변', '각성', '해체'], text: '예상치 못한 일로 흐름이 한 번에 바뀔 수 있어요. 무너진 것을 억지로 붙잡기보다 다시 세울 기회로 보세요.' }, reversed: { keywords: ['위기 모면', '지연'], text: '큰 문제는 피했지만 작은 균열은 남아 있어요. 귀찮더라도 지금 바로 손보는 편이 안전합니다.' } },
    { no: 17, roman: 'XVII', name: '별', en: 'The Star', symbol: '⭐', upright: { keywords: ['희망', '치유', '영감'], text: '어두운 구간이 지나고 빛이 들어오는 날이에요. 오래 미뤄 둔 소망을 다시 꺼내 보세요.' }, reversed: { keywords: ['의심', '기대 저하'], text: '기대만큼 안 풀려 마음이 가라앉을 수 있어요. 눈에 보이는 작은 진전부터 세어 보세요.' } },
    { no: 18, roman: 'XVIII', name: '달', en: 'The Moon', symbol: '🌙', upright: { keywords: ['불안', '환상', '직감'], text: '확실하지 않은 일 때문에 마음이 흔들리기 쉬운 날이에요. 중요한 결정은 하루 지나서 해도 늦지 않습니다.' }, reversed: { keywords: ['혼란 극복', '진실'], text: '안개가 걷히고 사실이 드러나요. 피하던 대화를 꺼내면 오히려 편해집니다.' } },
    { no: 19, roman: 'XIX', name: '태양', en: 'The Sun', symbol: '☀️', upright: { keywords: ['기쁨', '성공', '활력'], text: '밝은 기운이 가득한 날이에요. 자신 있게 드러내고, 좋은 소식이 올 가능성이 큽니다.' }, reversed: { keywords: ['지연', '과한 낙관'], text: '기대보다 속도가 조금 느릴 수 있어요. 서두르지 말고 마무리를 챙기면 결실은 옵니다.' } },
    { no: 20, roman: 'XX', name: '심판', en: 'Judgement', symbol: '🎺', upright: { keywords: ['깨달음', '재도전', '결정'], text: '지난 일을 돌아보고 다시 시작하기 좋은 날이에요. 미뤄 둔 연락이나 제안에 답해 볼 만합니다.' }, reversed: { keywords: ['미련', '책망'], text: '과거의 실수에 마음이 묶일 수 있어요. 이미 끝난 일은 한 번 정리하고 오늘 할 일에 집중하세요.' } },
    { no: 21, roman: 'XXI', name: '세계', en: 'The World', symbol: '🌍', upright: { keywords: ['완성', '성취', '이루다'], text: '하나의 사이클이 매듭지어지는 날이에요. 마무리 결과를 확인하고 다음 목표를 세우면 좋습니다.' }, reversed: { keywords: ['미완성', '마무리'], text: '거의 다 왔는데 마지막 한 걸음이 아쉬울 수 있어요. 체크리스트로 누락을 점검해 보세요.' } }
  ];

  var POSITIONS = ['지금의 흐름', '현재의 핵심', '앞으로의 조언'];

  var CONSULT_PRODUCTS = ['타로 심층 5장', '종합 사주 풀이', '연애·궁합 풀이', '재물·사업운 풀이'];
  var CONSULT_PRODUCT_PRICE = {
    '타로 심층 5장': 29000,
    '종합 사주 풀이': 39000,
    '연애·궁합 풀이': 49000,
    '재물·사업운 풀이': 59000
  };
  var CONSULT_SLOTS = ['평일 오전 (10~12시)', '평일 오후 (13~18시)', '평일 저녁 (19~22시)', '주말 오전 (10~12시)', '주말 오후 (13~18시)', '아무 때나 괜찮아요'];
  var CONSULT_METHODS = ['카카오톡', '전화', '이메일'];
  var STORAGE_KEY = 'dalbit.consultations.v1';

  /* ============================ 2. 유틸 ============================ */

  function $(id) {
    return document.getElementById(id);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function pick(arr, rand) {
    return arr[Math.floor(rand() * arr.length)];
  }

  function hasBatchim(word) {
    var s = String(word || '').trim();
    if (!s) return false;
    var code = s.charCodeAt(s.length - 1);
    if (code < 0xAC00 || code > 0xD7A3) return false;
    return (code - 0xAC00) % 28 !== 0;
  }

  /* 받침 유무에 따라 조사를 붙인다. 예: josa('산책', '을', '를') → '산책을' */
  function josa(word, withBatchim, withoutBatchim) {
    var s = String(word || '').trim();
    if (!s) return '';
    return s + (hasBatchim(s) ? withBatchim : withoutBatchim);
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

  function shuffleArray(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toDateInputValue(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function formatDateKo(date) {
    return date.getFullYear() + '년 ' + (date.getMonth() + 1) + '월 ' + date.getDate() + '일 ' + WEEKDAYS[date.getDay()] + '요일';
  }

  function isValidDateStr(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    var p = String(s).split('-');
    var y = parseInt(p[0], 10);
    var m = parseInt(p[1], 10);
    var d = parseInt(p[2], 10);
    if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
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

  function isHttpUrl(url) {
    return /^https?:\/\/[^\s]+$/i.test(String(url || '').trim());
  }

  function getProductPrice(product) {
    var price = CONSULT_PRODUCT_PRICE[product];
    return typeof price === 'number' ? price : 0;
  }

  function getBankInfo() {
    var b = CONFIG.bankInfo;
    if (typeof b === 'string') {
      var s = b.trim();
      return { text: s, bank: '', account: s, holder: '' };
    }
    if (!b || typeof b !== 'object') return { text: '', bank: '', account: '', holder: '' };
    var bank = String(b.bank || '').trim();
    var account = String(b.account || '').trim();
    var holder = String(b.holder || '').trim();
    if (!bank && !account) return { text: '', bank: '', account: '', holder: '' };
    var text = [bank, account].filter(Boolean).join(' ');
    if (holder) text += ' (예금주 ' + holder + ')';
    return { text: text, bank: bank, account: account, holder: holder };
  }

  function showToast(message) {
    var el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    if (showToast._timer) clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      el.classList.remove('show');
    }, 2400);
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

  /* ==================== 3. 사주 간이 만세력 ==================== */

  function julianDayNumber(y, m, d) {
    var a = Math.floor((14 - m) / 12);
    var yy = y + 4800 - a;
    var mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }

  function classifyRelation(me, today) {
    if (me === today) return '비화';
    if (GENERATES[today] === me) return '인성';
    if (GENERATES[me] === today) return '식상';
    if (CONTROLS[me] === today) return '재성';
    if (CONTROLS[today] === me) return '관성';
    return '비화';
  }

  /**
   * 생년월일(양력)과 시(0~23, 모르면 null)로 사주 네 기둥을 계산한다.
   * 절기 경계는 대략값(±1일)이며, 23시 이후는 당일 일주를 그대로 쓴다.
   */
  function computeSaju(y, m, d, hour) {
    var yearForPillar = y;
    if (m < 2 || (m === 2 && d < 4)) yearForPillar = y - 1;
    var yearIdx = ((yearForPillar - 1984) % 60 + 60) % 60;
    var yearStem = yearIdx % 10;
    var yearBranch = yearIdx % 12;

    var monthOrder;
    if (d >= SOLAR_TERM_DAY[m - 1]) monthOrder = (m + 10) % 12;
    else monthOrder = (m + 9) % 12;
    var monthStem = (yearStem * 2 + 2 + monthOrder) % 10;
    var monthBranch = (monthOrder + 2) % 12;

    var jdn = julianDayNumber(y, m, d);
    var dayTotal = ((jdn + 49) % 60 + 60) % 60;
    var dayStem = dayTotal % 10;
    var dayBranch = dayTotal % 12;

    var hourPillar = null;
    if (hour !== null && typeof hour === 'number' && !isNaN(hour)) {
      var hourBranch = Math.floor(((hour + 1) % 24) / 2);
      var hourStem = (dayStem * 2 + hourBranch) % 10;
      hourPillar = { stem: hourStem, branch: hourBranch };
    }

    var letters = [
      { kind: '년', stem: yearStem, branch: yearBranch },
      { kind: '월', stem: monthStem, branch: monthBranch },
      { kind: '일', stem: dayStem, branch: dayBranch }
    ];
    if (hourPillar) letters.push({ kind: '시', stem: hourPillar.stem, branch: hourPillar.branch });

    var counts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
    for (var i = 0; i < letters.length; i++) {
      counts[STEM_ELEMENT[letters[i].stem]] += 1;
      counts[BRANCH_ELEMENT[letters[i].branch]] += 1;
    }

    var dominant = ELEMENTS.slice().sort(function (a, b) {
      return counts[b] - counts[a];
    })[0];
    var missing = ELEMENTS.filter(function (e) {
      return counts[e] === 0;
    });

    return {
      year: { stem: yearStem, branch: yearBranch },
      month: { stem: monthStem, branch: monthBranch },
      day: { stem: dayStem, branch: dayBranch },
      hour: hourPillar,
      letters: letters,
      counts: counts,
      total: letters.length * 2,
      dominant: dominant,
      missing: missing,
      dayStem: dayStem,
      dayStemElement: STEM_ELEMENT[dayStem],
      dayBranchElement: BRANCH_ELEMENT[dayBranch],
      zodiac: ZODIAC[yearBranch]
    };
  }

  /**
   * 오늘의 운세 생성 (같은 생일 + 같은 날짜 → 항상 같은 결과)
   * input: { y, m, d, hour (0~23 | null), today (Date, 선택) }
   */
  function buildFortune(input) {
    var today = input.today || new Date();
    var saju = computeSaju(input.y, input.m, input.d, input.hour);

    var tJdn = julianDayNumber(today.getFullYear(), today.getMonth() + 1, today.getDate());
    var tTotal = ((tJdn + 49) % 60 + 60) % 60;
    var tStem = tTotal % 10;
    var tBranch = tTotal % 12;
    var tElement = STEM_ELEMENT[tStem];

    var relationKey = classifyRelation(saju.dayStemElement, tElement);
    var relation = RELATIONS[relationKey];

    var todayKey = today.getFullYear() + '-' + (today.getMonth() + 1) + '-' + today.getDate();
    var birthKey = input.y + '-' + input.m + '-' + input.d + (input.hour === null ? '' : '-' + input.hour);
    var rand = mulberry32(hashString(birthKey + '|' + todayKey));

    var score = clamp(Math.round(relation.base + (rand() * 16 - 5)), 55, 97);

    var categories = [
      { key: '재물', label: '재물운', icon: '💰' },
      { key: '애정', label: '애정운', icon: '💗' },
      { key: '직장', label: '일·학업운', icon: '💼' },
      { key: '건강', label: '건강운', icon: '🌿' },
      { key: '관계', label: '인간관계', icon: '🤝' }
    ];
    var catScores = categories.map(function (c) {
      var value = clamp(Math.round(score + relation.bias[c.key] + (rand() * 14 - 7)), 40, 99);
      return { key: c.key, label: c.label, icon: c.icon, value: value };
    });
    var best = catScores.slice().sort(function (a, b) {
      return b.value - a.value;
    })[0];

    var profile = STEM_PROFILE[STEMS[saju.dayStem]];

    var lucky = {
      color: pick(LUCKY_COLORS, rand),
      number: String(1 + Math.floor(rand() * 9)),
      direction: pick(LUCKY_DIRECTIONS, rand),
      item: pick(LUCKY_ITEMS, rand),
      time: pick(LUCKY_TIMES, rand)
    };

    var keywords = [];
    var rawKeywords = relation.keywords.slice(0, 2).concat([profile.keywords[Math.floor(rand() * profile.keywords.length)]]);
    for (var k = 0; k < rawKeywords.length; k++) {
      if (keywords.indexOf(rawKeywords[k]) === -1) keywords.push(rawKeywords[k]);
    }

    var advice = relation.advice
      .replace('{time}', lucky.time)
      .replace('{item을}', josa(lucky.item, '을', '를'));

    return {
      saju: saju,
      today: {
        date: today,
        stem: tStem,
        branch: tBranch,
        element: tElement,
        stemElement: tElement,
        branchElement: BRANCH_ELEMENT[tBranch],
        label: STEMS[tStem] + BRANCHES[tBranch] + '일'
      },
      relationKey: relationKey,
      relation: relation,
      score: score,
      catScores: catScores,
      best: best,
      keywords: keywords,
      profile: profile,
      lucky: lucky,
      advice: advice,
      birthKey: birthKey,
      todayKey: todayKey
    };
  }

  /* ==================== 4. STEP 01 렌더링 ==================== */

  function pillarHtml(label, pillar, isDay) {
    var cls = 'pillar' + (isDay ? ' is-day' : '');
    if (!pillar) {
      return '<div class="' + cls + '"><span class="pillar-label">' + label + '</span><span class="pillar-unknown">모름</span></div>';
    }
    var se = STEM_ELEMENT[pillar.stem];
    var be = BRANCH_ELEMENT[pillar.branch];
    return '<div class="' + cls + '">' +
      '<span class="pillar-label">' + label + '</span>' +
      '<span class="pillar-char ' + ELEMENT_CLASS[se] + '">' + STEM_HANJA[pillar.stem] + '<small>' + STEMS[pillar.stem] + '·' + se + '</small></span>' +
      '<span class="pillar-char ' + ELEMENT_CLASS[be] + '">' + BRANCH_HANJA[pillar.branch] + '<small>' + BRANCHES[pillar.branch] + '·' + be + '</small></span>' +
      '</div>';
  }

  function renderFortune(result, input) {
    var s = result.saju;
    var name = (input && input.name) ? input.name : '';
    var hour = input ? input.hour : null;

    var titleEl = $('fr-title');
    var subEl = $('fr-sub');
    var descEl = $('fr-stem-desc');
    if (!titleEl) return;

    var dayStemName = STEMS[s.dayStem];
    titleEl.textContent = (name ? name + '님의 ' : '') + '일간은 ' + STEM_HANJA[s.dayStem] + '(' + dayStemName + ') · ' + result.profile.title;

    var birthText = input.y + '년 ' + input.m + '월 ' + input.d + '일';
    var timeText = hour === null ? '시간 모름' : '태어난 시 ' + pad2(hour) + '시경';
    subEl.textContent = birthText + ' (' + timeText + ') · ' + s.zodiac + '띠 · 사주 ' + s.total + '자';

    descEl.textContent = result.profile.desc;

    $('fr-pillars').innerHTML =
      pillarHtml('년주', s.year, false) +
      pillarHtml('월주', s.month, false) +
      pillarHtml('일주', s.day, true) +
      pillarHtml('시주', s.hour, false);

    var counts = s.counts;
    var maxCount = 1;
    for (var i = 0; i < ELEMENTS.length; i++) {
      if (counts[ELEMENTS[i]] > maxCount) maxCount = counts[ELEMENTS[i]];
    }
    var barsHtml = '';
    for (var e = 0; e < ELEMENTS.length; e++) {
      var elName = ELEMENTS[e];
      var count = counts[elName];
      var pct = Math.round((count / maxCount) * 100);
      barsHtml += '<div class="element-row">' +
        '<span class="element-name ' + ELEMENT_CLASS[elName] + '">' + elName + ' ' + ELEMENT_HANJA[elName] + '</span>' +
        '<span class="element-track"><span class="element-fill ' + ELEMENT_CLASS[elName] + '" style="width:' + pct + '%"></span></span>' +
        '<span class="element-count">' + count + '개</span>' +
        '</div>';
    }
    $('fr-elements').innerHTML = barsHtml;

    var note = '가장 강한 기운은 ' + s.dominant + '(' + ELEMENT_HANJA[s.dominant] + ') ' + counts[s.dominant] + '개';
    if (s.missing.length > 0) {
      note += ' · 비어 있는 기운: ' + s.missing.join(', ') + ' — 부족한 기운은 색·소품·방향으로 채워 보세요.';
    } else {
      note += ' · 다섯 기운이 모두 고루 들어 있어요.';
    }
    $('fr-elements-note').textContent = note;

    var today = result.today;
    $('fr-today-date').textContent = formatDateKo(today.date) + ' · 일진 ' + today.label + ' (' + today.element + ')';
    $('fr-today-title').textContent = result.relation.title;
    $('fr-today-desc').textContent = result.relation.desc + ' 오늘의 핵심 기운은 ' + today.element + '(' + ELEMENT_HANJA[today.element] + ')이에요.';

    $('fr-score').textContent = String(result.score);
    var ring = $('fr-ring');
    if (ring && ring.style && ring.style.setProperty) {
      ring.style.setProperty('--score', String(result.score));
    }

    var kwHtml = '';
    for (var a = 0; a < result.keywords.length; a++) {
      kwHtml += '<span class="chip">#' + escapeHtml(result.keywords[a]) + '</span>';
    }
    for (var b = 0; b < result.profile.keywords.length; b++) {
      kwHtml += '<span class="chip alt">' + escapeHtml(result.profile.keywords[b]) + '</span>';
    }
    $('fr-keywords').innerHTML = kwHtml;

    var scoresHtml = '';
    for (var c = 0; c < result.catScores.length; c++) {
      var item = result.catScores[c];
      var isBest = item.key === result.best.key;
      scoresHtml += '<div class="score-item' + (isBest ? ' is-best' : '') + '">' +
        '<span class="s-label">' + item.icon + ' ' + item.label + '</span>' +
        '<span class="s-val">' + item.value + '</span>' +
        '<span class="s-bar"><i style="width:' + item.value + '%"></i></span>' +
        '</div>';
    }
    $('fr-scores').innerHTML = scoresHtml;

    var luckyItems = [
      { icon: '🎨', label: '행운의 색', value: result.lucky.color },
      { icon: '🔢', label: '행운의 숫자', value: result.lucky.number },
      { icon: '🧭', label: '행운의 방향', value: result.lucky.direction },
      { icon: '🎁', label: '행운의 아이템', value: result.lucky.item },
      { icon: '⏰', label: '좋은 시간', value: result.lucky.time }
    ];
    var luckyHtml = '';
    for (var l = 0; l < luckyItems.length; l++) {
      luckyHtml += '<div class="lucky-item">' +
        '<span class="l-icon">' + luckyItems[l].icon + '</span>' +
        '<span class="l-label">' + luckyItems[l].label + '</span>' +
        '<span class="l-value">' + escapeHtml(luckyItems[l].value) + '</span>' +
        '</div>';
    }
    $('fr-lucky').innerHTML = luckyHtml;

    $('fr-advice').textContent = '가장 빛나는 영역은 ' + result.best.label + '(' + result.best.value + '점)이에요. ' + result.advice;

    var resultEl = $('fortune-result');
    if (resultEl) resultEl.hidden = false;
  }

  var lastFortuneInput = null;

  function syncTimeDisabled(timeEl, unknownEl) {
    if (!timeEl || !unknownEl) return;
    timeEl.disabled = !!unknownEl.checked;
    if (unknownEl.checked) timeEl.value = '';
  }

  function prefillConsultFrom(birthStr, hour) {
    var cBirth = $('c-birth');
    var cTime = $('c-time');
    var cUnknown = $('c-time-unknown');
    if (cBirth && !cBirth.value) cBirth.value = birthStr;
    if (cTime && cUnknown) {
      if (hour === null) {
        cUnknown.checked = true;
        cTime.value = '';
        syncTimeDisabled(cTime, cUnknown);
      } else {
        cUnknown.checked = false;
        syncTimeDisabled(cTime, cUnknown);
        cTime.value = pad2(hour) + ':00';
      }
    }
  }

  function handleFortuneSubmit(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var errEl = $('fortune-form-error');
    var birthVal = $('f-birth').value;
    var name = $('f-name').value.trim();
    var unknown = $('f-time-unknown').checked;
    var timeVal = $('f-time').value;

    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = '';
    }

    function fail(msg, focusEl) {
      if (errEl) {
        errEl.textContent = msg;
        errEl.hidden = false;
      }
      if (focusEl && focusEl.focus) focusEl.focus();
    }

    if (!birthVal) {
      fail('생년월일을 입력해 주세요.', $('f-birth'));
      return;
    }
    if (!isValidDateStr(birthVal)) {
      fail('생년월일을 정확히 입력해 주세요.', $('f-birth'));
      return;
    }
    var parts = birthVal.split('-');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var d = parseInt(parts[2], 10);
    var today = new Date();
    var birthDate = new Date(y, m - 1, d);
    var todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (birthDate > todayMidnight) {
      fail('미래 날짜는 입력할 수 없어요.', $('f-birth'));
      return;
    }

    var hour = null;
    if (!unknown && timeVal) {
      var hp = timeVal.split(':');
      hour = parseInt(hp[0], 10);
      if (isNaN(hour) || hour < 0 || hour > 23) hour = null;
    }

    var input = { y: y, m: m, d: d, hour: hour, name: name };
    var result = buildFortune(input);

    renderFortune(result, input);
    lastFortuneInput = { birthStr: birthVal, hour: hour };
    prefillConsultFrom(birthVal, hour);

    var resultEl = $('fortune-result');
    if (resultEl && resultEl.scrollIntoView) {
      resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /* ==================== 5. STEP 02 · 타로 ==================== */

  var tarotState = {
    order: [],
    picks: [],
    buttons: []
  };

  function renderDeck() {
    var deck = $('tarot-deck');
    if (!deck) return;
    var html = '';
    for (var i = 0; i < tarotState.order.length; i++) {
      var c = TAROT[tarotState.order[i]];
      html += '<button type="button" class="tarot-card" data-pos="' + i + '" aria-label="숨겨진 타로 카드 ' + (i + 1) + '번 — 눌러서 뒤집기" aria-pressed="false">' +
        '<span class="tarot-inner">' +
        '<span class="tarot-face tarot-back"></span>' +
        '<span class="tarot-face tarot-front">' +
        '<span class="tarot-num">' + c.roman + '</span>' +
        '<span class="tarot-symbol">' + c.symbol + '</span>' +
        '<span class="tarot-name">' + escapeHtml(c.name) + '</span>' +
        '</span>' +
        '</span>' +
        '</button>';
    }
    deck.innerHTML = html;
    tarotState.buttons = deck.querySelectorAll('.tarot-card');
  }

  function resetTarotState() {
    tarotState.order = shuffleArray(TAROT.map(function (_, idx) { return idx; }));
    tarotState.picks = [];
    renderDeck();

    var resultEl = $('tarot-result');
    if (resultEl) {
      resultEl.hidden = true;
      resultEl.innerHTML = '';
    }
    var emptyEl = $('tarot-empty');
    if (emptyEl) emptyEl.hidden = false;
    updateTarotProgress();
  }

  function updateTarotProgress() {
    var p = $('tarot-progress');
    if (!p) return;
    var n = tarotState.picks.length;
    p.textContent = n >= 3 ? '3 / 3 선택 완료 ✦' : n + ' / 3 선택';
  }

  function isPickedIndex(idx) {
    for (var i = 0; i < tarotState.picks.length; i++) {
      if (tarotState.picks[i].idx === idx) return true;
    }
    return false;
  }

  function pickCard(idx) {
    if (idx < 0 || idx >= tarotState.order.length) return;
    if (tarotState.picks.length >= 3) {
      showToast('3장을 이미 뽑았어요. 다시 뽑으려면 [처음부터 다시]를 눌러 주세요.');
      return;
    }
    if (isPickedIndex(idx)) return;

    var cardId = tarotState.order[idx];
    var reversed = Math.random() < 0.3;
    var pickItem = {
      idx: idx,
      cardId: cardId,
      reversed: reversed,
      position: POSITIONS[tarotState.picks.length]
    };
    tarotState.picks.push(pickItem);

    var btn = tarotState.buttons[idx];
    if (btn) {
      btn.classList.add('flipped', 'picked');
      if (reversed) btn.classList.add('is-reversed');
      btn.setAttribute('aria-pressed', 'true');
    }

    updateTarotProgress();
    var emptyEl = $('tarot-empty');
    if (emptyEl) emptyEl.hidden = true;

    if (tarotState.picks.length === 3) {
      renderTarotResult();
    }
  }

  function autoDrawTarot() {
    if (tarotState.picks.length >= 3) resetTarotState();
    var need = 3 - tarotState.picks.length;
    var available = [];
    for (var i = 0; i < tarotState.order.length; i++) {
      if (!isPickedIndex(i)) available.push(i);
    }
    shuffleArray(available);
    for (var k = 0; k < need; k++) {
      pickCard(available[k]);
    }
  }

  function tarotSummary(picks) {
    var upright = 0;
    for (var i = 0; i < picks.length; i++) {
      if (!picks[i].reversed) upright += 1;
    }
    var lead;
    if (upright >= 2) lead = '흐름이 열려 있어요. 망설이기보다 한 걸음 먼저 움직이는 편이 좋습니다.';
    else if (upright === 1) lead = '흐름이 엇갈리는 날이에요. 속도를 조금 낮추고 확인하며 가면 안전합니다.';
    else lead = '잠시 멈추고 돌아보라고 말하는 날이에요. 큰 결정은 미루고 정리에 집중해 보세요.';

    var last = picks[picks.length - 1];
    var lastCard = TAROT[last.cardId];
    var lastData = last.reversed ? lastCard.reversed : lastCard.upright;
    return lead + ' 마지막 조언 카드 「' + lastCard.name + '」은(는) "' + lastData.keywords.join(' · ') + '"의 메시지를 건네요.';
  }

  function renderTarotResult() {
    var resultEl = $('tarot-result');
    if (!resultEl) return;
    var html = '<div class="tarot-slots">';
    for (var i = 0; i < tarotState.picks.length; i++) {
      var p = tarotState.picks[i];
      var card = TAROT[p.cardId];
      var data = p.reversed ? card.reversed : card.upright;
      var kw = '';
      for (var k = 0; k < data.keywords.length; k++) {
        kw += '<span class="chip">#' + escapeHtml(data.keywords[k]) + '</span>';
      }
      html += '<article class="slot-card' + (p.reversed ? ' is-reversed' : '') + '">' +
        '<span class="slot-pos">' + (i + 1) + ' · ' + p.position + '</span>' +
        '<div class="slot-title">' +
        '<span class="slot-symbol">' + card.symbol + '</span>' +
        '<span>' + escapeHtml(card.name) + '</span>' +
        '<span class="slot-dir">' + (p.reversed ? '역방향' : '정방향') + '</span>' +
        '</div>' +
        '<div class="slot-keywords">' + kw + '</div>' +
        '<p class="slot-text">' + escapeHtml(data.text) + '</p>' +
        '</article>';
    }
    html += '</div>';
    html += '<div class="tarot-summary"><strong>오늘의 한 줄 ✦</strong> ' + escapeHtml(tarotSummary(tarotState.picks)) + '</div>';
    resultEl.innerHTML = html;
    resultEl.hidden = false;

    if (resultEl.scrollIntoView) {
      resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function initTarot() {
    var deck = $('tarot-deck');
    if (!deck) return;
    resetTarotState();

    deck.addEventListener('click', function (ev) {
      var node = ev.target;
      while (node && node !== deck) {
        if (node.getAttribute && node.getAttribute('data-pos') !== null) break;
        node = node.parentNode;
      }
      if (!node || node === deck) return;
      var idx = parseInt(node.getAttribute('data-pos'), 10);
      if (!isNaN(idx)) pickCard(idx);
    });

    var autoBtn = $('tarot-auto');
    if (autoBtn) autoBtn.addEventListener('click', autoDrawTarot);

    var resetBtn = $('tarot-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        resetTarotState();
        showToast('카드를 다시 섞었어요');
      });
    }
  }

  /* ==================== 6. STEP 03 · 상담 접수 ==================== */

  var FIELD_INPUT = {
    name: 'c-name',
    contact: 'c-contact',
    birth: 'c-birth',
    product: 'c-product',
    slot: 'c-slot',
    question: 'c-question',
    consent: 'c-consent'
  };
  var ERROR_IDS = ['err-c-name', 'err-c-contact', 'err-c-birth', 'err-c-product', 'err-c-slot', 'err-c-method', 'err-c-question', 'err-c-consent'];

  function isValidPhone(v) {
    var s = String(v).replace(/[\s\-()]/g, '');
    return /^01[016789]\d{3,4}\d{4}$/.test(s);
  }

  function isValidEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v));
  }

  function getSelectedMethod() {
    var ids = ['c-method-kakao', 'c-method-phone', 'c-method-email'];
    for (var i = 0; i < ids.length; i++) {
      var el = $(ids[i]);
      if (el && el.checked) return el.value;
    }
    return '';
  }

  function readConsultForm() {
    return {
      name: $('c-name') ? $('c-name').value.trim() : '',
      contact: $('c-contact') ? $('c-contact').value.trim() : '',
      birth: $('c-birth') ? $('c-birth').value : '',
      time: ($('c-time') && !$('c-time-unknown').checked) ? $('c-time').value : '',
      timeUnknown: $('c-time-unknown') ? $('c-time-unknown').checked : true,
      product: $('c-product') ? $('c-product').value : '',
      slot: $('c-slot') ? $('c-slot').value : '',
      method: getSelectedMethod(),
      question: $('c-question') ? $('c-question').value : '',
      consent: $('c-consent') ? $('c-consent').checked : false
    };
  }

  function validateConsult(data, now) {
    var errors = {};
    var today = now || new Date();
    var todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    var name = String(data.name || '').trim();
    if (!name) errors.name = '이름을 입력해 주세요.';
    else if (name.length > 20) errors.name = '이름은 20자 이하로 입력해 주세요.';

    var contact = String(data.contact || '').trim();
    if (!contact) errors.contact = '연락처를 입력해 주세요.';
    else if (!isValidPhone(contact) && !isValidEmail(contact)) errors.contact = '휴대폰 번호(01로 시작) 또는 이메일 형식으로 입력해 주세요.';

    var birth = String(data.birth || '');
    if (!birth) errors.birth = '생년월일을 입력해 주세요.';
    else if (!isValidDateStr(birth)) errors.birth = '생년월일을 정확히 입력해 주세요.';
    else {
      var bp = birth.split('-');
      var bdt = new Date(parseInt(bp[0], 10), parseInt(bp[1], 10) - 1, parseInt(bp[2], 10));
      if (bdt > todayMidnight) errors.birth = '미래 날짜는 입력할 수 없어요.';
    }

    if (CONSULT_PRODUCTS.indexOf(data.product) === -1) errors.product = '상담 상품을 선택해 주세요.';
    if (CONSULT_SLOTS.indexOf(data.slot) === -1) errors.slot = '희망 시간대를 선택해 주세요.';
    if (CONSULT_METHODS.indexOf(data.method) === -1) errors.method = '상담 방식을 선택해 주세요.';

    var q = String(data.question || '').trim();
    if (!q) errors.question = '궁금한 점을 입력해 주세요.';
    else if (q.length < 10) errors.question = '질문 내용을 10자 이상 적어 주세요. (현재 ' + q.length + '자)';
    else if (q.length > 500) errors.question = '질문은 500자 이하로 적어 주세요.';

    if (!data.consent) errors.consent = '개인정보 수집·이용에 동의해 주세요.';

    return errors;
  }

  function clearConsultErrors() {
    for (var i = 0; i < ERROR_IDS.length; i++) {
      var el = $(ERROR_IDS[i]);
      if (el) {
        el.textContent = '';
        el.hidden = true;
      }
    }
    var inputs = ['c-name', 'c-contact', 'c-birth', 'c-product', 'c-slot', 'c-question', 'c-consent'];
    for (var j = 0; j < inputs.length; j++) {
      var input = $(inputs[j]);
      if (input && input.setAttribute) input.setAttribute('aria-invalid', 'false');
    }
  }

  function showConsultErrors(errors) {
    clearConsultErrors();
    var keys = Object.keys(errors);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var errEl = $('err-c-' + key);
      if (errEl) {
        errEl.textContent = errors[key];
        errEl.hidden = false;
      }
      var inputId = FIELD_INPUT[key];
      if (inputId && $(inputId) && $(inputId).setAttribute) {
        $(inputId).setAttribute('aria-invalid', 'true');
      }
    }
  }

  function makeRequestId(now) {
    var y = String(now.getFullYear()).slice(-2);
    var m = pad2(now.getMonth() + 1);
    var d = pad2(now.getDate());
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var code = '';
    for (var i = 0; i < 4; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return 'DL-' + y + m + d + '-' + code;
  }

  function loadRecords() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveRecord(record) {
    try {
      var list = loadRecords();
      list.unshift(record);
      if (list.length > 20) list = list.slice(0, 20);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
      /* 저장소를 쓸 수 없으면 조용히 넘어감 */
    }
  }

  function buildRecord(data, now) {
    return {
      id: makeRequestId(now),
      createdAt: now.toISOString(),
      name: data.name.trim(),
      contact: data.contact.trim(),
      birth: data.birth,
      time: data.time || '',
      timeUnknown: !!data.timeUnknown,
      product: data.product,
      amount: getProductPrice(data.product),
      slot: data.slot,
      method: data.method,
      question: data.question.trim(),
      consent: true
    };
  }

  function recordAmount(record) {
    return (record && typeof record.amount === 'number' && !isNaN(record.amount)) ? record.amount : getProductPrice(record ? record.product : '');
  }

  function recordToText(record) {
    var lines = [
      '[달빛결 심층 상담 접수]',
      '접수번호: ' + record.id,
      '이름: ' + record.name,
      '상담 상품: ' + record.product,
      '결제 금액: ' + formatWon(recordAmount(record)),
      '상담 방식: ' + record.method,
      '희망 시간대: ' + record.slot,
      '연락처: ' + record.contact,
      '생년월일: ' + record.birth + (record.time ? ' (' + record.time + ')' : ' (시간 모름)'),
      '질문: ' + record.question
    ];
    return lines.join('\n');
  }

  /* 카카오톡·문의 폼에 그대로 붙여 넣는 1클릭 주문서 */
  function recordToOrderText(record) {
    var lines = [
      '[달빛결 심층 상담 주문서]',
      '접수번호: ' + record.id,
      '상담 상품: ' + record.product,
      '결제 금액: ' + formatWon(recordAmount(record)),
      '입금자명: ' + record.name,
      '연락처: ' + record.contact,
      '상담 방식: ' + record.method,
      '희망 시간대: ' + record.slot,
      '생년월일: ' + record.birth + (record.time ? ' (' + record.time + ')' : ' (시간 모름)'),
      '질문: ' + record.question
    ];
    var bank = getBankInfo();
    if (bank.text) lines.push('', '[입금 계좌]', bank.text);
    if (isHttpUrl(CONFIG.naverSmartStoreUrl)) lines.push('결제 링크: ' + CONFIG.naverSmartStoreUrl.trim());
    if (isHttpUrl(CONFIG.kakaoOpenChatUrl)) lines.push('오픈채팅: ' + CONFIG.kakaoOpenChatUrl.trim());
    lines.push('', '위 접수번호로 상담 신청이 접수되었습니다.');
    return lines.join('\n');
  }

  var lastRecord = null;

  function syncConfigLink(el, url, pendingLabel, hideWhenUnset) {
    if (!el) return;
    if (isHttpUrl(url)) {
      el.href = String(url).trim();
      el.removeAttribute('aria-disabled');
      el.classList.remove('is-pending');
      el.title = '';
      el.hidden = false;
    } else {
      el.href = '#';
      el.setAttribute('aria-disabled', 'true');
      el.classList.add('is-pending');
      el.title = pendingLabel || '링크 연결 전';
      /* 주소가 비어 있는 선택 버튼(스마트스토어 등)은 화면에서 완전히 숨김 */
      if (hideWhenUnset) el.hidden = true;
    }
  }

  function renderBankBox() {
    var box = $('cd-bank-box');
    var textEl = $('cd-bank-text');
    var copyBtn = $('cd-copy-bank');
    var bank = getBankInfo();
    if (!textEl) return;
    if (bank.text) {
      textEl.textContent = bank.text;
      if (box) box.classList.remove('is-unset');
      if (copyBtn) copyBtn.hidden = false;
    } else {
      textEl.textContent = '계좌 정보 연결 전';
      if (box) box.classList.add('is-unset');
      if (copyBtn) copyBtn.hidden = true;
    }
  }

  function updatePaymentStatus() {
    var el = $('cd-link-status');
    if (!el) return;
    var pending = [];
    if (!isHttpUrl(CONFIG.kakaoOpenChatUrl)) pending.push('오픈채팅 링크');
    /* naverSmartStoreUrl은 비어 있으면 버튼 자체를 숨기므로 미연결 안내에서 제외 */
    if (!getBankInfo().text) pending.push('계좌 정보');
    if (pending.length === 0) {
      el.textContent = '결제·연락 버튼이 모두 연결되어 있어요.';
    } else {
      el.textContent = pending.join(' · ') + ' 연결 전 — 연결된 버튼으로 진행하거나 주문서를 복사해 전달해 주세요.';
    }
  }

  /* 결제 안내 1단계 문구: 스마트스토어 결제 버튼이 보일 때만 '결제 버튼' 안내 */
  function updatePayStepText() {
    var el = $('cd-step-pay');
    if (!el) return;
    if (isHttpUrl(CONFIG.naverSmartStoreUrl)) {
      el.innerHTML = '<strong>결제</strong> 버튼으로 카드결제하거나, 아래 <strong>입금 계좌</strong>로 상담 금액을 보내 주세요.';
    } else {
      el.innerHTML = '아래 <strong>입금 계좌</strong>로 상담 금액을 보내 주세요.';
    }
  }

  function setSyncStatus(state) {
    var el = $('cd-sync-status');
    if (!el) return;
    var text = '';
    if (state === 'idle') {
      text = isHttpUrl(CONFIG.webhookUrl) ? '' : '자동 전송 연결 전 — 주문서를 복사해 운영자에게 전달해 주세요.';
    } else if (state === 'sending') {
      text = '접수 내용을 운영자에게 전송하는 중…';
    } else if (state === 'ok') {
      text = '접수 내용이 운영자에게 전송되었어요. ✓';
    } else if (state === 'fail') {
      text = '자동 전송에 실패했어요. 주문서를 복사해 카카오톡으로 전달해 주세요.';
    }
    el.textContent = text;
    el.className = 'sync-status' + (state && state !== 'idle' ? ' is-' + state : '');
  }

  /* CONFIG.webhookUrl(Apps Script / Formspree 등)로 비동기 POST 전송 */
  function sendRecordToWebhook(record) {
    var url = String(CONFIG.webhookUrl || '').trim();
    if (!isHttpUrl(url)) {
      setSyncStatus('idle');
      return;
    }
    setSyncStatus('sending');
    var payload = {
      type: 'dalbit_consult',
      id: record.id,
      createdAt: record.createdAt,
      name: record.name,
      contact: record.contact,
      birth: record.birth,
      time: record.time || '',
      timeUnknown: !!record.timeUnknown,
      product: record.product,
      amount: recordAmount(record),
      method: record.method,
      slot: record.slot,
      question: record.question,
      orderText: recordToOrderText(record)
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
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          /* Formspree는 Accept: application/json 이 있어야 CORS 오류 없이 JSON(200) 응답 */
          'Accept': 'application/json'
        },
        body: body.join('&'),
        keepalive: true
      }).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'ERR'));
        if (lastRecord === record) setSyncStatus('ok');
      }).catch(function () {
        if (lastRecord === record) setSyncStatus('fail');
      });
    } catch (e) {
      if (lastRecord === record) setSyncStatus('fail');
    }
  }

  function showConsultDone(record) {
    lastRecord = record;
    if ($('cd-id')) $('cd-id').textContent = record.id;
    if ($('cd-name')) $('cd-name').textContent = record.name;
    if ($('cd-product')) $('cd-product').textContent = record.product;
    if ($('cd-amount')) $('cd-amount').textContent = formatWon(recordAmount(record));
    if ($('cd-method')) $('cd-method').textContent = record.method;
    if ($('cd-slot')) $('cd-slot').textContent = record.slot;
    if ($('cd-contact')) $('cd-contact').textContent = record.contact;
    if ($('cd-question')) $('cd-question').textContent = record.question;

    syncConfigLink($('cd-kakao'), CONFIG.kakaoOpenChatUrl, '오픈채팅 링크 연결 전');
    syncConfigLink($('cd-store'), CONFIG.naverSmartStoreUrl, '결제 링크 연결 전', true);
    renderBankBox();
    updatePayStepText();
    updatePaymentStatus();
    setSyncStatus('idle');

    if ($('consult-form')) $('consult-form').hidden = true;
    if ($('consult-done')) $('consult-done').hidden = false;

    var doneEl = $('consult-done');
    if (doneEl && doneEl.scrollIntoView) doneEl.scrollIntoView({ behavior: 'smooth', block: 'start' });

    sendRecordToWebhook(record);
  }

  function resetConsultForm() {
    var form = $('consult-form');
    if (form && form.reset) form.reset();
    if ($('c-time-unknown')) $('c-time-unknown').checked = true;
    syncTimeDisabled($('c-time'), $('c-time-unknown'));
    if ($('c-question-count')) $('c-question-count').textContent = '0';
    clearConsultErrors();
    if (lastFortuneInput) prefillConsultFrom(lastFortuneInput.birthStr, lastFortuneInput.hour);
    if ($('consult-done')) $('consult-done').hidden = true;
    if ($('consult-form')) $('consult-form').hidden = false;
    if ($('c-name') && $('c-name').focus) $('c-name').focus();
  }

  function renderConsultHistory() {
    var wrap = $('consult-history');
    var listEl = $('consult-history-list');
    if (!wrap || !listEl) return;
    var records = loadRecords();
    if (!records.length) {
      wrap.hidden = true;
      listEl.innerHTML = '';
      return;
    }
    var html = '';
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      var created = '';
      if (r.createdAt) {
        var dt = new Date(r.createdAt);
        if (!isNaN(dt.getTime())) created = dt.getFullYear() + '.' + pad2(dt.getMonth() + 1) + '.' + pad2(dt.getDate());
      }
      html += '<div class="history-item">' +
        '<span><b>' + escapeHtml(r.id) + '</b> · ' + escapeHtml(r.product) + '</span>' +
        '<span>' + escapeHtml(created) + ' · ' + escapeHtml(r.name) + '</span>' +
        '</div>';
    }
    listEl.innerHTML = html;
    wrap.hidden = false;
  }

  function handleConsultSubmit(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var now = new Date();
    var data = readConsultForm();
    var errors = validateConsult(data, now);
    showConsultErrors(errors);

    var keys = Object.keys(errors);
    if (keys.length > 0) {
      var firstInput = FIELD_INPUT[keys[0]] ? $(FIELD_INPUT[keys[0]]) : null;
      if (firstInput && firstInput.focus) firstInput.focus();
      if (keys[0] === 'method') {
        var firstRadio = $('c-method-kakao');
        if (firstRadio && firstRadio.focus) firstRadio.focus();
      }
      return;
    }

    var record = buildRecord(data, now);
    saveRecord(record);
    showConsultDone(record);
    renderConsultHistory();
    showToast('상담 신청이 접수되었어요');
  }

  function initConsult() {
    var form = $('consult-form');
    if (form) form.addEventListener('submit', handleConsultSubmit);

    var unknown = $('c-time-unknown');
    var time = $('c-time');
    if (unknown && time) {
      syncTimeDisabled(time, unknown);
      unknown.addEventListener('change', function () {
        syncTimeDisabled(time, unknown);
      });
    }

    var question = $('c-question');
    var counter = $('c-question-count');
    if (question && counter) {
      question.addEventListener('input', function () {
        counter.textContent = String(question.value.length);
      });
    }

    var copyBtn = $('cd-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        if (!lastRecord) return;
        copyText(recordToText(lastRecord)).then(function (ok) {
          showToast(ok ? '접수 내용을 복사했어요' : '복사에 실패했어요. 직접 선택해 복사해 주세요.');
        });
      });
    }

    var orderCopyBtn = $('cd-copy-order');
    if (orderCopyBtn) {
      orderCopyBtn.addEventListener('click', function () {
        if (!lastRecord) return;
        copyText(recordToOrderText(lastRecord)).then(function (ok) {
          showToast(ok ? '주문서를 복사했어요. 카카오톡에 붙여 넣어 주세요.' : '복사에 실패했어요. 직접 선택해 복사해 주세요.');
        });
      });
    }

    var bankCopyBtn = $('cd-copy-bank');
    if (bankCopyBtn) {
      bankCopyBtn.addEventListener('click', function () {
        var bank = getBankInfo();
        if (!bank.text) {
          showToast('입금 계좌가 아직 연결 전이에요.');
          return;
        }
        copyText(bank.text).then(function (ok) {
          showToast(ok ? '입금 계좌를 복사했어요' : '복사에 실패했어요. 직접 선택해 복사해 주세요.');
        });
      });
    }

    var kakaoLink = $('cd-kakao');
    if (kakaoLink) {
      kakaoLink.addEventListener('click', function (ev) {
        if (!isHttpUrl(CONFIG.kakaoOpenChatUrl)) {
          ev.preventDefault();
          showToast('오픈채팅 링크 연결 전이에요. 주문서를 복사해 운영자에게 전달해 주세요.');
        }
      });
    }

    var storeLink = $('cd-store');
    if (storeLink) {
      storeLink.addEventListener('click', function (ev) {
        if (!isHttpUrl(CONFIG.naverSmartStoreUrl)) {
          ev.preventDefault();
          showToast('결제 링크 연결 전이에요. 주문서를 복사해 운영자에게 전달해 주세요.');
        }
      });
    }

    var newBtn = $('cd-new');
    if (newBtn) newBtn.addEventListener('click', resetConsultForm);

    renderConsultHistory();
  }

  /* ==================== 7. 초기화 ==================== */

  function initFortune() {
    var form = $('fortune-form');
    if (form) form.addEventListener('submit', handleFortuneSubmit);

    var unknown = $('f-time-unknown');
    var time = $('f-time');
    if (unknown && time) {
      syncTimeDisabled(time, unknown);
      unknown.addEventListener('change', function () {
        syncTimeDisabled(time, unknown);
      });
    }

    var todayStr = toDateInputValue(new Date());
    var maxTargets = ['f-birth', 'c-birth'];
    for (var i = 0; i < maxTargets.length; i++) {
      var el = $(maxTargets[i]);
      if (el && el.setAttribute) el.setAttribute('max', todayStr);
    }
  }

  function init() {
    initFortune();
    initTarot();
    initConsult();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* 테스트/확장용 공개 API */
  var Dalbit = {
    config: CONFIG,
    computeSaju: computeSaju,
    buildFortune: buildFortune,
    renderFortune: renderFortune,
    validateConsult: validateConsult,
    readConsultForm: readConsultForm,
    showConsultErrors: showConsultErrors,
    makeRequestId: makeRequestId,
    recordToText: recordToText,
    recordToOrderText: recordToOrderText,
    getProductPrice: getProductPrice,
    getBankInfo: getBankInfo,
    resetTarotState: resetTarotState,
    pickCard: pickCard,
    autoDrawTarot: autoDrawTarot,
    tarotState: tarotState,
    tarotSummary: tarotSummary,
    TAROT: TAROT,
    POSITIONS: POSITIONS
  };

  if (typeof window !== 'undefined') window.Dalbit = Dalbit;
  if (typeof window !== 'undefined') window.__dalbitInit = init;
})();
