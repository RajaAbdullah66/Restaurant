import type { MenuItem } from './data'

function item(id: string, name: string, category: string, price: number, emoji = '🍽️'): MenuItem {
  return { id, name, category, price, unitCost: 0, emoji, available: price > 0 }
}

function sizedItem(
  id: string,
  name: string,
  category: string,
  fullPrice: number,
  smallerPrice: number,
  smallerName = 'Half',
  emoji = '🍲',
): MenuItem {
  return {
    ...item(id, name, category, fullPrice, emoji),
    variants: [
      { id: 'full', name: 'Full', price: fullPrice, unitCost: 0, recipeMultiplier: 1 },
      {
        id: smallerName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: smallerName,
        price: smallerPrice,
        unitCost: 0,
        recipeMultiplier: 0.5,
      },
    ],
  }
}

function rateItem(id: string, name: string, firstPrice: number, secondPrice: number): MenuItem {
  return {
    ...item(id, name, 'Cold Drinks', firstPrice, '🥤'),
    variants: [
      { id: 'rate-1', name: 'Rate 1', price: firstPrice, unitCost: 0, recipeMultiplier: 1 },
      { id: 'rate-2', name: 'Rate 2', price: secondPrice, unitCost: 0, recipeMultiplier: 1 },
    ],
  }
}

function unpricedItem(id: string, name: string, category: string): MenuItem {
  return { ...item(id, name, category, 0), available: false }
}

function platterItem(id: string, name: string, price: number, components: MenuItem['platterContents']): MenuItem {
  return { ...item(id, name, 'Platter', price, '🍱'), platterContents: components }
}

export const menuCatalog: MenuItem[] = [
  item('breakfast-zaiqa-special-puri', 'Zaiqa Special Puri', 'Breakfast', 50, '🥞'),
  item('breakfast-halwa', 'Halwa', 'Breakfast', 100, '🍯'),
  item('breakfast-lahori-channy', 'Lahori Channy', 'Breakfast', 200, '🍲'),
  item('breakfast-anda-channy', 'Anda Channy', 'Breakfast', 250, '🍳'),
  item('breakfast-anda-kofta', 'Anda Kofta', 'Breakfast', 350, '🍳'),
  item('breakfast-beef-nihari', 'Beef Nihari', 'Breakfast', 300, '🍲'),
  sizedItem('breakfast-chicken-nihari', 'Chicken Nihari', 'Breakfast', 300, 200, 'Single'),
  item('breakfast-chicken-channy', 'Chicken Channy', 'Breakfast', 350, '🍲'),
  item('breakfast-anda-fry', 'Anda Fry', 'Breakfast', 80, '🍳'),
  item('breakfast-anda-omelette', 'Anda Omelette', 'Breakfast', 100, '🍳'),
  item('breakfast-chai', 'Chai', 'Breakfast', 70, '☕'),
  item('breakfast-special-chai', 'Special Chai', 'Breakfast', 100, '☕'),
  item('breakfast-tawa-paratha', 'Tawa Paratha', 'Breakfast', 80, '🫓'),
  {
    ...item('breakfast-zaiqa-nashta-platter', 'Zaiqa Nashta Platter', 'Breakfast', 250, '🍱'),
    platterContents: [
      { id: 'halwa', name: 'Halwa', menuItemId: 'breakfast-halwa', quantity: 1, cashierSetsQuantity: true },
      { id: 'puri', name: 'Puri', menuItemId: 'breakfast-zaiqa-special-puri', quantity: 1, cashierSetsQuantity: true },
      { id: 'channy', name: 'Channy', menuItemId: 'breakfast-lahori-channy', quantity: 1, cashierSetsQuantity: true },
      { id: 'chai', name: 'Chai', menuItemId: 'breakfast-chai', quantity: 1, cashierSetsQuantity: true },
    ],
  },

  item('pakistani-mix-sabzi', 'Mix Sabzi', 'Pakistani Food', 200, '🥘'),
  sizedItem('pakistani-daal-mash', 'Daal Mash', 'Pakistani Food', 250, 150, 'Single'),
  sizedItem('pakistani-daal-channa', 'Daal Channa', 'Pakistani Food', 250, 150, 'Single'),
  sizedItem('pakistani-daal-lobya', 'Daal Lobya', 'Pakistani Food', 200, 120, 'Single'),
  sizedItem('pakistani-beef-qeema', 'Beef Qeema', 'Pakistani Food', 300, 200, 'Single'),
  sizedItem('pakistani-beef-qorma', 'Beef Qorma', 'Pakistani Food', 300, 200, 'Single'),
  item('pakistani-chicken-qorma', 'Chicken Qorma', 'Pakistani Food', 250, '🍲'),
  sizedItem('pakistani-special-haleem', 'Special Haleem', 'Pakistani Food', 250, 200, 'Single'),
  sizedItem('pakistani-chicken-qeema', 'Chicken Qeema', 'Pakistani Food', 300, 200, 'Single'),
  sizedItem('pakistani-kashmiri-daal', 'Kashmiri Daal', 'Pakistani Food', 300, 200, 'Single'),

  unpricedItem('mundi-chappal-kabab-1kg', 'Chappal Kabab 1 KG', 'Mundi Kabab'),
  unpricedItem('mundi-chappal-kabab-half-kg', 'Chappal Kabab Half KG', 'Mundi Kabab'),
  unpricedItem('mundi-chappal-kabab-pao', 'Chappal Kabab Pao', 'Mundi Kabab'),

  item('tandoor-roti', 'Roti', 'Tandoor', 25, '🫓'),
  item('tandoor-sada-naan', 'Sada Naan', 'Tandoor', 25, '🫓'),
  item('tandoor-roghni-naan', 'Roghni Naan', 'Tandoor', 70, '🫓'),
  item('tandoor-till-wala-naan', 'Till Wala Naan', 'Tandoor', 30, '🫓'),
  item('tandoor-tandoori-paratha', 'Tandoori Paratha', 'Tandoor', 60, '🫓'),
  item('tandoor-kalwangi-naan', 'Kalwangi Naan', 'Tandoor', 80, '🫓'),
  item('tandoor-aloo-wala-naan', 'Aloo Wala Naan', 'Tandoor', 120, '🫓'),
  item('tandoor-qeema-wala-naan', 'Qeema Wala Naan', 'Tandoor', 200, '🫓'),
  item('tandoor-bagarkhani', 'Bagarkhani', 'Tandoor', 50, '🫓'),

  sizedItem('mutton-special-karahi', 'Special Mutton Karahi', 'Mutton Karahi', 3600, 1800),
  sizedItem('mutton-shanwari', 'Mutton Shanwari', 'Mutton Karahi', 3600, 1800),
  sizedItem('mutton-white-karahi', 'Mutton White Karahi', 'Mutton Karahi', 3800, 1900),
  sizedItem('mutton-namkeen', 'Mutton Namkeen', 'Mutton Karahi', 3700, 1750),
  item('mutton-rosh', 'Mutton Rosh', 'Mutton Karahi', 1200, '🍖'),
  item('mutton-rosh-kg', 'Mutton Rosh / KG', 'Mutton Karahi', 4500, '🍖'),

  item('bbq-chicken-tikka-leg', 'Chicken Tikka Leg', 'BBQ', 400, '🍗'),
  item('bbq-chicken-tikka-chest', 'Chicken Tikka Chest', 'BBQ', 450, '🍗'),
  item('bbq-chicken-tikka-boti', 'Chicken Tikka Boti', 'BBQ', 300, '🍗'),
  item('bbq-chicken-malai-boti', 'Chicken Malai Boti', 'BBQ', 350, '🍗'),
  item('bbq-chicken-green-boti', 'Chicken Green Boti', 'BBQ', 300, '🍗'),
  item('bbq-chicken-afghani-boti', 'Chicken Afghani Boti', 'BBQ', 300, '🍗'),
  item('bbq-chicken-achari-boti', 'Chicken Achari Boti', 'BBQ', 300, '🍗'),
  item('bbq-beef-tikka-boti', 'Beef Tikka Boti', 'BBQ', 120, '🍢'),
  item('bbq-beef-seekh-kabab', 'Beef Seekh Kabab', 'BBQ', 130, '🍢'),
  item('bbq-chicken-seekh-kabab', 'Chicken Seekh Kabab', 'BBQ', 120, '🍢'),
  item('bbq-gola-kabab', 'Gola Kabab', 'BBQ', 200, '🍢'),
  item('bbq-reshmi-kabab', 'Reshmi Kabab', 'BBQ', 150, '🍢'),
  item('bbq-grill-chargha', 'Grill Chargha', 'BBQ', 1500, '🍗'),
  item('bbq-grill-malai-chargha', 'Grill Malai Chargha', 'BBQ', 1600, '🍗'),
  item('bbq-grill-kalwanji-chargha', 'Grill Kalwanji Chargha', 'BBQ', 1600, '🍗'),
  sizedItem('bbq-mutton-namkeen-tikka', 'Mutton Namkeen Tikka', 'BBQ', 3600, 1800),

  sizedItem('karahi-special-chicken', 'Special Chicken Karahi', 'Karahi', 2000, 1000),
  sizedItem('karahi-chicken', 'Chicken Karahi', 'Karahi', 1800, 900),
  sizedItem('karahi-chicken-white', 'Chicken White Karahi', 'Karahi', 2000, 1000),
  sizedItem('karahi-chicken-achari', 'Chicken Achari Karahi', 'Karahi', 1900, 950),
  sizedItem('karahi-chicken-shanwari', 'Chicken Shanwari Karahi', 'Karahi', 2000, 1000),
  sizedItem('karahi-beef', 'Beef Karahi', 'Karahi', 2400, 1200),
  sizedItem('handi-special-makhani', 'Special Makhani Handi', 'Handi', 2400, 1200),
  sizedItem('handi-chicken-white', 'Chicken White Handi', 'Handi', 2200, 1100),
  sizedItem('handi-chicken-red', 'Chicken Red Handi', 'Handi', 2100, 1050),
  sizedItem('handi-chicken-achari', 'Chicken Achari Handi', 'Handi', 2100, 1050),
  sizedItem('karahi-chicken-kabab', 'Chicken Kabab Karahi', 'Karahi', 1800, 900),
  sizedItem('karahi-beef-kabab', 'Beef Kabab Karahi', 'Karahi', 1800, 900),
  sizedItem('karahi-beef-tikka', 'Beef Tikka Karahi', 'Karahi', 2000, 1000),
  item('drinks-zaiqa-special-chai', 'Zaiqa Special Chai', 'Drinks', 100, '☕'),
  item('drinks-green-tea-kahwa', 'Green Tea Kahwa', 'Drinks', 60, '🍵'),

  item('pulao-chicken-full', 'Chicken Pulao Full', 'Pulao', 500, '🍚'),
  item('pulao-chicken-double', 'Chicken Pulao Double', 'Pulao', 650, '🍚'),
  item('pulao-kabab', 'Kabab Pulao', 'Pulao', 350, '🍚'),
  item('pulao-chicken', 'Chicken Pulao', 'Pulao', 400, '🍚'),
  item('pulao-sada', 'Sada Pulao', 'Pulao', 250, '🍚'),
  item('pulao-beef', 'Beef Pulao', 'Pulao', 450, '🍚'),
  item('pulao-steam-roast-full', 'Steem Roast Full', 'Pulao', 1500, '🍗'),
  item('pulao-steam-piece-eighth', 'Steem Piece 1/8', 'Pulao', 200, '🍗'),
  item('pulao-shami-kabab', 'Shami Kabab', 'Pulao', 60, '🍢'),
  sizedItem('pulao-zarda', 'Zarda', 'Pulao', 250, 150, 'Single', '🍚'),

  rateItem('cold-drink-2-5-liter', '2.5 Liter', 260, 200),
  rateItem('cold-drink-1-5-liter', '1.5 Liter', 220, 200),
  rateItem('cold-drink-1-liter', '1 Liter', 170, 150),
  rateItem('cold-drink-regular', 'Regular', 90, 60),
  item('sides-pani-bara', 'Pani Bara', 'Sides', 100, '🥗'),
  item('sides-pani-chohta', 'Pani Chohta', 'Sides', 50, '🥗'),
  item('sides-special-salad', 'Special Salad', 'Sides', 100, '🥗'),
  item('sides-salad', 'Salad', 'Sides', 50, '🥗'),
  item('sides-raita', 'Raita', 'Sides', 50, '🥣'),
  item('sides-chatni', 'Chatni', 'Sides', 50, '🥣'),

  platterItem('platter-zaiqa-special-1', 'Zaiqa Special Platter #1', 1900, [
    { id: 'sada-pulao', name: 'Sada Pulao', menuItemId: 'pulao-sada', quantity: 1 },
    { id: 'chicken-tikka-boti', name: 'Chicken Tikka Boti', menuItemId: 'bbq-chicken-tikka-boti', quantity: 1 },
    { id: 'malai-boti', name: 'Malai Boti', menuItemId: 'bbq-chicken-malai-boti', quantity: 1 },
    { id: 'green-boti', name: 'Green Boti', menuItemId: 'bbq-chicken-green-boti', quantity: 1 },
    { id: 'chappal-kabab', name: 'Chappal Kabab', quantity: 1 },
    { id: 'seekh-kabab', name: 'Seekh Kabab', menuItemId: 'bbq-beef-seekh-kabab', quantity: 1 },
    { id: 'naan', name: 'Naan', menuItemId: 'tandoor-sada-naan', quantity: 2 },
    { id: 'raita', name: 'Raita', menuItemId: 'sides-raita', quantity: 1 },
  ]),
  platterItem('platter-zaiqa-special-2', 'Zaiqa Special Platter #2', 2400, [
    { id: 'full-savour', name: 'Full Savour', quantity: 1 },
    { id: 'chicken-tikka-boti', name: 'Chicken Tikka Boti', menuItemId: 'bbq-chicken-tikka-boti', quantity: 1 },
    { id: 'malai-boti', name: 'Malai Boti', menuItemId: 'bbq-chicken-malai-boti', quantity: 1 },
    { id: 'green-boti', name: 'Green Boti', menuItemId: 'bbq-chicken-green-boti', quantity: 1 },
    { id: 'chappal-kabab', name: 'Chappal Kabab', quantity: 1 },
    { id: 'seekh-kabab', name: 'Seekh Kabab', menuItemId: 'bbq-beef-seekh-kabab', quantity: 1 },
    { id: 'naan', name: 'Naan', menuItemId: 'tandoor-sada-naan', quantity: 2 },
    { id: 'raita', name: 'Raita', menuItemId: 'sides-raita', quantity: 1 },
  ]),
  platterItem('platter-zaiqa-special-3', 'Zaiqa Special Platter #3', 3600, [
    { id: 'sada-pulao', name: 'Sada Pulao', menuItemId: 'pulao-sada', quantity: 2 },
    { id: 'chicken-tikka-boti', name: 'Chicken Tikka Boti', menuItemId: 'bbq-chicken-tikka-boti', quantity: 2 },
    { id: 'malai-boti', name: 'Malai Boti', menuItemId: 'bbq-chicken-malai-boti', quantity: 2 },
    { id: 'green-boti', name: 'Green Boti', menuItemId: 'bbq-chicken-green-boti', quantity: 2 },
    { id: 'chappal-kabab', name: 'Chappal Kabab', quantity: 2 },
    { id: 'seekh-kabab', name: 'Seekh Kabab', menuItemId: 'bbq-beef-seekh-kabab', quantity: 5 },
    { id: 'naan', name: 'Naan', menuItemId: 'tandoor-sada-naan', quantity: 0, cashierSetsQuantity: true },
    { id: 'raita', name: 'Raita', menuItemId: 'sides-raita', quantity: 1 },
  ]),
  platterItem('platter-zaiqa-special-4', 'Zaiqa Special Platter #4', 4000, [
    { id: 'full-savour', name: 'Full Savour', quantity: 2 },
    { id: 'chicken-tikka-boti', name: 'Chicken Tikka Boti', menuItemId: 'bbq-chicken-tikka-boti', quantity: 2 },
    { id: 'malai-boti', name: 'Malai Boti', menuItemId: 'bbq-chicken-malai-boti', quantity: 2 },
    { id: 'green-boti', name: 'Green Boti', menuItemId: 'bbq-chicken-green-boti', quantity: 2 },
    { id: 'chappal-kabab', name: 'Chappal Kabab', quantity: 2 },
    { id: 'seekh-kabab', name: 'Seekh Kabab', menuItemId: 'bbq-beef-seekh-kabab', quantity: 5 },
    { id: 'naan', name: 'Naan', menuItemId: 'tandoor-sada-naan', quantity: 0, cashierSetsQuantity: true },
    { id: 'raita', name: 'Raita', menuItemId: 'sides-raita', quantity: 1 },
  ]),
  platterItem('platter-special-student', 'Special Student Platter', 1500, [
    { id: 'sada-pulao', name: 'Sada Pulao', menuItemId: 'pulao-sada', quantity: 1 },
    { id: 'chicken-tikka-boti', name: 'Chicken Tikka Boti', menuItemId: 'bbq-chicken-tikka-boti', quantity: 1 },
    { id: 'malai-boti', name: 'Malai Boti', menuItemId: 'bbq-chicken-malai-boti', quantity: 1 },
    { id: 'green-boti', name: 'Green Boti', menuItemId: 'bbq-chicken-green-boti', quantity: 1 },
    { id: 'chappal-kabab', name: 'Chappal Kabab', quantity: 1 },
    { id: 'kabab', name: 'Kabab', menuItemId: 'bbq-beef-seekh-kabab', quantity: 1 },
    { id: 'naan', name: 'Naan', menuItemId: 'tandoor-sada-naan', quantity: 2 },
    { id: 'raita', name: 'Raita', menuItemId: 'sides-raita', quantity: 1 },
  ]),
]
