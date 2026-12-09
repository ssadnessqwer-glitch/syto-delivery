const menuSections = [
  {
    category: { slug: 'european', name: 'Европейская кухня' },
    dishes: [
      {
        name: 'Паста карбонара',
        description: 'Спагетти с обжаренной панчеттой, яичным соусом, пармезаном и чёрным перцем.',
        price: 3290,
        weight: '330 г',
        imageUrl: '/assets/carbonara.webp',
      },
      {
        name: 'Грибное ризотто',
        description: 'Рис арборио с шампиньонами, сливочным маслом и тёртым пармезаном.',
        price: 3190,
        weight: '320 г',
        imageUrl: '/assets/risotto.webp',
      },
      {
        name: 'Куриный шницель',
        description: 'Хрустящее куриное филе в сухарях с картофелем и долькой лимона.',
        price: 3490,
        weight: '390 г',
        imageUrl: '/assets/schnitzel.webp',
      },
      {
        name: 'Лосось с картофельным пюре',
        description: 'Запечённое филе лосося с картофельным пюре и лимоном.',
        price: 5290,
        weight: '340 г',
        imageUrl: '/assets/salmon.webp',
      },
      {
        name: 'Лазанья болоньезе',
        description: 'Слои пасты с мясным соусом болоньезе, бешамелем и сырной корочкой.',
        price: 3690,
        weight: '350 г',
        imageUrl: '/assets/lasagna.webp',
      },
    ],
  },
  {
    category: { slug: 'snacks', name: 'Закуски' },
    dishes: [
      {
        name: 'Брускетта с томатами',
        description: 'Поджаренная чиабатта со свежими томатами, базиликом и оливковым маслом.',
        price: 1790,
        weight: '170 г',
        imageUrl: '/assets/bruschetta.webp',
      },
    ],
  },
  {
    category: { slug: 'asian', name: 'Азиатская кухня' },
    dishes: [
      {
        name: 'Курица терияки',
        description: 'Куриное филе в сладко-солёном соусе терияки с рисом и кунжутом.',
        price: 3190,
        weight: '380 г',
        imageUrl: '/assets/teriyaki.webp',
      },
      {
        name: 'Пад-тай с креветками',
        description: 'Обжаренная рисовая лапша с креветками, яйцом, арахисом и лаймом.',
        price: 3990,
        weight: '360 г',
        imageUrl: '/assets/pad-thai.webp',
      },
      {
        name: 'Рамен с курицей',
        description: 'Пшеничная лапша в курином бульоне с филе, яйцом и зелёным луком.',
        price: 3290,
        weight: '460 г',
        imageUrl: '/assets/ramen.webp',
      },
      {
        name: 'Пибимпап с говядиной',
        description: 'Рис с говядиной, овощами, яйцом и пикантным соусом кочуджан.',
        price: 3590,
        weight: '420 г',
        imageUrl: '/assets/bibimbap.webp',
      },
      {
        name: 'Гёдза с курицей',
        description: 'Японские пельмени с курицей и капустой, поджаренные до румяной корочки.',
        price: 2490,
        weight: '220 г',
        imageUrl: '/assets/gyoza.webp',
      },
      {
        name: 'Удон с говядиной',
        description: 'Толстая пшеничная лапша с говядиной, сладким перцем и соевым соусом.',
        price: 3490,
        weight: '380 г',
        imageUrl: '/assets/udon.webp',
      },
    ],
  },
  {
    category: { slug: 'salads', name: 'Салаты' },
    dishes: [
      {
        name: 'Греческий салат',
        description: 'Томаты, огурцы, красный лук, оливки и фета с оливковым маслом.',
        price: 2290,
        weight: '270 г',
        imageUrl: '/assets/greek-salad.webp',
      },
    ],
  },
  {
    category: { slug: 'soups', name: 'Супы' },
    dishes: [
      {
        name: 'Тыквенный крем-суп',
        description: 'Суп из запечённой тыквы со сливками и тыквенными семечками.',
        price: 1990,
        weight: '320 г',
        imageUrl: '/assets/pumpkin-soup.webp',
      },
    ],
  },
  {
    category: { slug: 'desserts', name: 'Десерты' },
    dishes: [
      {
        name: 'Тирамису',
        description: 'Печенье савоярди, пропитанное эспрессо, с кремом из маскарпоне и какао.',
        price: 1890,
        weight: '155 г',
        imageUrl: '/assets/tiramisu.webp',
      },
    ],
  },
  {
    category: { slug: 'coffee', name: 'Кофе' },
    dishes: [
      {
        name: 'Капучино',
        description: 'Эспрессо с горячим молоком и плотной молочной пеной.',
        price: 1190,
        weight: '250 мл',
        imageUrl: '/assets/cappuccino.webp',
      },
      {
        name: 'Латте',
        description: 'Один шот эспрессо с горячим молоком и лёгкой пеной.',
        price: 1290,
        weight: '330 мл',
        imageUrl: '/assets/latte.webp',
      },
      {
        name: 'Американо',
        description: 'Эспрессо, разбавленный горячей водой.',
        price: 890,
        weight: '250 мл',
        imageUrl: '/assets/americano.webp',
      },
      {
        name: 'Флэт уайт',
        description: 'Двойной эспрессо с горячим молоком и тонкой микропеной.',
        price: 1390,
        weight: '220 мл',
        imageUrl: '/assets/flat-white.webp',
      },
      {
        name: 'Айс-латте',
        description: 'Эспрессо с холодным молоком и кубиками льда.',
        price: 1490,
        weight: '330 мл',
        imageUrl: '/assets/iced-latte.webp',
      },
      {
        name: 'Мокка',
        description: 'Эспрессо с горячим молоком и тёмным шоколадом.',
        price: 1490,
        weight: '300 мл',
        imageUrl: '/assets/mocha.webp',
      },
    ],
  },
  {
    category: { slug: 'tea', name: 'Чай' },
    dishes: [
      {
        name: 'Жасминовый чай',
        description: 'Зелёный чай с цветочным ароматом жасмина.',
        price: 890,
        weight: '350 мл',
        imageUrl: '/assets/jasmine-tea.webp',
      },
      {
        name: 'Эрл грей',
        description: 'Чёрный чай с цитрусовым ароматом бергамота.',
        price: 890,
        weight: '350 мл',
        imageUrl: '/assets/earl-grey.webp',
      },
      {
        name: 'Облепиховый чай',
        description: 'Горячий напиток из облепихи с апельсином и мёдом.',
        price: 1290,
        weight: '350 мл',
        imageUrl: '/assets/sea-buckthorn-tea.webp',
      },
      {
        name: 'Имбирный чай',
        description: 'Горячий настой свежего имбиря с лимоном и мёдом.',
        price: 1190,
        weight: '350 мл',
        imageUrl: '/assets/ginger-tea.webp',
      },
      {
        name: 'Мятный чай',
        description: 'Горячий настой свежей мяты с долькой лимона.',
        price: 990,
        weight: '350 мл',
        imageUrl: '/assets/mint-tea.webp',
      },
      {
        name: 'Матча-латте',
        description: 'Японский зелёный чай матча, взбитый с горячим молоком.',
        price: 1590,
        weight: '300 мл',
        imageUrl: '/assets/matcha-latte.webp',
      },
    ],
  },
  {
    category: { slug: 'drinks', name: 'Напитки' },
    dishes: [
      {
        name: 'Ягодный морс',
        description: 'Охлаждённый морс из клюквы и чёрной смородины.',
        price: 1090,
        weight: '330 мл',
        imageUrl: '/assets/berry-mors.webp',
      },
      {
        name: 'Лимонад маракуйя',
        description: 'Газированный лимонад с мякотью маракуйи и лаймом.',
        price: 1390,
        weight: '400 мл',
        imageUrl: '/assets/passionfruit-lemonade.webp',
      },
      {
        name: 'Манговый смузи',
        description: 'Густой холодный напиток из манго, банана и апельсинового сока.',
        price: 1690,
        weight: '350 мл',
        imageUrl: '/assets/mango-smoothie.webp',
      },
    ],
  },
];

export const expandedMenu = menuSections.flatMap(({ category, dishes }) =>
  dishes.map((dish) => ({ category, dish })),
);
