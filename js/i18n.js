/* i18n.js — языки RU / UK / EN */

var LANG = localStorage.getItem('lang') || 'ru';

if (!['ru', 'uk', 'en'].includes(LANG)) {
  LANG = 'ru';
}

var I18N = {
  ru: {
    language: 'Язык',
    language_ru: 'Русский',
    language_uk: 'Украинский',
    language_en: 'Английский',
    language_saved: 'Язык изменён',

    back: 'Назад',
    demo: 'Демо',
    main: 'Основной',
    demo_account: 'Демо-счёт',
    main_account: 'Основной счёт',

    games: 'Игры',
    rating: 'Рейтинг',
    tournaments: 'Турниры',
    shop: 'Магазин',
    more: 'Ещё',

    bet: 'Ставка',
    decrease: 'Уменьшить',
    increase: 'Увеличить',
    max: 'Макс',

    topup: 'Пополнить счёт',
    demo_refill: 'Пополнить демо',
    demo_refilled: 'Демо-счёт пополнен на',

    slots: 'Слоты',
    rocket: 'Ракета',
    blackjack: 'Блэкджек',
    mines: 'Мины',
    plinko: 'Plinko',
    wheel: 'Колесо',
    scratch: 'Скретч',

    slots_sub: 'Три в ряд',
    rocket_sub: 'Успей забрать',
    blackjack_sub: 'До 21',
    mines_sub: 'Обходи мины',
    plinko_sub: 'Шарик падает',
    wheel_sub: 'Крути колесо',
    scratch_sub: 'Сотри и узнай',

    continue: 'Продолжить',
    unfinished_round: 'Есть незавершённый раунд',

    main_coins: 'ОСНОВНОЙ СЧЁТ',
    demo_coins: 'ДЕМО-СЧЁТ',
    topup_account: 'ПОПОЛНИТЬ СЧЁТ',
    demo_refill_button: 'Пополнить демо',
    coins_note: 'Основные фишки начисляет администратор после вашего сообщения. Демо-фишки бесплатные.',

    spin: 'Крутить',
    start: 'Старт',
    play: 'Играть',
    take: 'Забрать',
    deal: 'Раздать',
    hit: 'Ещё',
    stand: 'Хватит',
    double: 'Удвоить',
    safe: 'Безопасно',
    mine: 'Мина',
    cell: 'Клетка',

    win: 'Выигрыш',
    lose: 'Не повезло',
    refund: 'Возврат ставки',
    push: 'Ничья',
    win_taken: 'Выигрыш забран',

    loading: 'Загрузка…',
    retry: 'Повторить',
    open_error: 'Не удалось открыть игру',
    no_connection: 'Нет связи с сервером. Проверьте интернет.',
    server_error: 'Сервер ответил неожиданно. Попробуйте ещё раз.',
    error: 'Ошибка',

    mascot_default: 'Ну что, сыграем?',
    payout_three: 'Выплаты за три одинаковых символа',

    auto_cashout: 'Автовывод на',
    auto_min: 'Автовывод: минимум 1.01',
    launching: 'Запуск…',
    flying: 'Полёт…',
    cashing: 'Фиксируем…',
    cashed: 'Забрано',
    auto_withdrawal: 'Автовывод',
    crash: 'Взрыв!',
    rocket_flying: 'Ракета летит',
    rocket_crashed: 'Ракета взорвалась',
    round_finished: 'Раунд уже завершён',
    round_ended_away: 'Раунд закончился, пока вас не было',

    dealer: 'Дилер',
    hand: 'Рука',
    your_turn: 'ваш ход',
    completed: 'завершена',
    soft: 'мягкая',
    bet_label: 'ставка',
    victory: 'Победа',
    draw: 'Ничья',
    defeat: 'Проигрыш',
    blackjack_label: 'Блэкджек',
    dealer_rules: 'Дилер берёт карты до 17.',
    blackjack_pays: 'Блэкджек платит',
    double_rules: 'Удвоить можно на первых двух картах.',
    split_rules: 'Split доступен для карт одинакового номинала.',
    dealer_wins: 'Дилер оказался сильнее.',

    choose_mines: 'Выберите число мин и начните',
    mines_count: 'Количество мин',
    mine_exploded: 'Мина! Раунд окончен.',
    hit_mine: 'Подорвались на мине',
    open_cell: 'Откройте клетку',
    more_mines_note: 'Чем больше мин, тем быстрее растёт множитель и выше риск.',

    mascot_character: 'Персонаж'
  },

  uk: {
    language: 'Мова',
    language_ru: 'Російська',
    language_uk: 'Українська',
    language_en: 'Англійська',
    language_saved: 'Мову змінено',

    back: 'Назад',
    demo: 'Демо',
    main: 'Основний',
    demo_account: 'Демо-рахунок',
    main_account: 'Основний рахунок',

    games: 'Ігри',
    rating: 'Рейтинг',
    tournaments: 'Турніри',
    shop: 'Магазин',
    more: 'Ще',

    bet: 'Ставка',
    decrease: 'Зменшити',
    increase: 'Збільшити',
    max: 'Макс',

    topup: 'Поповнити рахунок',
    demo_refill: 'Поповнити демо',
    demo_refilled: 'Демо-рахунок поповнено на',

    slots: 'Слоти',
    rocket: 'Ракета',
    blackjack: 'Блекджек',
    mines: 'Міни',
    plinko: 'Plinko',
    wheel: 'Колесо',
    scratch: 'Скретч',

    slots_sub: 'Три в ряд',
    rocket_sub: 'Встигни забрати',
    blackjack_sub: 'До 21',
    mines_sub: 'Оминай міни',
    plinko_sub: 'Кулька падає',
    wheel_sub: 'Крути колесо',
    scratch_sub: 'Зітри та дізнайся',

    continue: 'Продовжити',
    unfinished_round: 'Є незавершений раунд',

    main_coins: 'ОСНОВНИЙ РАХУНОК',
    demo_coins: 'ДЕМО-РАХУНОК',
    topup_account: 'ПОПОВНИТИ РАХУНОК',
    demo_refill_button: 'Поповнити демо',
    coins_note: 'Основні фішки нараховує адміністратор після вашого повідомлення. Демо-фішки безкоштовні.',

    spin: 'Крутити',
    start: 'Старт',
    play: 'Грати',
    take: 'Забрати',
    deal: 'Роздати',
    hit: 'Ще',
    stand: 'Досить',
    double: 'Подвоїти',
    safe: 'Безпечно',
    mine: 'Міна',
    cell: 'Клітинка',

    win: 'Виграш',
    lose: 'Не пощастило',
    refund: 'Повернення ставки',
    push: 'Нічия',
    win_taken: 'Виграш забрано',

    loading: 'Завантаження…',
    retry: 'Повторити',
    open_error: 'Не вдалося відкрити гру',
    no_connection: 'Немає зв’язку із сервером. Перевірте інтернет.',
    server_error: 'Сервер відповів неочікувано. Спробуйте ще раз.',
    error: 'Помилка',

    mascot_default: 'Ну що, зіграємо?',
    payout_three: 'Виплати за три однакові символи',

    auto_cashout: 'Автовиведення на',
    auto_min: 'Автовиведення: мінімум 1.01',
    launching: 'Запуск…',
    flying: 'Політ…',
    cashing: 'Фіксуємо…',
    cashed: 'Забрано',
    auto_withdrawal: 'Автовиведення',
    crash: 'Вибух!',
    rocket_flying: 'Ракета летить',
    rocket_crashed: 'Ракета вибухнула',
    round_finished: 'Раунд уже завершено',
    round_ended_away: 'Раунд завершився, поки вас не було',

    dealer: 'Дилер',
    hand: 'Рука',
    your_turn: 'ваш хід',
    completed: 'завершена',
    soft: 'м’яка',
    bet_label: 'ставка',
    victory: 'Перемога',
    draw: 'Нічия',
    defeat: 'Поразка',
    blackjack_label: 'Блекджек',
    dealer_rules: 'Дилер бере карти до 17.',
    blackjack_pays: 'Блекджек виплачує',
    double_rules: 'Подвоїти можна на перших двох картах.',
    split_rules: 'Split доступний для карт однакового номіналу.',
    dealer_wins: 'Дилер виявився сильнішим.',

    choose_mines: 'Виберіть кількість мін і почніть',
    mines_count: 'Кількість мін',
    mine_exploded: 'Міна! Раунд завершено.',
    hit_mine: 'Підірвалися на міні',
    open_cell: 'Відкрийте клітинку',
    more_mines_note: 'Що більше мін, то швидше зростає множник і вищий ризик.',

    mascot_character: 'Персонаж'
  },

  en: {
    language: 'Language',
    language_ru: 'Russian',
    language_uk: 'Ukrainian',
    language_en: 'English',
    language_saved: 'Language changed',

    back: 'Back',
    demo: 'Demo',
    main: 'Main',
    demo_account: 'Demo account',
    main_account: 'Main account',

    games: 'Games',
    rating: 'Leaderboard',
    tournaments: 'Tournaments',
    shop: 'Shop',
    more: 'More',

    bet: 'Bet',
    decrease: 'Decrease',
    increase: 'Increase',
    max: 'Max',

    topup: 'Top up account',
    demo_refill: 'Refill demo',
    demo_refilled: 'Demo account refilled by',

    slots: 'Slots',
    rocket: 'Rocket',
    blackjack: 'Blackjack',
    mines: 'Mines',
    plinko: 'Plinko',
    wheel: 'Wheel',
    scratch: 'Scratch',

    slots_sub: 'Three in a row',
    rocket_sub: 'Cash out in time',
    blackjack_sub: 'Reach 21',
    mines_sub: 'Avoid the mines',
    plinko_sub: 'Watch the ball drop',
    wheel_sub: 'Spin the wheel',
    scratch_sub: 'Scratch to reveal',

    continue: 'Continue',
    unfinished_round: 'Unfinished round',

    main_coins: 'MAIN ACCOUNT',
    demo_coins: 'DEMO ACCOUNT',
    topup_account: 'TOP UP ACCOUNT',
    demo_refill_button: 'Refill demo',
    coins_note: 'Main chips are credited by an administrator after you send a message. Demo chips are free.',

    spin: 'Spin',
    start: 'Start',
    play: 'Play',
    take: 'Cash out',
    deal: 'Deal',
    hit: 'Hit',
    stand: 'Stand',
    double: 'Double',
    safe: 'Safe',
    mine: 'Mine',
    cell: 'Cell',

    win: 'Winnings',
    lose: 'Unlucky',
    refund: 'Bet returned',
    push: 'Push',
    win_taken: 'Winnings collected',

    loading: 'Loading…',
    retry: 'Retry',
    open_error: 'Could not open the game',
    no_connection: 'No connection to the server. Check your internet.',
    server_error: 'Unexpected server response. Please try again.',
    error: 'Error',

    mascot_default: 'Shall we play?',
    payout_three: 'Payouts for three matching symbols',

    auto_cashout: 'Auto cash out at',
    auto_min: 'Auto cash out: minimum 1.01',
    launching: 'Launching…',
    flying: 'Flying…',
    cashing: 'Cashing out…',
    cashed: 'Cashed out',
    auto_withdrawal: 'Auto cash out',
    crash: 'Crash!',
    rocket_flying: 'Rocket is flying',
    rocket_crashed: 'The rocket crashed',
    round_finished: 'The round has already ended',
    round_ended_away: 'The round ended while you were away',

    dealer: 'Dealer',
    hand: 'Hand',
    your_turn: 'your turn',
    completed: 'completed',
    soft: 'soft',
    bet_label: 'bet',
    victory: 'Victory',
    draw: 'Draw',
    defeat: 'Loss',
    blackjack_label: 'Blackjack',
    dealer_rules: 'The dealer draws cards until reaching 17.',
    blackjack_pays: 'Blackjack pays',
    double_rules: 'You can double on your first two cards.',
    split_rules: 'Split is available for cards of the same rank.',
    dealer_wins: 'The dealer was stronger.',

    choose_mines: 'Choose the number of mines and start',
    mines_count: 'Number of mines',
    mine_exploded: 'Mine! Round over.',
    hit_mine: 'Hit a mine',
    open_cell: 'Open a cell',
    more_mines_note: 'The more mines there are, the faster the multiplier grows and the higher the risk.',

    mascot_character: 'Character'
  }
};

/* Получить перевод */
function t(key) {
  var dict = I18N[LANG] || I18N.ru;

  return dict[key] !== undefined ? dict[key] : key;
}

/* Изменить язык */
function setLanguage(lang) {
  if (!I18N[lang]) return;

  LANG = lang;
  localStorage.setItem('lang', lang);

  applyStaticLanguage();

  if (CUR && CUR_NAME) {
    go(CUR_NAME, null, true);
  }

  toast(t('language_saved'));
}

/* Перевод статических элементов index.html */
function applyStaticLanguage() {
  var back = document.getElementById('back');
  var demo = document.getElementById('acct-demo');
  var main = document.getElementById('acct-main');

  var balname = document.getElementById('balname');

  var tabs = {
    't-home': 'games',
    't-top': 'rating',
    't-tours': 'tournaments',
    't-shop': 'shop',
    't-more': 'more'
  };

  if (back) {
    back.setAttribute('aria-label', t('back'));
  }

  if (demo) demo.textContent = t('demo');
  if (main) main.textContent = t('main');

  if (balname) {
    balname.textContent = S.acct === 'main'
      ? t('main_account')
      : t('demo_account');
  }

  Object.keys(tabs).forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;

    var label = el.querySelector('span');

    if (label) {
      label.textContent = t(tabs[id]);
    } else {
      el.setAttribute('aria-label', t(tabs[id]));
    }
  });
}

/* HTML переключателя языков */
function languagePickerHTML() {
  return (
    '<div class="card language-card">' +
      '<b>' + t('language') + '</b>' +
      '<div class="seg language-picker">' +
        '<button data-act="changeLanguage" data-arg="ru" class="' +
          (LANG === 'ru' ? 'on' : '') + '">RU</button>' +
        '<button data-act="changeLanguage" data-arg="uk" class="' +
          (LANG === 'uk' ? 'on' : '') + '">UA</button>' +
        '<button data-act="changeLanguage" data-arg="en" class="' +
          (LANG === 'en' ? 'on' : '') + '">EN</button>' +
      '</div>' +
    '</div>'
  );
}

/* Действие переключения языка */
ACTS.changeLanguage = function (lang) {
  setLanguage(lang);
};
