// config.js — константы, конфигурация заданий, эпохи
// Единый источник правды для всех модулей
'use strict';

const TASK_EPOCHS = ['early', '18th', '19th', '20th'];

const TASK_EPOCH_NAMES = {
    early: 'Древность и Смута',
    '18th': 'XVIII век',
    '19th': 'XIX век',
    '20th': 'XX век'
};

const TASK_EPOCH_SHORT = {
    early: 'Древность',
    '18th': 'XVIII в.',
    '19th': 'XIX в.',
    '20th': 'XX в.'
};

// Единый конфиг заданий — устраняет десятки if/else ветвлений по task3/4/5/7
// Рефакторинг: все метаданные задания (flashcard, study, mistakes) в одном месте
const TASK_CONFIG = {
    task3: {
        prefix:    't3_',
        keyFn:     f => 't3_' + f.process + '|' + f.fact,
        matchFn:   (a, b) => a.process === b.process && a.fact === b.fact,
        dedupeKey: f => f.process + '|' + f.fact,
        data:      () => window.task3Data || [],
        emoji:     '🔗',
        label:     'Задание №3',
        shortLabel:'№3',
        fieldName: 'fact',       // поле, которое скрывается в таблице
        displayField: 'process', // поле, которое показывается
        tableHeaders: ['📋 Процесс (явление)', '📜 Факт'],
        headerWidths: ['55%', '45%'],

        // Flashcard metadata
        flashcardLabel: 'Процесс',
        flashcardTitle: f => f.process,
        flashcardContent: f => `<div class="fc-info-card fc-info-card--emerald"><span class="fc-info-label">Факт</span><span class="fc-info-value fc-info-value--emerald">${f.fact}</span></div><div class="fc-info-card fc-info-card--blue"><span class="fc-info-label">Год</span><span class="fc-info-value-lg fc-info-value--blue">${f.year}</span></div>`,

        // Study mode metadata
        studyLabel: 'Процесс → Факт',
        studyEmoji: '🔗',
        studyTitle: f => `${f.year} г. • ${f.process}`,
        studyDesc:  f => f.fact,

        // Mistakes metadata
        mistakeTitle: '🔗 Задание 3',
        mistakeHtml:  m => `<span class="mistake-highlight--emerald">${m.fact.process}</span> ➡️ ${m.fact.fact}`,
        mistakeText:  m => `${m.fact.process} ➡️ ${m.fact.fact}`,
    },
    task4: {
        prefix:    '',
        keyFn:     f => f.event,
        matchFn:   (a, b) => a.event === b.event,
        dedupeKey: f => f.event,
        data:      () => window.bigData || [],
        emoji:     '📍',
        label:     'Задание №4',
        shortLabel:'№4',
        fieldName: 'year',
        displayField: 'event',
        tableHeaders: ['🗺️ Объект', '📜 Событие', '⏳ Дата'],
        headerWidths: ['27.5%', '45%', '27.5%'],

        // Flashcard metadata
        flashcardLabel: 'Событие',
        flashcardTitle: f => f.event,
        flashcardContent: f => {
            let mapLink = '';
            if (f.geo && typeof geoDict !== 'undefined' && geoDict[f.geo]) mapLink = `<span onclick="window.openMapModal('${f.geo}')" class="fc-map-link">Показать на карте</span>`;
            return `<div class="fc-info-card fc-info-card--blue"><span class="fc-info-label">Год</span><span class="fc-info-value-lg fc-info-value--blue">${f.year}</span></div><div class="fc-info-card fc-info-card--emerald fc-info-card--col"><span class="fc-info-label">Место</span><span class="fc-info-value fc-info-value--emerald">${f.geo}</span>${mapLink}</div>`;
        },

        // Study mode metadata
        studyLabel: 'География',
        studyEmoji: null, // random emoji
        studyTitle: f => `${f.year} г. • ${f.geo}`,
        studyDesc:  f => f.event,

        // Mistakes metadata
        mistakeTitle: '📍 Задание 4',
        mistakeHtml:  m => `<span class="mistake-highlight--emerald">${m.fact.geo}</span> | <span class="mistake-highlight--blue">${m.fact.year}</span><br>${m.fact.event}`,
        mistakeText:  m => `${m.fact.geo} | ${m.fact.event} | ${m.fact.year}`,
    },
    task5: {
        prefix:    't5_',
        keyFn:     f => 't5_' + f.event,
        matchFn:   (a, b) => a.event === b.event,
        dedupeKey: f => f.event,
        data:      () => window.task5Data || [],
        emoji:     '👤',
        label:     'Задание №5',
        shortLabel:'№5',
        fieldName: 'person',
        displayField: 'event',
        tableHeaders: ['📜 Процесс (явление)', '👤 Участник'],
        headerWidths: ['60%', '40%'],

        // Flashcard metadata
        flashcardLabel: 'Участник',
        flashcardTitle: f => f.person,
        flashcardContent: f => `<div class="fc-info-card fc-info-card--purple"><span class="fc-info-label">Событие</span><span class="fc-info-value fc-info-value--purple">${f.event}</span></div>`,

        // Study mode metadata
        studyLabel: 'Личность',
        studyEmoji: null,
        studyTitle: f => `${f.year} • ${f.person}`,
        studyDesc:  f => f.event,

        // Mistakes metadata
        mistakeTitle: '👤 Задание 5',
        mistakeHtml:  m => `<span class="mistake-highlight--blue">${m.fact.person}</span> ➡️ ${m.fact.event}`,
        mistakeText:  m => `${m.fact.event} ➡️ ${m.fact.person}`,
    },
    task7: {
        prefix:    't7_',
        keyFn:     f => 't7_' + f.culture,
        matchFn:   (a, b) => a.culture === b.culture,
        dedupeKey: f => f.culture,
        data:      () => window.task7Data || [],
        emoji:     '🎨',
        label:     'Задание №7',
        shortLabel:'№7',
        fieldName: 'trait',
        displayField: 'culture',
        tableHeaders: ['🏛️ Памятник культуры', '📜 Характеристика'],
        headerWidths: ['35%', '65%'],

        // Flashcard metadata
        flashcardLabel: 'Памятник культуры',
        flashcardTitle: f => f.culture,
        flashcardContent: f => `<div class="fc-info-card fc-info-card--amber"><span class="fc-info-label">Характеристика</span><span class="fc-info-value fc-info-value--amber">${f.trait}</span></div><div class="fc-info-card fc-info-card--blue"><span class="fc-info-label">Создание</span><span class="fc-info-value-lg fc-info-value--blue">${f.year}</span></div>`,

        // Study mode metadata
        studyLabel: 'Культура',
        studyEmoji: '🎨',
        studyTitle: f => `${f.culture}`,
        studyDesc:  f => f.trait,

        // Mistakes metadata
        mistakeTitle: '🎨 Задание 7',
        mistakeHtml:  m => `<span class="mistake-highlight--amber">${m.fact.culture}</span> ➡️ ${m.fact.trait}`,
        mistakeText:  m => `${m.fact.culture} ➡️ ${m.fact.trait}`,
    },
};

const TASK_LIST = ['task3', 'task4', 'task5', 'task7'];

// Весовые коэффициенты эпох для прогноза ЕГЭ
const ERA_WEIGHTS = { early: .30, '18th': .15, '19th': .25, '20th': .30 };

// Шутки — корректная vs ошибочная серия
const JOKE_PHRASES = {
    correct: [
        "Неплохо.", "Хорош!", "Идешь к успеху.", "Так держать!", "База!",
        "Эксперт ЕГЭ.", "Исторично!", "Мозг как у Ленина!", "Ключевский тобой гордится.", "100 баллов на горизонте!",
        "Бюджетное место уже твое!", "Гений исторической мысли!", "Артасов лично пожмет тебе руку!", "Ты вообще спишь или только историю учишь?", "Машина для уничтожения тестов!",
        "Ты случайно не реинкарнация Нестора Летописца?", "Да ты знаешь историю лучше тех, кто ее делал!", "Приемная комиссия МГУ уже плачет от счастья!", "Кажется, составители ЕГЭ будут списывать у тебя!", "Великий Магистр Времен и Народов!",
        "Твой мозг — это буквально Государственный Архив РФ!", "Давай честно, ты сам писал эти учебники по истории?", "Император Всероссийский и Повелитель ЕГЭ по истории!", "С таким мозгом можно предсказывать будущее, а не только знать прошлое!", "Ты преисполнился в познании настолько, что этот мир тебе абсолютно понятен!"
    ],
    error: [
        "ты тупой?", "Мда...", "Артасов плачет от твоих ответов.", "Минус баллы.", "Соберись, тряпка!",
        "Завод уже ждет тебя!", "Армия близко, сынок.", "Платное отделение само себя не оплатит!", "Ты вообще открывал учебник?", "С такими знаниями только в ПТУ.",
        "Рюрик в гробу перевернулся.", "Это фиаско, братан.", "Твои шансы на сотку тают на глазах.", "Ты не сдашь ЕГЭ, чел.", "Может, историю вообще не сдавать? Подумай.",
        "Даже кот ответил бы лучше.", "Скажи маме, чтобы откладывала на коммерцию.", "Ты бьешь все рекорды по тупости.", "Твоя безграмотность войдет в легенды!", "Поздравляю, ты изобрел альтернативную историю!",
        "Кто-то перепутал века, а кто-то — тысячелетия...", "Если бы за ошибки платили, ты бы уже купил МГУ!", "Я всего лишь код, но даже мне больно на это смотреть.", "Оставь надежду, всяк сюда входящий. ЕГЭ тебе не светит.", "Хватит тыкать наугад, иди читай теорию, гений!"
    ]
};
