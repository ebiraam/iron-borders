// Iron Borders - the "How to play" book. Everything about units and buildings comes from config.js.
(function () {
  'use strict';
  const IB = window.IB, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const PC = [['Left click, or drag a box', 'Select units'], ['Double click', 'Select all of that kind on screen'], ['Right click', 'Move, attack, capture, or set where new units go'], ['Shift + right click', 'Add to the list of orders'], ['A, then click', 'Attack-move: fight everything on the way'],
    ['S', 'Stop'], ['E', 'Select all fighting units'], ['Shift + 1-9, then 1-9', 'Save and select a group. Press twice to go there'], ['T', 'Transform a Storm mech'], ['Space', 'Go to your units, or to your base'], ['Q', 'Go to the last attack on you'], ['H', 'Go to your headquarters'], ['G, then click', 'Mark a place for your team'], ['Enter', 'Chat'], ['B', 'Switch the menu page'], ['Arrow keys, mouse wheel', 'Scroll and zoom']];
  const TOUCH = [['Tap', 'Select a unit, then tap where it should go or what it should attack'], ['Drag', 'Scroll'], ['Two fingers', 'Zoom'], ['Hold, then drag', 'Select with a box'], ['Build', 'Open the menu for buildings, units and upgrades']];
  const keys = list => { const d = el('div', 'keys'); list.forEach(([k, v]) => d.append(el('b', '', k), el('span', '', v))); return d; };
  function book(list) {
    const d = el('div', 'book');
    list.forEach(([pic, name, cost, info]) => { const r = el('div'), t = el('span'), b = el('b', '', name); if (cost) b.append(el('em', '', cost)); t.append(b, el('small', '', info)); r.append(pic, t); d.append(r); });
    return d;
  }
  IB.fillGuide = function (box, nation) {
    box.textContent = '';
    const touch = document.body.classList.contains('touch'), unit = u => [IB.icon(u.id, u.nation === undefined ? nation : u.nation), u.name, u.from === 'none' ? '' : u.cost, IB.INFO[u.key]];
    const how = el('ul');
    ['Destroy every building of the other teams to win. Walls and oil derricks do not count.',
      'Start with a power plant, then a supply center and a barracks. More supply trucks mean more money.',
      'Keep more power than you use, or production slows down and turrets stop.',
      'Look at the counters below: rocket soldiers stop tanks and aircraft, riflemen and snipers stop rocket soldiers, and tanks drive over riflemen.',
      'Units that destroy enemies get up to three stripes and become stronger. Crates on the map give supplies, repairs or a stripe.',
      'If your connection drops, you have 60 seconds to come back.'].forEach(t => how.append(el('li', '', t)));
    box.append(how, el('h3', '', 'Controls'), keys(touch ? TOUCH : PC), el('h3', '', 'Nations'));
    const flags = IB.NATIONS.slice(0, 5).map((n, i) => { const c = IB.canvas(40, 26), g = c.getContext('2d'); n.c.forEach((q, k) => { g.fillStyle = q; g.fillRect(0, k * 9, 40, 9); }); return [c, n.name, '', IB.NATION_INFO[i]]; });
    box.append(book(flags), el('h3', '', 'Units'), book(IB.UNITS.map(unit)), el('h3', '', 'Buildings'),
      book(IB.BUILDINGS.map(b => [IB.houseIcon(b.id, b.nation === undefined ? nation : b.nation), b.name, b.derrick ? '' : b.cost, IB.INFO[b.key]])),
      el('h3', '', 'Upgrades'), book(IB.UPGRADES.map((u, i) => [IB.icon(IB.TYPE[['arty', 'main', 'truck'][i]], nation), u.name, u.cost, u.info])));
    box.scrollTop = 0;
  };
})();
