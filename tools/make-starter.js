// starter.json හදනවා: කැටලොග් එකේ පොදු බඩු විතරයි, ප්‍රමාණ / මිල / ඉතිහාසය කිසිවක් නැහැ.
'use strict';
const fs = require('fs'), path = require('path');
global.window = {}; require('../public/catalog.js');
const want = ['rice', 'dal', 'wheat-flour', 'sugar', 'salt', 'tea', 'milk-powder', 'eggs', 'potato', 'big-onion', 'red-onion', 'garlic', 'chili-powder', 'curry-powder', 'turmeric', 'pepper', 'coco-eat', 'canned-fish', 'noodles', 'biscuits', 'adult-soap', 'vim-liquid', 'toilet', 'shampoo'];
const items = want.map(id => window.GEDA_CATALOG.find(c => c.id === id)).filter(Boolean).map(c => ({ id: c.id, name: c.name, cat: c.cat, unit: c.unit || '', icon: c.icon || '', qty: 0, monthly: 0, low: 0, onlyOut: false }));
fs.writeFileSync(path.join(__dirname, '..', 'starter.json'), JSON.stringify({ version: 1, items }, null, 1));
console.log(items.length + '/' + want.length, items.map(i => i.name).join(', '));
